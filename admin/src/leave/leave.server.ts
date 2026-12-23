// Asking for leave, deciding on it, and what everyone has left.
import {and, asc, desc, eq, gte, inArray, lte, sql} from 'drizzle-orm';
import type {z} from 'zod';
import {changed, type Db} from '../db/db.server';
import {employees, holidays, leaveAdjustments, leaveDays, leaveRequests, leaveTypes, payRates, user} from '../db/schema';
import {addDays, dayAt, formatDay, formatRange, monthOf, yearOf, type Day} from '../lib/dates';
import {deciders, noticeFor} from '../notify/notify.server';
import {refuseIfFinal} from '../payroll/lock.server';
import {displayName, findEmployee, type Employee} from '../people/people.server';
import {atLeast} from '../auth/roles';
import {audit, need, needNotSelf, needSelfOr, ownRecord, type Context} from '../server/context.server';
import {Refusal} from '../server/refusal';
import type {adjustmentInput, decisionInput, LeaveInput} from './input';
import {PAPER_MAX_BYTES, paperType} from './input';
import {balanceFor, formatHalves, hasServedFor, leaveDays as daysOf, type Balance, type UsedDay} from './rules';

export type LeaveType = typeof leaveTypes.$inferSelect;
type LeaveRequest = typeof leaveRequests.$inferSelect;

export const listTypes = (db: Db): Promise<LeaveType[]> => db.select().from(leaveTypes).orderBy(asc(leaveTypes.position));

async function balancesOf(db: Db, person: Employee, year: number, types: readonly LeaveType[]): Promise<Map<string, Balance>> {
  const [records, adjustments, rules] = await Promise.all([
    db.select({day: leaveDays.day, halves: leaveDays.halves, typeId: leaveRequests.typeId, state: leaveRequests.state}).from(leaveDays).innerJoin(leaveRequests, eq(leaveRequests.id, leaveDays.requestId)).where(eq(leaveDays.employeeId, person.id)),
    db.select().from(leaveAdjustments).where(eq(leaveAdjustments.employeeId, person.id)),
    db.query.company.findFirst({columns: {leaveRecordsFrom: true}}),
  ]);
  return new Map(
    types.map((type) => [
      type.id,
      balanceFor(
        type,
        person,
        year,
        records.filter((record) => record.typeId === type.id).map(({day, halves, state}) => ({day, halves, isApproved: state === 'approved'})),
        adjustments.filter((entry) => entry.typeId === type.id),
        rules?.leaveRecordsFrom ?? year,
      ),
    ]),
  );
}

/** One person's leave: what they have of each kind, and every request of the year. */
export async function readLeave(ctx: Context, employeeId: string, year: number) {
  needSelfOr(ctx, employeeId, 'manager');
  const {db} = ctx;
  const person = await findEmployee(db, employeeId);
  const types = await listTypes(db);
  const [balances, requests, adjustments] = await Promise.all([
    balancesOf(db, person, year, types),
    // No upper bound: in December, people ask for January.
    requestRows(ctx, and(eq(leaveRequests.employeeId, employeeId), gte(leaveRequests.to, `${year}-01-01`))),
    db.select().from(leaveAdjustments).where(and(eq(leaveAdjustments.employeeId, employeeId), eq(leaveAdjustments.year, year))).orderBy(desc(leaveAdjustments.createdAt)),
  ]);
  return {
    employeeId, year, name: displayName(person),
    types: types.map((type) => ({...type, balance: balances.get(type.id) ?? null, isOpen: hasServedFor(type, person, dayAt(ctx.now))})),
    requests,
    adjustments: adjustments.map(({id, typeId, halves, reason}) => ({id, type: types.find((type) => type.id === typeId)?.name ?? '', halves, reason})),
  };
}

async function requestRows(ctx: Context, where: ReturnType<typeof and>) {
  const today = dayAt(ctx.now);
  const rows = await ctx.db
    .select({request: leaveRequests, type: leaveTypes.name, isPaid: leaveTypes.isPaid, needsPaper: leaveTypes.needsPaper, fullName: employees.fullName, preferredName: employees.preferredName, decider: user.name})
    .from(leaveRequests)
    .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
    .leftJoin(user, eq(user.id, leaveRequests.decidedBy))
    .where(where)
    .orderBy(desc(leaveRequests.from));
  return rows.map(({request, type, isPaid, needsPaper, decider, ...person}) => {
    const isOwn = request.employeeId === ctx.actor.employeeId;
    const isLive = request.state === 'pending' || request.state === 'approved';
    return {
      id: request.id, employeeId: request.employeeId, name: displayName(person), type, isPaid, from: request.from, to: request.to, part: request.part, halves: request.halves, reason: request.reason,
      state: request.state, hasPaper: request.paperKey !== null, isPaperMissing: needsPaper && request.paperKey === null, decider, decisionNote: request.decisionNote,
      canDecide: request.state === 'pending' && atLeast(ctx.actor.role, 'manager') && (!isOwn || ctx.actor.role === 'owner'),
      canCancel: isLive && ((isOwn && (request.state === 'pending' || request.from > today)) || (atLeast(ctx.actor.role, 'manager') && (!isOwn || ctx.actor.role === 'owner'))),
    };
  });
}
export type LeaveRow = Awaited<ReturnType<typeof requestRows>>[number];

/** What needs deciding, and what is coming up, across the team. */
export async function readTeamLeave(ctx: Context) {
  need(ctx, 'manager');
  const today = dayAt(ctx.now);
  const [pending, coming] = await Promise.all([
    requestRows(ctx, eq(leaveRequests.state, 'pending')),
    requestRows(ctx, and(eq(leaveRequests.state, 'approved'), gte(leaveRequests.to, today), lte(leaveRequests.from, addDays(today, 60)))),
  ]);
  return {pending: pending.reverse(), coming: coming.reverse()};
}

/** Everyone's days left of each kind that has a limit. */
export async function readTeamBalances(ctx: Context, year: number) {
  need(ctx, 'manager');
  const types = (await listTypes(ctx.db)).filter((type) => type.tiers !== null);
  const people = await ctx.db.select().from(employees).where(sql`${employees.leftOn} IS NULL OR ${employees.leftOn} >= ${dayAt(ctx.now)}`).orderBy(asc(employees.fullName));
  const balances = await Promise.all(people.map((person) => balancesOf(ctx.db, person, year, types)));
  return {
    types: types.map(({id, name}) => ({id, name})),
    people: people.map((person, i) => ({employeeId: person.id, name: displayName(person), left: types.map(({id}) => balances[i]?.get(id)?.left ?? 0)})),
  };
}

type Plan = {type: LeaveType; days: UsedDay[]; halves: number; problem: string | null; left: number | null};

/** Works a request out without making it, so the form can say what it costs before it is sent. */
export async function planLeave(ctx: Context, employeeId: string, input: LeaveInput): Promise<Plan> {
  needSelfOr(ctx, employeeId, 'manager');
  const {db} = ctx;
  const person = await findEmployee(db, employeeId);
  const types = await listTypes(db);
  const type = types.find((entry) => entry.id === input.typeId);
  if (!type) throw new Refusal('Pick a kind of leave.');
  if (addDays(input.from, 366) < input.to) throw new Refusal('That is longer than a year.');
  const holidayRows = await db.select({day: holidays.day}).from(holidays).where(and(gte(holidays.day, addDays(input.from, -14)), lte(holidays.day, input.to)));
  const days = daysOf(type, input.from, input.to, input.part, person, holidayRows.map(({day}) => day));
  const halves = days.reduce((total, day) => total + day.halves, 0);
  const plan = (problem: string | null, left: number | null = null): Plan => ({type, days, halves, problem, left});

  if (input.from < person.joinedOn || (person.leftOn && input.to > person.leftOn)) return plan('Part of that is outside your time here.');
  if (days.length === 0) return plan('You don’t work on those days, so there is nothing to ask for.');
  if (!hasServedFor(type, person, input.from)) return plan(`${type.name} starts after ${type.minServiceMonths} months here.`);
  const taken = await db.select({day: leaveDays.day}).from(leaveDays).where(and(eq(leaveDays.employeeId, employeeId), gte(leaveDays.day, input.from), lte(leaveDays.day, input.to))).orderBy(asc(leaveDays.day));
  if (taken[0]) return plan(`You already have leave on ${formatDay(taken[0].day)}.`);

  // A request over New Year takes from both years, and each must have enough.
  let left: number | null = null;
  for (const year of new Set(days.map(({day}) => yearOf(day)))) {
    const balance = (await balancesOf(db, person, year, [type])).get(type.id);
    if (!balance || balance.left === null) continue;
    const asked = days.filter(({day}) => yearOf(day) === year).reduce((total, day) => total + day.halves, 0);
    left = balance.left - asked;
    if (left < 0) return plan(`You have ${formatHalves(Math.max(0, balance.left))} of ${type.name.toLowerCase()} left in ${year}, and this needs ${formatHalves(asked)}.`, balance.left);
  }
  return plan(null, left);
}

/** Leave that changes pay can't move under a payroll already paid: unpaid leave, and any leave of hourly staff. */
async function refuseIfPaid(db: Db, employeeId: string, isPaid: boolean, days: readonly Day[]): Promise<void> {
  if (isPaid) {
    const rate = await db.query.payRates.findFirst({where: and(eq(payRates.employeeId, employeeId), lte(payRates.from, days[0] ?? '')), orderBy: desc(payRates.from)});
    if (rate?.basis !== 'hourly') return;
  }
  for (const month of new Set(days.map(monthOf))) await refuseIfFinal(db, month);
}

export type Paper = {name: string; bytes: Uint8Array};

export async function askForLeave(ctx: Context, files: Pick<R2Bucket, 'put' | 'delete'>, input: LeaveInput, paper: Paper | null): Promise<string> {
  const {db, now, actor} = ctx;
  const employeeId = ownRecord(ctx);
  const booked = await db.$count(leaveDays, eq(leaveDays.employeeId, employeeId));
  const {type, days, halves, problem} = await planLeave(ctx, employeeId, input);
  if (problem) throw new Refusal(problem);
  await refuseIfPaid(db, employeeId, type.isPaid, days.map(({day}) => day));
  const person = await findEmployee(db, employeeId);

  const id = crypto.randomUUID();
  const paperKey = paper ? `leave/${id}` : null;
  if (paper && paperKey) await storePaper(files, paperKey, paper);
  const notice = noticeFor(db, await deciders(db, actor.userId), {title: `${displayName(person)} asked for leave`, body: `${type.name}, ${formatRange(input.from, input.to)}: ${formatHalves(halves)}.`, href: '/leave', email: true}, now);
  try {
    await db.batch([
      db.insert(leaveRequests).values({id, employeeId, typeId: type.id, from: input.from, to: input.to, part: input.part, halves, reason: input.reason, paperKey, paperName: paper?.name.slice(0, 120) ?? null, createdAt: now}),
      // One statement for every day, however long the leave. It fails the whole request if a day is taken, or if
      // other leave was booked since this was planned: the days left were worked out without it.
      db.insert(leaveDays).select(sql`SELECT CASE WHEN (SELECT count(*) FROM leave_days WHERE employee_id = ${employeeId} AND request_id <> ${id}) = ${booked} THEN ${id} END, ${employeeId}, value->>'day', value->>'halves' FROM json_each(${JSON.stringify(days)})`),
      ...(notice ? [notice] : []),
    ]);
  } catch (error) {
    if (paperKey) await files.delete(paperKey);
    // Planned again with the other leave in it, which goes through or says what is wrong.
    if (/constraint failed: leave_days/.test(describe(error))) return askForLeave(ctx, files, input, paper);
    throw error;
  }
  return id;
}

/** An error's message with its cause's: Drizzle wraps the database's own. */
const describe = (error: unknown): string => (error instanceof Error ? `${error.message} ${error.cause === undefined ? '' : describe(error.cause)}` : String(error));

async function storePaper(files: Pick<R2Bucket, 'put'>, key: string, {bytes}: Paper): Promise<void> {
  if (bytes.byteLength > PAPER_MAX_BYTES) throw new Refusal('That file is over 10 MB. Try a photo of it instead.');
  const contentType = paperType(bytes);
  if (!contentType) throw new Refusal('Attach a PDF, JPEG or PNG.');
  await files.put(key, bytes, {httpMetadata: {contentType}});
}

/** Adds the paper to a request made before they had it, as a medical certificate often is. */
export async function attachPaper(ctx: Context, files: Pick<R2Bucket, 'put'>, id: string, paper: Paper): Promise<void> {
  const request = await findRequest(ctx.db, id);
  if (request.employeeId !== ctx.actor.employeeId) need(ctx, 'manager');
  if (request.state !== 'pending' && request.state !== 'approved') throw new Refusal('This request is closed.');
  await storePaper(files, `leave/${id}`, paper);
  await ctx.db.batch([
    ctx.db.update(leaveRequests).set({paperKey: `leave/${id}`, paperName: paper.name.slice(0, 120)}).where(eq(leaveRequests.id, id)),
    audit(ctx, 'Attached a paper to a leave request', request.employeeId),
  ]);
}

/** The paper itself, for its owner and those who decide. */
export async function readPaper(ctx: Context, files: Pick<R2Bucket, 'get'>, id: string): Promise<{object: R2ObjectBody; name: string}> {
  const request = await findRequest(ctx.db, id);
  needSelfOr(ctx, request.employeeId, 'manager');
  const object = request.paperKey ? await files.get(request.paperKey) : null;
  if (!object) throw new Refusal('There is no paper on this request.', 404);
  return {object, name: request.paperName ?? 'paper'};
}

async function findRequest(db: Db, id: string): Promise<LeaveRequest> {
  const row = await db.query.leaveRequests.findFirst({where: eq(leaveRequests.id, id)});
  if (!row) throw new Refusal('That request is no longer here.', 404);
  return row;
}

/** Closes a request in `from` state, giving its days back unless it was approved. False when someone else got there first. */
async function settle(ctx: Context, id: string, from: LeaveRequest['state'], to: LeaveRequest['state'], note: string): Promise<boolean> {
  const {db, actor, now} = ctx;
  const [moved] = await db.batch([
    db.update(leaveRequests).set({state: to, decidedBy: actor.userId, decidedAt: now, decisionNote: note}).where(and(eq(leaveRequests.id, id), eq(leaveRequests.state, from))),
    db.delete(leaveDays).where(and(eq(leaveDays.requestId, id), inArray(leaveDays.requestId, db.select({id: leaveRequests.id}).from(leaveRequests).where(and(eq(leaveRequests.id, id), inArray(leaveRequests.state, ['declined', 'cancelled'])))))),
  ]);
  return changed(moved) === 1;
}

export async function decideLeave(ctx: Context, {id, isApproved, note}: z.infer<typeof decisionInput>): Promise<void> {
  need(ctx, 'manager');
  const {db, now, actor} = ctx;
  const request = await findRequest(db, id);
  needNotSelf(ctx, request.employeeId);
  const [type, person] = await Promise.all([db.query.leaveTypes.findFirst({where: eq(leaveTypes.id, request.typeId)}), findEmployee(db, request.employeeId)]);
  if (isApproved) {
    const days = await db.select({day: leaveDays.day}).from(leaveDays).where(eq(leaveDays.requestId, id)).orderBy(asc(leaveDays.day));
    await refuseIfPaid(db, request.employeeId, type?.isPaid ?? true, days.map(({day}) => day));
  }
  if (!(await settle(ctx, id, 'pending', isApproved ? 'approved' : 'declined', note))) throw new Refusal('Someone already decided on this.');
  const when = formatRange(request.from, request.to);
  const notice = person.userId && person.userId !== actor.userId ? noticeFor(db, [person.userId], {title: isApproved ? 'Your leave is approved' : 'Your leave was turned down', body: `${type?.name ?? 'Leave'}, ${when}.${note ? `\n\n${note}` : ''}`, href: '/me/leave', email: true}, now) : null;
  await db.batch([audit(ctx, `${isApproved ? 'Approved' : 'Turned down'} ${person.fullName}’s leave, ${when}`, request.employeeId), ...(notice ? [notice] : [])]);
}

export async function cancelLeave(ctx: Context, id: string): Promise<void> {
  const {db, now, actor} = ctx;
  const request = await findRequest(db, id);
  const isOwn = request.employeeId === actor.employeeId;
  if (!isOwn) need(ctx, 'manager');
  if (request.state !== 'pending' && request.state !== 'approved') throw new Refusal('This request is already closed.');
  if (isOwn && actor.role !== 'owner' && request.state === 'approved' && request.from <= dayAt(now)) throw new Refusal('This leave has started. Ask your manager to change it.');
  const [type, person] = await Promise.all([db.query.leaveTypes.findFirst({where: eq(leaveTypes.id, request.typeId)}), findEmployee(db, request.employeeId)]);
  if (request.state === 'approved') {
    const days = await db.select({day: leaveDays.day}).from(leaveDays).where(eq(leaveDays.requestId, id)).orderBy(asc(leaveDays.day));
    await refuseIfPaid(db, request.employeeId, type?.isPaid ?? true, days.map(({day}) => day));
  }
  if (!(await settle(ctx, id, request.state, 'cancelled', ''))) throw new Refusal('This request has just changed. Look again.');
  const when = formatRange(request.from, request.to);
  const to = isOwn ? await deciders(db, actor.userId) : person.userId ? [person.userId] : [];
  const notice = noticeFor(db, to, {title: isOwn ? `${displayName(person)} cancelled their leave` : 'Your leave was cancelled', body: `${type?.name ?? 'Leave'}, ${when}.`, href: isOwn ? '/leave' : '/me/leave', email: !isOwn || request.state === 'approved'}, now);
  await db.batch([audit(ctx, `Cancelled ${person.fullName}’s leave, ${when}`, request.employeeId), ...(notice ? [notice] : [])]);
}

export async function adjustLeave(ctx: Context, input: z.infer<typeof adjustmentInput>): Promise<void> {
  need(ctx, 'manager');
  needNotSelf(ctx, input.employeeId);
  const {db, now, actor} = ctx;
  const [person, type] = await Promise.all([findEmployee(db, input.employeeId), db.query.leaveTypes.findFirst({where: eq(leaveTypes.id, input.typeId)})]);
  if (!type?.tiers) throw new Refusal('That kind of leave has no limit to change.');
  await db.batch([
    db.insert(leaveAdjustments).values({...input, createdBy: actor.userId, createdAt: now}),
    audit(ctx, `${input.halves > 0 ? 'Added' : 'Took'} ${formatHalves(Math.abs(input.halves))} of ${type.name.toLowerCase()} ${input.halves > 0 ? 'to' : 'from'} ${person.fullName}: ${input.reason}`, input.employeeId),
  ]);
}
