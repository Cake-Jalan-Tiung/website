// The staff records. Three readings of one person: managers get what running the shop needs, the person
// gets all of their own, owners get everything.
import {and, asc, desc, eq, ne, sql} from 'drizzle-orm';
import type {z} from 'zod';
import type {Db} from '../db/db.server';
import {auditLog, employees, monthlyItems, outlets, payRates, session, taxOpenings, taxReliefs, user} from '../db/schema';
import {dayAt, firstOf, formatMonth, formatShortDay, monthOf, yearOf} from '../lib/dates';
import {sum} from '../lib/money';
import {noticeFor} from '../notify/notify.server';
import {isAddedKind, itemRule} from '../payroll/items';
import {firstOpenMonth, refuseIfFinal} from '../payroll/lock.server';
import {RELIEFS} from '../payroll/statutory/pcb';
import {audit, need, needSelfOr, ownRecord, type Context} from '../server/context.server';
import {Refusal} from '../server/refusal';
import type {ContactInput, leavingInput, monthlyItemInput, newPersonInput, payChangeInput, PersonInput, taxOpeningInput, taxReliefInput} from './input';

export type Employee = typeof employees.$inferSelect;
export const displayName = (person: Pick<Employee, 'preferredName' | 'fullName'>): string => person.preferredName || person.fullName;

export async function findEmployee(db: Db, id: string): Promise<Employee> {
  const row = await db.query.employees.findFirst({where: eq(employees.id, id)});
  if (!row) throw new Refusal('That person is no longer here.', 404);
  return row;
}

export async function listPeople(ctx: Context) {
  need(ctx, 'manager');
  const rows = await ctx.db
    .select({
      id: employees.id, code: employees.code, fullName: employees.fullName, preferredName: employees.preferredName, position: employees.position,
      employment: employees.employment, joinedOn: employees.joinedOn, leftOn: employees.leftOn, phone: employees.phone, email: employees.email,
      outlet: outlets.name, role: user.role, canSignIn: user.isActive,
    })
    .from(employees)
    .leftJoin(outlets, eq(outlets.id, employees.outletId))
    .leftJoin(user, eq(user.id, employees.userId))
    .orderBy(asc(employees.fullName));
  const today = dayAt(ctx.now);
  return rows.map((row) => ({...row, name: displayName(row), hasLeft: row.leftOn !== null && row.leftOn < today}));
}

/** One person, as much of them as the asker may see. Pay and numbers are null when they may not. */
export async function readPerson(ctx: Context, id: string) {
  needSelfOr(ctx, id, 'manager');
  const {db, actor} = ctx;
  const row = await findEmployee(db, id);
  const [login, outlet] = await Promise.all([
    row.userId ? db.query.user.findFirst({columns: {role: true, isActive: true}, where: eq(user.id, row.userId)}) : undefined,
    row.outletId ? db.query.outlets.findFirst({where: eq(outlets.id, row.outletId)}) : undefined,
  ]);
  const seesAll = actor.role === 'owner' || actor.employeeId === id;
  const [rates, items, openMonth] = seesAll
    ? await Promise.all([
        db.select().from(payRates).where(eq(payRates.employeeId, id)).orderBy(desc(payRates.from)),
        db.select().from(monthlyItems).where(eq(monthlyItems.employeeId, id)).orderBy(asc(monthlyItems.fromMonth)),
        firstOpenMonth(db, monthOf(dayAt(ctx.now))),
      ])
    : [[], [], ''];
  const {
    identityNo, passportCountry, dateOfBirth, bankName, bankAccount, epfNo, socsoNo, taxNo, hasEpf, hasEis, socso, isTaxResident, taxCategory, taxChildren, isDisabled, hasDisabledSpouse,
    userId: _userId, createdAt: _createdAt, ...open
  } = row;
  return {
    ...open,
    name: displayName(row),
    outlet: outlet?.name ?? null,
    role: login?.role ?? 'staff',
    canSignIn: login?.isActive ?? false,
    private: seesAll
      ? {
          identityNo, passportCountry, dateOfBirth, bankName, bankAccount, epfNo, socsoNo, taxNo, hasEpf, hasEis, socso, isTaxResident, taxCategory, taxChildren, isDisabled, hasDisabledSpouse,
          rates: rates.map(({id: rateId, from, basis, amount, note}) => ({id: rateId, from, basis, amount, note})),
          items: items.map(({employeeId: _employeeId, ...item}) => item),
          /** The first month a change of pay can start in. */
          openMonth,
        }
      : null,
  };
}
export type Person = Awaited<ReturnType<typeof readPerson>>;

/** What the owner keeps for a person's tax: figures from an earlier employer, and reliefs claimed through payroll. */
export async function readTax(ctx: Context, employeeId: string, year: number) {
  need(ctx, 'owner');
  const [opening, reliefs] = await Promise.all([
    ctx.db.query.taxOpenings.findFirst({where: and(eq(taxOpenings.employeeId, employeeId), eq(taxOpenings.year, year))}),
    ctx.db.select().from(taxReliefs).where(and(eq(taxReliefs.employeeId, employeeId), sql`${taxReliefs.month} LIKE ${`${year}-%`}`)).orderBy(asc(taxReliefs.month)),
  ]);
  return {opening: opening ?? null, reliefs};
}

async function refuseTakenEmail(db: Db, email: string, exceptId?: string): Promise<void> {
  const taken = await db.query.employees.findFirst({columns: {fullName: true}, where: and(eq(employees.email, email), exceptId ? ne(employees.id, exceptId) : undefined)});
  if (taken) throw new Refusal(`${taken.fullName} already uses ${email}.`);
}

/** The next free code: CJT-001, CJT-002, … */
async function nextCode(db: Db): Promise<string> {
  const rows = await db.select({code: employees.code}).from(employees);
  const highest = Math.max(0, ...rows.map(({code}) => Number(/^CJT-(\d+)$/.exec(code)?.[1] ?? 0)));
  return `CJT-${String(highest + 1).padStart(3, '0')}`;
}

/** Adds a person with their sign-in and first pay, and emails them the way in. */
export async function addPerson(ctx: Context, {person: {role, ...person}, pay}: z.infer<typeof newPersonInput>): Promise<string> {
  need(ctx, 'owner');
  const {db, now, actor} = ctx;
  await refuseTakenEmail(db, person.email);
  // An owner signs in before they have a staff record, so the address may already be a user.
  const existing = await db.query.user.findFirst({where: eq(user.email, person.email)});
  const userId = existing?.id ?? crypto.randomUUID();
  const employeeId = crypto.randomUUID();
  const name = displayName(person);
  // An owner adding their own record keeps the keys, whatever the form said.
  const newRole = existing && existing.id === actor.userId ? existing.role : role;
  const invite = noticeFor(db, [userId], {title: 'Welcome to Sarang', body: `Hi ${name}, this is where you clock in, ask for leave and find your payslips. Sign in with this email address: we send you a code, so there is no password to remember.`, href: '/', email: true}, now);
  await db.batch([
    existing
      ? db.update(user).set({name, role: newRole, isActive: true, updatedAt: now}).where(eq(user.id, userId))
      : db.insert(user).values({id: userId, name, email: person.email, emailVerified: true, role: newRole, createdAt: now, updatedAt: now}),
    db.insert(employees).values({...person, id: employeeId, userId, code: await nextCode(db), createdAt: now}),
    db.insert(payRates).values({employeeId, from: firstOf(monthOf(person.joinedOn)), ...pay, note: 'Starting pay', createdBy: actor.userId, createdAt: now}),
    audit(ctx, `Added ${person.fullName}`, employeeId),
    ...(invite ? [invite] : []),
  ]);
  return employeeId;
}

/** Someone has to be able to get in and fix things: the last owner can't be demoted, shut out or let go. */
async function refuseLastOwner(db: Db, userId: string): Promise<void> {
  const other = await db.query.user.findFirst({columns: {id: true}, where: and(eq(user.role, 'owner'), eq(user.isActive, true), ne(user.id, userId))});
  if (!other) throw new Refusal('They are the only owner. Make someone else an owner first.');
}

export async function changePerson(ctx: Context, id: string, {role, ...person}: PersonInput): Promise<void> {
  need(ctx, 'owner');
  const {db, now} = ctx;
  const before = await findEmployee(db, id);
  await refuseTakenEmail(db, person.email, id);
  const login = before.userId ? await db.query.user.findFirst({where: eq(user.id, before.userId)}) : undefined;
  if (login) {
    if (login.role === 'owner' && login.isActive && role !== 'owner') await refuseLastOwner(db, login.id);
    const clash = await db.query.user.findFirst({columns: {id: true}, where: and(eq(user.email, person.email), ne(user.id, login.id))});
    if (clash) throw new Refusal(`${person.email} already signs in as someone else.`);
  }
  await db.batch([
    db.update(employees).set(person).where(eq(employees.id, id)),
    audit(ctx, `Changed ${person.fullName}’s details`, id),
    ...(login ? [db.update(user).set({name: displayName(person), email: person.email, role, updatedAt: now}).where(eq(user.id, login.id))] : []),
    ...(login && login.role !== role ? [audit(ctx, `Made ${person.fullName} ${role === 'owner' ? 'an owner' : role === 'manager' ? 'a manager' : 'staff'}`, id)] : []),
    // A new address means whoever held the old one has to prove themselves again.
    ...(login && login.email !== person.email ? [db.delete(session).where(eq(session.userId, login.id))] : []),
  ]);
}

export async function changeMyContact(ctx: Context, contact: ContactInput): Promise<void> {
  const id = ownRecord(ctx);
  const person = await findEmployee(ctx.db, id);
  await ctx.db.batch([
    ctx.db.update(employees).set(contact).where(eq(employees.id, id)),
    ctx.db.update(user).set({name: contact.preferredName || person.fullName, updatedAt: ctx.now}).where(eq(user.id, ctx.actor.userId)),
    audit(ctx, 'Changed their contact details', id),
  ]);
}

/** Lets someone in, or shuts them out at once: their sessions go with it. */
export async function setSignIn(ctx: Context, employeeId: string, canSignIn: boolean): Promise<void> {
  need(ctx, 'owner');
  const {db, now} = ctx;
  const person = await findEmployee(db, employeeId);
  if (!person.userId) throw new Refusal('They have no sign-in to change.');
  const login = await db.query.user.findFirst({columns: {role: true}, where: eq(user.id, person.userId)});
  if (!canSignIn && login?.role === 'owner') await refuseLastOwner(db, person.userId);
  await db.batch([
    db.update(user).set({isActive: canSignIn, updatedAt: now}).where(eq(user.id, person.userId)),
    audit(ctx, canSignIn ? `Let ${person.fullName} sign in` : `Stopped ${person.fullName} signing in`, employeeId),
    ...(canSignIn ? [] : [db.delete(session).where(eq(session.userId, person.userId))]),
  ]);
}

/** Their last day, or none. Their sign-in stays until an owner turns it off, so they can fetch their last payslip. */
export async function setLeaving(ctx: Context, {employeeId, leftOn}: z.infer<typeof leavingInput>): Promise<void> {
  need(ctx, 'owner');
  const person = await findEmployee(ctx.db, employeeId);
  if (leftOn && leftOn < person.joinedOn) throw new Refusal('Their last day is before they joined.');
  for (const day of [leftOn, person.leftOn]) if (day) await refuseIfFinal(ctx.db, monthOf(day));
  await ctx.db.batch([
    ctx.db.update(employees).set({leftOn}).where(eq(employees.id, employeeId)),
    audit(ctx, leftOn ? `Set ${person.fullName}’s last day to ${formatShortDay(leftOn)} ${yearOf(leftOn)}` : `Cleared ${person.fullName}’s last day`, employeeId),
  ]);
}

export async function changePay(ctx: Context, {employeeId, fromMonth, basis, amount, note}: z.infer<typeof payChangeInput>): Promise<void> {
  need(ctx, 'owner');
  const {db, now, actor} = ctx;
  const person = await findEmployee(db, employeeId);
  if (fromMonth < monthOf(person.joinedOn)) throw new Refusal(`They joined in ${formatMonth(monthOf(person.joinedOn))}: pay can’t start before that.`);
  await refuseIfFinal(db, fromMonth);
  await db.batch([
    db.insert(payRates)
      .values({employeeId, from: firstOf(fromMonth), basis, amount, note, createdBy: actor.userId, createdAt: now})
      .onConflictDoUpdate({target: [payRates.employeeId, payRates.from], set: {basis, amount, note, createdBy: actor.userId, createdAt: now}}),
    audit(ctx, `Changed ${person.fullName}’s pay from ${formatMonth(fromMonth)}`, employeeId),
  ]);
}

export async function addMonthlyItem(ctx: Context, input: z.infer<typeof monthlyItemInput>): Promise<void> {
  need(ctx, 'owner');
  if (!isAddedKind(input.kind)) throw new Refusal('Pick what it is.');
  const person = await findEmployee(ctx.db, input.employeeId);
  await refuseIfFinal(ctx.db, input.fromMonth);
  const label = input.label || itemRule(input.kind).label;
  await ctx.db.batch([
    ctx.db.insert(monthlyItems).values({...input, label}),
    audit(ctx, `Added ${label} to ${person.fullName}’s monthly pay`, input.employeeId),
  ]);
}

/** Ends a monthly item after the last month already paid, so finished payrolls keep it; removes it if it was never paid. */
export async function endMonthlyItem(ctx: Context, id: string): Promise<void> {
  need(ctx, 'owner');
  const {db} = ctx;
  const item = await db.query.monthlyItems.findFirst({where: eq(monthlyItems.id, id)});
  if (!item) return;
  const last = await db.query.payrolls.findFirst({columns: {month: true}, where: (table) => eq(table.state, 'final'), orderBy: (table) => desc(table.month)});
  const wasPaid = last !== undefined && last.month >= item.fromMonth;
  await db.batch([
    wasPaid
      ? db.update(monthlyItems).set({toMonth: item.toMonth && item.toMonth < last.month ? item.toMonth : last.month}).where(eq(monthlyItems.id, id))
      : db.delete(monthlyItems).where(eq(monthlyItems.id, id)),
    audit(ctx, `Ended ${item.label}`, item.employeeId),
  ]);
}

export async function setTaxOpening(ctx: Context, input: z.infer<typeof taxOpeningInput>): Promise<void> {
  need(ctx, 'owner');
  const {employeeId, year, ...figures} = input;
  const person = await findEmployee(ctx.db, employeeId);
  await ctx.db.batch([
    ctx.db.insert(taxOpenings).values(input).onConflictDoUpdate({target: [taxOpenings.employeeId, taxOpenings.year], set: figures}),
    audit(ctx, `Set ${person.fullName}’s earlier pay and tax for ${year}`, employeeId),
  ]);
}

export async function addTaxRelief(ctx: Context, input: z.infer<typeof taxReliefInput>): Promise<void> {
  need(ctx, 'owner');
  const {db} = ctx;
  const relief = RELIEFS.find((entry) => entry.id === input.relief);
  if (!relief) throw new Refusal('Pick a relief.');
  const person = await findEmployee(db, input.employeeId);
  await refuseIfFinal(db, input.month);
  const {reliefs} = await readTax(ctx, input.employeeId, yearOf(input.month));
  const claimed = sum(reliefs.filter((entry) => entry.relief === input.relief).map((entry) => entry.amount));
  if (claimed + input.amount > relief.limit) throw new Refusal(`That passes the year’s limit of RM${relief.limit / 100} for this relief. RM${(relief.limit - claimed) / 100} is left.`);
  await db.batch([db.insert(taxReliefs).values(input), audit(ctx, `Added a tax relief for ${person.fullName}`, input.employeeId)]);
}

export async function removeTaxRelief(ctx: Context, id: string): Promise<void> {
  need(ctx, 'owner');
  const row = await ctx.db.query.taxReliefs.findFirst({where: eq(taxReliefs.id, id)});
  if (!row) return;
  await refuseIfFinal(ctx.db, row.month);
  await ctx.db.batch([ctx.db.delete(taxReliefs).where(eq(taxReliefs.id, id)), audit(ctx, 'Removed a tax relief', row.employeeId)]);
}

/** Emails the way in again. */
export async function sendInvite(ctx: Context, employeeId: string): Promise<void> {
  need(ctx, 'owner');
  const person = await findEmployee(ctx.db, employeeId);
  const invite = person.userId ? noticeFor(ctx.db, [person.userId], {title: 'Your way in to Sarang', body: 'Sign in with this email address. We send you a code, so there is no password to remember.', href: '/', email: true}, ctx.now) : null;
  if (!invite) throw new Refusal('They have no sign-in yet.');
  await ctx.db.batch([invite, audit(ctx, `Sent ${person.fullName} the way in again`, employeeId)]);
}

/** Who did what, newest first. */
export async function readActivity(ctx: Context, before: number | null) {
  need(ctx, 'owner');
  const size = 50;
  const rows = await ctx.db
    .select({id: auditLog.id, at: auditLog.at, action: auditLog.action, by: user.name})
    .from(auditLog)
    .leftJoin(user, eq(user.id, auditLog.actorId))
    .where(before === null ? undefined : sql`${auditLog.id} < ${before}`)
    .orderBy(desc(auditLog.id))
    .limit(size + 1);
  return {rows: rows.slice(0, size).map((row) => ({...row, by: row.by ?? 'Sarang'})), next: rows.length > size ? (rows[size - 1]?.id ?? null) : null};
}
