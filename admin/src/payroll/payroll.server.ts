// The monthly payroll. A draft holds only what someone added by hand; its payslips are worked out from
// the records each time it is opened, so it is never out of date. Making it final writes the payslips down.
import {and, asc, desc, eq, gte, inArray, isNull, lt, lte, or} from 'drizzle-orm';
import type {z} from 'zod';
import {summariseMonth, type MonthSummary} from '../attendance/time';
import {findCompany} from '../company/company.server';
import type {Db} from '../db/db.server';
import {employees, holidays, leaveDays, leaveRequests, leaveTypes, monthlyItems, overtimeDecisions, payRates, payrollItems, payrolls, payslips, shifts, taxOpenings, taxReliefs, user, type PayslipPerson} from '../db/schema';
import {addDays, addMonths, dayAt, firstOf, formatDay, formatMinutes, formatMonth, lastOf, monthNumber, monthOf, yearOf, type Month} from '../lib/dates';
import {sum, type Sen} from '../lib/money';
import {noticeFor} from '../notify/notify.server';
import {displayName, findEmployee, type Employee} from '../people/people.server';
import {audit, need, ownRecord, type Context} from '../server/context.server';
import {Refusal} from '../server/refusal';
import {calculatePayslip, type AddedItem, type Payslip} from './calculate';
import type {ExportId} from './exports';
import type {finaliseInput, payrollItemInput} from './input';
import {isAddedKind, itemRule} from './items';
import {taxYear, type YearToDate} from './statutory/pcb';

export type Payroll = typeof payrolls.$inferSelect;
/** Something to look at before a payroll is final. `stop` keeps it from being finalised. */
export type Notice = {level: 'stop' | 'check'; text: string};
export type PayrollEntry = {employeeId: string; name: string; person: PayslipPerson; slip: Payslip; yearToDate: YearToDate; notices: Notice[]};

/** Minimum Wages Order 2024 (P.U.(A) 376/2024): a month's, and an hour's. */
const MINIMUM_WAGE = {monthly: 1_700_00, hourly: 8_72};

const personOnSlip = (person: Employee): PayslipPerson => ({
  code: person.code, fullName: person.fullName, position: person.position, identityNo: person.identityNo, passportCountry: person.passportCountry, isForeign: person.status === 'foreign',
  bankName: person.bankName, bankAccount: person.bankAccount, epfNo: person.epfNo, socsoNo: person.socsoNo, taxNo: person.taxNo,
});

const groupBy = <T extends {employeeId: string}>(rows: readonly T[]): Map<string, T[]> => Map.groupBy(rows, (row) => row.employeeId);

/** What each person has been paid and taxed this year before `month`: their final payslips here, and what came before Sarang. */
async function yearsToDate(db: Db, month: Month): Promise<(employeeId: string) => YearToDate> {
  const from = `${yearOf(month)}-01`;
  const [slips, openings, reliefs] = await Promise.all([
    db.select({employeeId: payslips.employeeId, slip: payslips.slip}).from(payslips).innerJoin(payrolls, eq(payrolls.id, payslips.payrollId)).where(and(eq(payrolls.state, 'final'), gte(payrolls.month, from), lt(payrolls.month, month))),
    db.select().from(taxOpenings).where(eq(taxOpenings.year, yearOf(month))),
    db.select().from(taxReliefs).where(and(gte(taxReliefs.month, from), lt(taxReliefs.month, month))),
  ]);
  const [slipsOf, openingOf, reliefsOf] = [groupBy(slips), groupBy(openings), groupBy(reliefs)];
  return (employeeId) => {
    const own = (slipsOf.get(employeeId) ?? []).map(({slip}) => slip);
    const opening = openingOf.get(employeeId)?.[0];
    return {
      pay: sum(own.map((slip) => slip.taxable)) + (opening?.pay ?? 0),
      epf: sum(own.map((slip) => slip.epfEmployee)) + (opening?.epf ?? 0),
      pcb: sum(own.map((slip) => slip.pcb)) + (opening?.pcb ?? 0),
      zakat: sum(own.map((slip) => slip.zakat)) + (opening?.zakat ?? 0),
      reliefs: sum((reliefsOf.get(employeeId) ?? []).map((row) => row.amount)) + (opening?.reliefs ?? 0),
    };
  };
}

function noticesFor(person: Employee, slip: Payslip, rate: {basis: 'monthly' | 'hourly'; amount: Sen}, summary: MonthSummary): Notice[] {
  const notices: Notice[] = [];
  const check = (when: boolean, text: string) => when && notices.push({level: 'check', text});
  if (slip.net < 0) notices.push({level: 'stop', text: 'Deductions are more than their pay. Take less this month.'});
  check(slip.net > 0 && !person.bankAccount, 'No bank account.');
  check(slip.epfEmployer > 0 && !person.epfNo, 'No EPF number.');
  check(slip.socsoEmployer > 0 && !person.socsoNo && !person.identityNo, 'No IC, passport or SOCSO number.');
  check(slip.pcb + slip.cp38 > 0 && !person.taxNo, 'Tax is deducted but there is no tax number.');
  check(rate.basis === 'hourly' ? rate.amount < MINIMUM_WAGE.hourly : person.employment === 'full_time' && rate.amount < MINIMUM_WAGE.monthly, `Below the minimum wage of RM${rate.basis === 'hourly' ? '8.72 an hour' : '1,700 a month'}.`);
  // Section 24(8): deductions in a month, statutory ones aside, stay within half of wages.
  check(slip.otherDeductions * 2 > slip.gross && slip.net >= 0, 'Deductions are over half of their wages.');
  check(summary.undecidedMinutes > 0, `${formatMinutes(summary.undecidedMinutes)} of overtime is undecided, so it isn’t paid here.`);
  check(summary.openShifts > 0, 'A shift has no end, so it isn’t counted.');
  return notices;
}

/** Works out every payslip of a month from the records as they are now. */
async function workOut(db: Db, payroll: Payroll): Promise<PayrollEntry[]> {
  const {month} = payroll;
  const [from, to] = [firstOf(month), lastOf(month)];
  const [people, rates, repeating, added, shiftRows, leaveRows, decisions, holidayRows, reliefs, yearToDate] = await Promise.all([
    db.select().from(employees).where(and(lte(employees.joinedOn, to), or(isNull(employees.leftOn), gte(employees.leftOn, from)))).orderBy(asc(employees.code)),
    db.select().from(payRates).where(lte(payRates.from, from)).orderBy(desc(payRates.from)),
    db.select().from(monthlyItems).where(and(lte(monthlyItems.fromMonth, month), or(isNull(monthlyItems.toMonth), gte(monthlyItems.toMonth, month)))),
    db.select().from(payrollItems).where(eq(payrollItems.payrollId, payroll.id)),
    db.select().from(shifts).where(and(gte(shifts.day, from), lte(shifts.day, to))),
    db.select({employeeId: leaveDays.employeeId, day: leaveDays.day, halves: leaveDays.halves, isPaid: leaveTypes.isPaid})
      .from(leaveDays).innerJoin(leaveRequests, eq(leaveRequests.id, leaveDays.requestId)).innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
      .where(and(eq(leaveRequests.state, 'approved'), gte(leaveDays.day, from), lte(leaveDays.day, to))),
    db.select().from(overtimeDecisions).where(and(gte(overtimeDecisions.day, from), lte(overtimeDecisions.day, to))),
    db.select({day: holidays.day}).from(holidays).where(and(gte(holidays.day, addDays(from, -14)), lte(holidays.day, to))),
    db.select().from(taxReliefs).where(eq(taxReliefs.month, month)),
    yearsToDate(db, month),
  ]);
  const [ratesOf, repeatingOf, addedOf, shiftsOf, leaveOf, decisionsOf, reliefsOf] = [groupBy(rates), groupBy(repeating), groupBy(added), groupBy(shiftRows), groupBy(leaveRows), groupBy(decisions), groupBy(reliefs)];
  const holidayDays = holidayRows.map(({day}) => day);

  return people.map((person) => {
    const rate = ratesOf.get(person.id)?.[0] ?? {basis: 'monthly' as const, amount: 0};
    const summary = summariseMonth({
      month, joinedOn: person.joinedOn, leftOn: person.leftOn, basis: rate.basis, hoursPerDay: person.hoursPerDay, pattern: person, holidays: holidayDays,
      shifts: shiftsOf.get(person.id) ?? [], leave: leaveOf.get(person.id) ?? [], overtime: new Map((decisionsOf.get(person.id) ?? []).map(({day, minutes}) => [day, minutes])),
    });
    const item = (isMonthly: boolean) => ({kind, label, amount}: {kind: string; label: string; amount: Sen}): AddedItem[] => (isAddedKind(kind) ? [{kind, label, amount, isMonthly}] : []);
    const items = [...(repeatingOf.get(person.id) ?? []).flatMap(item(true)), ...(addedOf.get(person.id) ?? []).flatMap(item(false))];
    const soFar = yearToDate(person.id);
    const slip = calculatePayslip(
      month,
      {
        status: person.status, dateOfBirth: person.dateOfBirth, joinedOn: person.joinedOn, leftOn: person.leftOn, basis: rate.basis, rate: rate.amount, hoursPerDay: person.hoursPerDay,
        tax: {isResident: person.isTaxResident, category: person.taxCategory, children: person.taxChildren, isDisabled: person.isDisabled, hasDisabledSpouse: person.hasDisabledSpouse},
        hasEpf: person.hasEpf, hasEis: person.hasEis, socso: person.socso,
      },
      summary.time,
      items,
      soFar,
      sum((reliefsOf.get(person.id) ?? []).map((row) => row.amount)),
    );
    const notices = noticesFor(person, slip, rate, summary);
    // PCB spreads the year's tax over what is left of it, so months paid before Sarang count.
    if (soFar.pay === 0 && monthNumber(month) > 1 && person.joinedOn < from) notices.push({level: 'check', text: 'No pay from earlier this year is entered, so PCB may come out too low. Add it under their tax.'});
    if (rate.amount === 0) notices.unshift({level: 'stop', text: 'No pay is set for this month.'});
    return {employeeId: person.id, name: displayName(person), person: personOnSlip(person), slip, yearToDate: soFar, notices};
  });
}

async function findPayroll(db: Db, id: string): Promise<Payroll> {
  const row = await db.query.payrolls.findFirst({where: eq(payrolls.id, id)});
  if (!row) throw new Refusal('That payroll is no longer here.', 404);
  return row;
}

/** A payroll's payslips: written down when it is final, worked out when it is a draft. */
export async function entriesOf(db: Db, payroll: Payroll): Promise<PayrollEntry[]> {
  if (payroll.state === 'draft') return workOut(db, payroll);
  const [rows, yearToDate] = await Promise.all([db.select().from(payslips).where(eq(payslips.payrollId, payroll.id)), yearsToDate(db, payroll.month)]);
  return rows
    .map(({employeeId, person, slip}) => ({employeeId, name: person.fullName, person, slip, yearToDate: yearToDate(employeeId), notices: []}))
    .sort((a, b) => a.person.code.localeCompare(b.person.code));
}

const TOTALS = ['gross', 'claims', 'net', 'cost', 'epfEmployee', 'epfEmployer', 'socsoEmployee', 'lindung24', 'socsoEmployer', 'eisEmployee', 'eisEmployer', 'pcb', 'cp38', 'otherDeductions'] as const;
export type Totals = Record<(typeof TOTALS)[number], Sen>;
export function totalsOf(entries: readonly Pick<PayrollEntry, 'slip'>[]): Totals {
  const total = (key: (typeof TOTALS)[number]) => sum(entries.map(({slip}) => slip[key]));
  return {
    gross: total('gross'), claims: total('claims'), net: total('net'), cost: total('cost'), epfEmployee: total('epfEmployee'), epfEmployer: total('epfEmployer'), socsoEmployee: total('socsoEmployee'),
    lindung24: total('lindung24'), socsoEmployer: total('socsoEmployer'), eisEmployee: total('eisEmployee'), eisEmployer: total('eisEmployer'), pcb: total('pcb'), cp38: total('cp38'), otherDeductions: total('otherDeductions'),
  };
}

export async function listPayrolls(ctx: Context) {
  need(ctx, 'owner');
  const {db, now} = ctx;
  const rows = await db.select().from(payrolls).orderBy(desc(payrolls.month)).limit(36);
  const slips = rows.length ? await db.select({payrollId: payslips.payrollId, slip: payslips.slip}).from(payslips).where(inArray(payslips.payrollId, rows.map(({id}) => id))) : [];
  const current = monthOf(dayAt(now));
  const newest = rows[0]?.month;
  return {
    payrolls: rows.map(({id, month, state, payOn}) => {
      const own = slips.filter((slip) => slip.payrollId === id);
      return {id, month, state, payOn, people: own.length, totals: state === 'final' ? totalsOf(own) : null};
    }),
    /** The month a new payroll would be for; null while the last one is still a draft. */
    next: rows[0]?.state === 'draft' ? null : newest ? addMonths(newest, 1) : current,
    canPickMonth: rows.length === 0,
    current,
  };
}

/** Opens a month's payroll. Months go in order, since each one's tax builds on the last. */
export async function startPayroll(ctx: Context, month: Month): Promise<string> {
  need(ctx, 'owner');
  const {db, now} = ctx;
  if (month > addMonths(monthOf(dayAt(now)), 1)) throw new Refusal('That month is too far ahead.');
  const last = await db.query.payrolls.findFirst({orderBy: desc(payrolls.month)});
  if (last?.month === month) return last.id;
  if (last?.state === 'draft') throw new Refusal(`Finish ${formatMonth(last.month)} first.`);
  if (last && month !== addMonths(last.month, 1)) throw new Refusal(`${formatMonth(addMonths(last.month, 1))} comes next.`);
  const {payDay} = await findCompany(db);
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(payrolls).values({id, month, payOn: `${addMonths(month, 1)}-${String(payDay).padStart(2, '0')}`, createdAt: now}),
    audit(ctx, `Started ${formatMonth(month)}’s payroll`),
  ]);
  return id;
}

export async function readPayroll(ctx: Context, id: string) {
  need(ctx, 'owner');
  const {db, now} = ctx;
  const payroll = await findPayroll(db, id);
  const [entries, items, newest, by] = await Promise.all([
    entriesOf(db, payroll),
    db.select().from(payrollItems).where(eq(payrollItems.payrollId, id)),
    db.query.payrolls.findFirst({columns: {id: true}, orderBy: desc(payrolls.month)}),
    payroll.finalisedBy ? db.query.user.findFirst({columns: {name: true}, where: eq(user.id, payroll.finalisedBy)}) : undefined,
  ]);
  const notices: Notice[] = [];
  if (taxYear(yearOf(payroll.month)).isProvisional) notices.push({level: 'check', text: `PCB uses LHDN’s ${taxYear(yearOf(payroll.month)).year} tables: the ${yearOf(payroll.month)} ones aren’t in Sarang yet. Compare with LHDN’s calculator before you pay.`});
  if (payroll.state === 'draft' && dayAt(now) < lastOf(payroll.month)) notices.push({level: 'check', text: `${formatMonth(payroll.month)} isn’t over. Hours and leave after today won’t be in it.`});
  if (payroll.state === 'draft' && entries.length === 0) notices.push({level: 'stop', text: 'Nobody worked here that month. Add people first.'});
  return {
    ...payroll,
    finalisedAt: payroll.finalisedAt?.getTime() ?? null,
    finalisedBy: by?.name ?? null,
    entries,
    totals: totalsOf(entries),
    items: items.map(({id: itemId, employeeId, kind, label, amount}) => ({id: itemId, employeeId, kind, label, amount})),
    notices,
    canReopen: payroll.state === 'final' && newest?.id === id,
  };
}
export type PayrollView = Awaited<ReturnType<typeof readPayroll>>;

async function needDraft(db: Db, id: string): Promise<Payroll> {
  const payroll = await findPayroll(db, id);
  if (payroll.state !== 'draft') throw new Refusal(`${formatMonth(payroll.month)}’s payroll is final. Reopen it first.`);
  return payroll;
}

export async function addPayrollItem(ctx: Context, input: z.infer<typeof payrollItemInput>): Promise<void> {
  need(ctx, 'owner');
  if (!isAddedKind(input.kind)) throw new Refusal('Pick what it is.');
  const payroll = await needDraft(ctx.db, input.payrollId);
  const person = await findEmployee(ctx.db, input.employeeId);
  const label = input.label || itemRule(input.kind).label;
  await ctx.db.batch([ctx.db.insert(payrollItems).values({...input, label}), audit(ctx, `Added ${label} to ${person.fullName}’s ${formatMonth(payroll.month)} pay`, person.id)]);
}

export async function removePayrollItem(ctx: Context, id: string): Promise<void> {
  need(ctx, 'owner');
  const item = await ctx.db.query.payrollItems.findFirst({where: eq(payrollItems.id, id)});
  if (!item) return;
  const payroll = await needDraft(ctx.db, item.payrollId);
  await ctx.db.batch([ctx.db.delete(payrollItems).where(eq(payrollItems.id, id)), audit(ctx, `Removed ${item.label} from ${formatMonth(payroll.month)}’s payroll`, item.employeeId)]);
}

export async function setPayOn(ctx: Context, id: string, payOn: string): Promise<void> {
  need(ctx, 'owner');
  const payroll = await needDraft(ctx.db, id);
  // Section 19: wages are due within seven days of the end of the month they are for.
  const latest = addDays(lastOf(payroll.month), 7);
  if (payOn < firstOf(payroll.month) || payOn > latest) throw new Refusal(`Wages for ${formatMonth(payroll.month)} are due by ${formatDay(latest)}.`);
  await ctx.db.update(payrolls).set({payOn}).where(eq(payrolls.id, id));
}

/** Writes the payslips down and tells everyone theirs is ready. Refused when the totals moved since the owner looked. */
export async function finalisePayroll(ctx: Context, {id, net, cost}: z.infer<typeof finaliseInput>): Promise<void> {
  need(ctx, 'owner');
  const {db, now, actor} = ctx;
  const payroll = await needDraft(db, id);
  const entries = await workOut(db, payroll);
  if (entries.length === 0) throw new Refusal('There is nobody to pay.');
  const blocked = entries.find(({notices}) => notices.some(({level}) => level === 'stop'));
  if (blocked) throw new Refusal(`${blocked.name}: ${blocked.notices.find(({level}) => level === 'stop')?.text}`);
  const totals = totalsOf(entries);
  if (totals.net !== net || totals.cost !== cost) throw new Refusal('Something changed since you opened this. Check the new totals, then finalise.', 409);

  const logins = await db.select({employeeId: employees.id, userId: employees.userId}).from(employees);
  const readers = entries.flatMap(({employeeId}) => logins.find((row) => row.employeeId === employeeId)?.userId ?? []);
  const notice = noticeFor(db, readers, {title: `Your ${formatMonth(payroll.month)} payslip is ready`, body: `Pay day is ${formatDay(payroll.payOn)}.`, href: '/me/pay', email: true}, now);
  // One transaction. Two owners pressing at once can't both write: a payroll holds one payslip a person.
  await db.batch([
    db.update(payrolls).set({state: 'final', finalisedBy: actor.userId, finalisedAt: now}).where(and(eq(payrolls.id, id), eq(payrolls.state, 'draft'))),
    ...entries.map(({employeeId, person, slip}) => db.insert(payslips).values({payrollId: id, employeeId, person, slip})),
    audit(ctx, `Made ${formatMonth(payroll.month)}’s payroll final`),
    ...(notice ? [notice] : []),
  ]);
}

/** Turns the newest payroll back into a draft. Its payslips are withdrawn until it is final again. */
export async function reopenPayroll(ctx: Context, id: string): Promise<void> {
  need(ctx, 'owner');
  const {db} = ctx;
  const payroll = await findPayroll(db, id);
  const newest = await db.query.payrolls.findFirst({columns: {id: true, month: true}, orderBy: desc(payrolls.month)});
  if (newest?.id !== id) throw new Refusal('Only the latest payroll can be reopened: later ones build on this one.');
  if (payroll.state !== 'final') return;
  await db.batch([
    db.delete(payslips).where(eq(payslips.payrollId, id)),
    db.update(payrolls).set({state: 'draft', finalisedBy: null, finalisedAt: null}).where(eq(payrolls.id, id)),
    audit(ctx, `Reopened ${formatMonth(payroll.month)}’s payroll`),
  ]);
}

export async function discardPayroll(ctx: Context, id: string): Promise<void> {
  need(ctx, 'owner');
  const payroll = await needDraft(ctx.db, id);
  await ctx.db.batch([ctx.db.delete(payrolls).where(and(eq(payrolls.id, id), eq(payrolls.state, 'draft'))), audit(ctx, `Discarded ${formatMonth(payroll.month)}’s draft payroll`)]);
}

/** The asker's own payslips, final ones only, newest first. */
export async function readMyPay(ctx: Context) {
  const employeeId = ownRecord(ctx);
  const rows = await ctx.db
    .select({id: payslips.id, month: payrolls.month, payOn: payrolls.payOn, slip: payslips.slip})
    .from(payslips).innerJoin(payrolls, eq(payrolls.id, payslips.payrollId))
    .where(and(eq(payslips.employeeId, employeeId), eq(payrolls.state, 'final')))
    .orderBy(desc(payrolls.month));
  return rows.map(({id, month, payOn, slip}) => ({id, month, payOn, slip}));
}

/** Everything a payslip's PDF says. The person's own, or anyone's for an owner. */
export async function readPayslip(ctx: Context, payrollId: string, employeeId: string) {
  if (ctx.actor.employeeId !== employeeId) need(ctx, 'owner');
  const {db} = ctx;
  const payroll = await findPayroll(db, payrollId);
  if (payroll.state !== 'final') throw new Refusal('This payslip isn’t final yet.', 404);
  const [entry, company] = await Promise.all([entriesOf(db, payroll).then((entries) => entries.find((candidate) => candidate.employeeId === employeeId)), findCompany(db)]);
  if (!entry) throw new Refusal('There is no payslip for them that month.', 404);
  return {company, month: payroll.month, payOn: payroll.payOn, ...entry};
}
export type PayslipView = Awaited<ReturnType<typeof readPayslip>>;

/** By the payslip's own id, which is what staff links carry. */
export async function readPayslipById(ctx: Context, id: string): Promise<PayslipView> {
  const row = await ctx.db.query.payslips.findFirst({columns: {payrollId: true, employeeId: true}, where: eq(payslips.id, id)});
  if (!row) throw new Refusal('That payslip is no longer here.', 404);
  return readPayslip(ctx, row.payrollId, row.employeeId);
}

/** What an export is made from. Only a final payroll leaves the app, so no file is ever paid from a draft. */
export async function readExport(ctx: Context, id: string, file: ExportId) {
  need(ctx, 'owner');
  const payroll = await findPayroll(ctx.db, id);
  if (payroll.state !== 'final') throw new Refusal('Make the payroll final first.');
  const [entries, {taxNo}] = await Promise.all([entriesOf(ctx.db, payroll), findCompany(ctx.db)]);
  if (file === 'cp39') {
    if (!taxNo) throw new Refusal('Add the company’s employer tax number (E) in Settings first.');
    const missing = entries.find(({person, slip}) => slip.pcb + slip.cp38 > 0 && !person.taxNo);
    if (missing) throw new Refusal(`${missing.name} has no tax number, which LHDN’s file needs. Reopen the payroll, add it under People, and finalise again.`);
  }
  return {month: payroll.month, taxNo, entries};
}
