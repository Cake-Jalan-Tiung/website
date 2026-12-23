// Clocking in and out, and the timesheets that come of it.
import {and, asc, desc, eq, gt, gte, isNotNull, isNull, lt, lte, ne, or} from 'drizzle-orm';
import type {z} from 'zod';
import {changed, type Db} from '../db/db.server';
import {employees, holidays, leaveDays, leaveRequests, leaveTypes, outlets, overtimeDecisions, shifts} from '../db/schema';
import {addDays, dayAt, eachDay, firstOf, formatDay, formatMinutes, formatShortDay, instantAt, lastOf, monthOf, timeAt, type Day, type Month} from '../lib/dates';
import {deciders, noticeFor} from '../notify/notify.server';
import {isFinal, refuseIfFinal} from '../payroll/lock.server';
import {displayName, findEmployee} from '../people/people.server';
import {audit, need, needNotSelf, needSelfOr, ownRecord, type Context} from '../server/context.server';
import {Refusal} from '../server/refusal';
import type {overtimeInput, positionInput, shiftInput} from './input';
import {dayKind, holidaysFor} from './pattern';
import {extraMinutes, workedMinutes} from './time';

type Position = z.infer<typeof positionInput>;
/** A shift still open after this long was forgotten, not worked. */
const FORGOTTEN_MS = 14 * 3_600_000;
/** Further than this from the outlet is worth a manager's look. Phones indoors are often fifty metres out. */
export const FAR_METRES = 200;

/** Metres between two points, by the haversine formula. */
export function metresBetween(a: {lat: number; lng: number}, b: {lat: number; lng: number}): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.sqrt(h)));
}

/** The outlet they are at: the nearest one with a pin, since people help out at other branches. Location is recorded, never required. */
async function placeOf(db: Db, position: Position, usualOutlet: string | null): Promise<{outletId: string | null; distance: number | null}> {
  if (!position) return {outletId: usualOutlet, distance: null};
  let nearest: {outletId: string; distance: number} | null = null;
  for (const {id, lat, lng} of await db.select().from(outlets)) {
    if (lat === null || lng === null) continue;
    const distance = metresBetween(position, {lat, lng});
    if (!nearest || distance < nearest.distance) nearest = {outletId: id, distance};
  }
  return nearest ?? {outletId: usualOutlet, distance: null};
}

const openShiftOf = (db: Db, employeeId: string) => db.query.shifts.findFirst({where: and(eq(shifts.employeeId, employeeId), isNull(shifts.clockOut))});

export async function clockIn(ctx: Context, position: Position): Promise<void> {
  const {db, now} = ctx;
  const id = ownRecord(ctx);
  const person = await findEmployee(db, id);
  const today = dayAt(now);
  if (today < person.joinedOn) throw new Refusal(`Your first day is ${formatDay(person.joinedOn)}.`);
  if (person.leftOn && today > person.leftOn) throw new Refusal('Your last day has passed.');
  const [{outletId, distance}, rules] = await Promise.all([placeOf(db, position, person.outletId), db.query.company.findFirst({columns: {breakMinutes: true}})]);
  // The database allows one open shift a person: a second tap adds nothing.
  const result = await db.insert(shifts).values({employeeId: id, day: today, clockIn: now, breakMinutes: rules?.breakMinutes ?? 60, outletId, inDistance: distance}).onConflictDoNothing();
  if (changed(result) === 0) throw new Refusal('You’re already clocked in.');
}

export async function clockOut(ctx: Context, position: Position): Promise<void> {
  const {db, now} = ctx;
  const id = ownRecord(ctx);
  const person = await findEmployee(db, id);
  const {distance} = await placeOf(db, position, person.outletId);
  const result = await db.update(shifts).set({clockOut: now, outDistance: distance}).where(and(eq(shifts.employeeId, id), isNull(shifts.clockOut)));
  if (changed(result) === 0) throw new Refusal('You’re not clocked in.');
}

/** What the clock on someone's home page shows. */
export async function readClock(ctx: Context) {
  if (!ctx.actor.employeeId) return null;
  const today = dayAt(ctx.now);
  const [open, pinned, todays] = await Promise.all([
    openShiftOf(ctx.db, ctx.actor.employeeId),
    ctx.db.query.outlets.findFirst({columns: {id: true}, where: isNotNull(outlets.lat)}),
    ctx.db.select().from(shifts).where(and(eq(shifts.employeeId, ctx.actor.employeeId), eq(shifts.day, today))).orderBy(asc(shifts.clockIn)),
  ]);
  return {
    since: open?.clockIn.getTime() ?? null,
    /** Without a shop's place to compare with, there is no use asking for the phone's. */
    wantsPlace: pinned !== undefined,
    isForgotten: open !== undefined && ctx.now.getTime() - open.clockIn.getTime() > FORGOTTEN_MS,
    today: todays.map((shift) => ({in: timeAt(shift.clockIn), out: shift.clockOut ? timeAt(shift.clockOut) : null})),
  };
}

/** One person's month, day by day, as payroll will read it. */
export async function readTimesheet(ctx: Context, employeeId: string, month: Month) {
  needSelfOr(ctx, employeeId, 'manager');
  const {db, now, actor} = ctx;
  const [person, shiftRows, leaveRows, holidayRows, decisions, isLocked] = await Promise.all([
    findEmployee(db, employeeId),
    db.select({shift: shifts, outlet: outlets.name}).from(shifts).leftJoin(outlets, eq(outlets.id, shifts.outletId)).where(and(eq(shifts.employeeId, employeeId), gte(shifts.day, firstOf(month)), lte(shifts.day, lastOf(month)))).orderBy(asc(shifts.clockIn)),
    db.select({day: leaveDays.day, halves: leaveDays.halves, name: leaveTypes.name})
      .from(leaveDays)
      .innerJoin(leaveRequests, eq(leaveRequests.id, leaveDays.requestId))
      .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
      .where(and(eq(leaveDays.employeeId, employeeId), eq(leaveRequests.state, 'approved'), gte(leaveDays.day, firstOf(month)), lte(leaveDays.day, lastOf(month)))),
    // A holiday moved off a rest day can come from the last days of the month before.
    db.select().from(holidays).where(and(gte(holidays.day, addDays(firstOf(month), -14)), lte(holidays.day, lastOf(month)))),
    db.select().from(overtimeDecisions).where(and(eq(overtimeDecisions.employeeId, employeeId), gte(overtimeDecisions.day, firstOf(month)), lte(overtimeDecisions.day, lastOf(month)))),
    isFinal(db, month),
  ]);
  const pattern = {workDays: person.workDays, restDay: person.restDay};
  const theirs = holidaysFor(pattern, holidayRows.map(({day}) => day));
  const today = dayAt(now);
  const days = eachDay(firstOf(month), lastOf(month)).map((day) => {
    const kind = dayKind(day, pattern, theirs);
    const ofDay = shiftRows.filter(({shift}) => shift.day === day);
    const worked = ofDay.reduce((total, {shift}) => total + workedMinutes(shift), 0);
    const decision = decisions.find((entry) => entry.day === day);
    const leave = leaveRows.find((entry) => entry.day === day);
    const isEmployed = day >= person.joinedOn && (!person.leftOn || day <= person.leftOn);
    return {
      day,
      kind,
      holiday: kind === 'holiday' ? (holidayRows.find((entry) => entry.day === day)?.name ?? 'Public holiday, moved') : null,
      leave: leave ? {name: leave.name, halves: leave.halves} : null,
      worked,
      extra: worked > 0 ? extraMinutes(kind, worked, person.hoursPerDay) : 0,
      /** Minutes allowed; null until someone decides. */
      allowed: decision?.minutes ?? null,
      isMissing: isEmployed && kind === 'work' && !leave && ofDay.length === 0 && day < today,
      shifts: ofDay.map(({shift, outlet}) => ({
        id: shift.id, in: timeAt(shift.clockIn), out: shift.clockOut ? timeAt(shift.clockOut) : null, breakMinutes: shift.breakMinutes, outlet, note: shift.note, isEdited: shift.editedBy !== null,
        distance: Math.max(shift.inDistance ?? 0, shift.outDistance ?? 0) || null,
        isFar: Math.max(shift.inDistance ?? 0, shift.outDistance ?? 0) > FAR_METRES,
      })),
    };
  });
  return {
    employeeId, month, name: displayName(person), isLocked,
    canEdit: !isLocked && (actor.role === 'owner' || (actor.role === 'manager' && actor.employeeId !== employeeId)),
    worked: days.reduce((total, entry) => total + entry.worked, 0),
    undecided: days.reduce((total, entry) => total + (entry.allowed === null ? entry.extra : 0), 0),
    days,
  };
}
export type Timesheet = Awaited<ReturnType<typeof readTimesheet>>;

/** Everyone's month in a line each. */
export async function readTeamMonth(ctx: Context, month: Month) {
  need(ctx, 'manager');
  const people = await ctx.db.select({id: employees.id}).from(employees).where(and(lte(employees.joinedOn, lastOf(month)), or(isNull(employees.leftOn), gte(employees.leftOn, firstOf(month))))).orderBy(asc(employees.fullName));
  const sheets = await Promise.all(people.map(({id}) => readTimesheet(ctx, id, month)));
  return sheets.map(({employeeId, name, worked, undecided, days}) => ({
    employeeId, name, worked, undecided,
    daysWorked: days.filter((entry) => entry.worked > 0).length,
    /** Working days so far that should have hours on them, and those that have none. */
    expected: days.filter((entry) => entry.isMissing || (entry.kind === 'work' && !entry.leave && entry.shifts.length > 0)).length,
    missing: days.filter((entry) => entry.isMissing).length,
    /** Shifts someone forgot to end; one still being worked is nothing to look at. */
    forgotten: days.flatMap(({day, shifts: ofDay}) => ofDay.filter((shift) => shift.out === null && ctx.now.getTime() - instantAt(day, shift.in).getTime() > FORGOTTEN_MS)).length,
  }));
}

/** Adds a shift someone forgot to clock, or corrects one. The person is told either way. */
export async function saveShift(ctx: Context, input: z.infer<typeof shiftInput>): Promise<void> {
  need(ctx, 'manager');
  const {db, now, actor} = ctx;
  const existing = input.id ? await db.query.shifts.findFirst({where: eq(shifts.id, input.id)}) : undefined;
  if (input.id && !existing) throw new Refusal('That shift is no longer here.', 404);
  // A correction stays with the person whose shift it is, whatever the request says.
  const employeeId = existing?.employeeId ?? input.employeeId;
  needNotSelf(ctx, employeeId);
  const person = await findEmployee(db, employeeId);
  if (input.day < person.joinedOn || (person.leftOn && input.day > person.leftOn)) throw new Refusal(`${displayName(person)} didn’t work here that day.`);
  await refuseIfFinal(db, monthOf(input.day));
  if (existing) await refuseIfFinal(db, monthOf(existing.day));

  const from = instantAt(input.day, input.from);
  const to = input.to === null ? null : instantAt(input.to <= input.from ? addDays(input.day, 1) : input.day, input.to);
  if (from > now || (to && to > now)) throw new Refusal('That time hasn’t come yet.');
  if (!to && existing?.clockOut !== null) throw new Refusal('Enter when the shift ended.');
  const overlapping = await db.query.shifts.findFirst({
    where: and(eq(shifts.employeeId, employeeId), existing ? ne(shifts.id, existing.id) : undefined, to ? lt(shifts.clockIn, to) : undefined, or(isNull(shifts.clockOut), gt(shifts.clockOut, from))),
  });
  if (overlapping) throw new Refusal(`That overlaps their shift from ${timeAt(overlapping.clockIn)} on ${formatShortDay(overlapping.day)}.`);

  const times = {day: input.day, clockIn: from, clockOut: to, breakMinutes: input.breakMinutes, note: input.note, editedBy: actor.userId};
  const what = `${formatDay(input.day)}: ${input.from} to ${input.to ?? 'now'}`;
  const notice = person.userId && person.userId !== actor.userId ? noticeFor(db, [person.userId], {title: existing ? 'Your hours were corrected' : 'A shift was added for you', body: `${what}. ${input.note}`, href: `/me/hours?month=${monthOf(input.day)}`, email: false}, now) : null;
  await db.batch([
    existing ? db.update(shifts).set(times).where(eq(shifts.id, existing.id)) : db.insert(shifts).values({...times, employeeId, outletId: person.outletId}),
    audit(ctx, `${existing ? 'Corrected' : 'Added'} ${person.fullName}’s shift on ${what}`, employeeId),
    ...(notice ? [notice] : []),
  ]);
}

export async function removeShift(ctx: Context, id: string): Promise<void> {
  need(ctx, 'manager');
  const {db, now, actor} = ctx;
  const shift = await db.query.shifts.findFirst({where: eq(shifts.id, id)});
  if (!shift) return;
  needNotSelf(ctx, shift.employeeId);
  await refuseIfFinal(db, monthOf(shift.day));
  const person = await findEmployee(db, shift.employeeId);
  const what = `${formatDay(shift.day)}, ${timeAt(shift.clockIn)}`;
  const notice = person.userId && person.userId !== actor.userId ? noticeFor(db, [person.userId], {title: 'A shift of yours was removed', body: `${what}.`, href: `/me/hours?month=${monthOf(shift.day)}`, email: false}, now) : null;
  await db.batch([db.delete(shifts).where(eq(shifts.id, id)), audit(ctx, `Removed ${person.fullName}’s shift on ${what}`, shift.employeeId), ...(notice ? [notice] : [])]);
}

/** Allows a day's overtime, all or part of it, or turns it down with 0. */
export async function decideOvertime(ctx: Context, {employeeId, day, minutes}: z.infer<typeof overtimeInput>): Promise<void> {
  need(ctx, 'manager');
  needNotSelf(ctx, employeeId);
  const {db, now, actor} = ctx;
  const sheet = await readTimesheet(ctx, employeeId, monthOf(day));
  if (sheet.isLocked) await refuseIfFinal(db, monthOf(day));
  const extra = sheet.days.find((entry) => entry.day === day)?.extra ?? 0;
  if (minutes > extra) throw new Refusal(`They worked ${formatMinutes(extra)} past their normal hours that day.`);
  const person = await findEmployee(db, employeeId);
  const decision = {minutes, decidedBy: actor.userId, decidedAt: now};
  const notice = person.userId && person.userId !== actor.userId ? noticeFor(db, [person.userId], {title: minutes ? 'Your overtime was approved' : 'Your overtime was turned down', body: `${formatDay(day)}${minutes ? `: ${formatMinutes(minutes)}` : ''}.`, href: `/me/hours?month=${monthOf(day)}`, email: false}, now) : null;
  await db.batch([
    db.insert(overtimeDecisions).values({employeeId, day, ...decision}).onConflictDoUpdate({target: [overtimeDecisions.employeeId, overtimeDecisions.day], set: decision}),
    audit(ctx, minutes ? `Approved ${formatMinutes(minutes)} of overtime for ${person.fullName} on ${formatDay(day)}` : `Turned down ${person.fullName}’s overtime on ${formatDay(day)}`, employeeId),
    ...(notice ? [notice] : []),
  ]);
}

/** Who is in, and who is away, right now. */
export async function readToday(ctx: Context) {
  need(ctx, 'manager');
  const {db, now} = ctx;
  const today: Day = dayAt(now);
  const [people, todays, away, holidayRows] = await Promise.all([
    db.select().from(employees).where(and(lte(employees.joinedOn, today), or(isNull(employees.leftOn), gte(employees.leftOn, today)))).orderBy(asc(employees.fullName)),
    db.select().from(shifts).where(or(eq(shifts.day, today), isNull(shifts.clockOut))).orderBy(desc(shifts.clockIn)),
    db.select({employeeId: leaveDays.employeeId, name: leaveTypes.name}).from(leaveDays).innerJoin(leaveRequests, eq(leaveRequests.id, leaveDays.requestId)).innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId)).where(and(eq(leaveDays.day, today), eq(leaveRequests.state, 'approved'))),
    // One moved off a rest day can come from up to a fortnight before.
    db.select({day: holidays.day}).from(holidays).where(and(gte(holidays.day, addDays(today, -14)), lte(holidays.day, today))),
  ]);
  return people.map((person) => {
    const shift = todays.find((entry) => entry.employeeId === person.id);
    const leave = away.find((entry) => entry.employeeId === person.id);
    const pattern = {workDays: person.workDays, restDay: person.restDay};
    const kind = dayKind(today, pattern, holidaysFor(pattern, holidayRows.map(({day}) => day)));
    return {
      employeeId: person.id, name: displayName(person), position: person.position,
      state: shift ? (shift.clockOut ? ('done' as const) : ('in' as const)) : leave ? ('leave' as const) : kind === 'work' ? ('out' as const) : ('off' as const),
      kind,
      since: shift ? timeAt(shift.clockIn) : null,
      until: shift?.clockOut ? timeAt(shift.clockOut) : null,
      leave: leave?.name ?? null,
    };
  });
}

/** Once a shift: tells the person, and those who can correct it, that it was never ended. */
export async function remindOpenShifts(db: Db, now: Date): Promise<void> {
  const forgotten = await db
    .select({shift: shifts, person: employees})
    .from(shifts)
    .innerJoin(employees, eq(employees.id, shifts.employeeId))
    .where(and(isNull(shifts.clockOut), isNull(shifts.remindedAt), lt(shifts.clockIn, new Date(now.getTime() - FORGOTTEN_MS))));
  if (forgotten.length === 0) return;
  const managers = await deciders(db);
  for (const {shift, person} of forgotten) {
    const claim = await db.update(shifts).set({remindedAt: now}).where(and(eq(shifts.id, shift.id), isNull(shifts.remindedAt), isNull(shifts.clockOut)));
    if (changed(claim) === 0) continue;
    const when = `${formatDay(shift.day)}, from ${timeAt(shift.clockIn)}`;
    const mine = person.userId ? noticeFor(db, [person.userId], {title: 'You’re still clocked in', body: `${when}. Tell your manager when you finished, so your hours are right.`, href: '/', email: true}, now) : null;
    const theirs = noticeFor(db, managers.filter((id) => id !== person.userId), {title: `${displayName(person)} didn’t clock out`, body: `${when}. Enter when they finished.`, href: `/attendance/${person.id}?month=${monthOf(shift.day)}`, email: false}, now);
    if (mine) await mine;
    if (theirs) await theirs;
  }
}

/** Timesheets with overtime the asker can still decide on: a final month's is settled. */
export async function countUndecided(ctx: Context, months: readonly Month[]): Promise<number> {
  const sheets = await Promise.all(months.map(async (month) => ((await isFinal(ctx.db, month)) ? [] : readTeamMonth(ctx, month))));
  return sheets.flat().filter((line) => line.undecided > 0 && line.employeeId !== (ctx.actor.role === 'owner' ? null : ctx.actor.employeeId)).length;
}
