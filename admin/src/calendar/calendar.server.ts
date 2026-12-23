// The shared calendar: public holidays, the shop's events, and who is away.
import {and, asc, eq, gte, lte} from 'drizzle-orm';
import type {z} from 'zod';
import {atLeast} from '../auth/roles';
import {employees, events, holidays, leaveDays, leaveRequests, leaveTypes, user} from '../db/schema';
import {formatDay, formatRange, monthOf, type Day} from '../lib/dates';
import {noticeFor} from '../notify/notify.server';
import {refuseIfFinal} from '../payroll/lock.server';
import {displayName} from '../people/people.server';
import {audit, need, type Context} from '../server/context.server';
import type {eventInput, holidayInput} from './input';

export type CalendarEntry = {id: string; kind: 'holiday' | 'event' | 'leave'; from: Day; to: Day; title: string; detail: string};

/** Everything between two days, in order. Staff see their own leave; managers see the team's. */
export async function readCalendar(ctx: Context, from: Day, to: Day): Promise<CalendarEntry[]> {
  const {db, actor} = ctx;
  const isTeam = atLeast(actor.role, 'manager');
  const [holidayRows, eventRows, leaveRows] = await Promise.all([
    db.select().from(holidays).where(and(gte(holidays.day, from), lte(holidays.day, to))),
    db.select().from(events).where(and(lte(events.from, to), gte(events.to, from))),
    isTeam || actor.employeeId
      ? db.selectDistinct({id: leaveRequests.id, from: leaveRequests.from, to: leaveRequests.to, part: leaveRequests.part, type: leaveTypes.name, employeeId: leaveRequests.employeeId, fullName: employees.fullName, preferredName: employees.preferredName})
          .from(leaveDays)
          .innerJoin(leaveRequests, eq(leaveRequests.id, leaveDays.requestId))
          .innerJoin(leaveTypes, eq(leaveTypes.id, leaveRequests.typeId))
          .innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
          .where(and(eq(leaveRequests.state, 'approved'), gte(leaveDays.day, from), lte(leaveDays.day, to), isTeam ? undefined : eq(leaveDays.employeeId, actor.employeeId ?? '')))
      : [],
  ]);
  const entries: CalendarEntry[] = [
    ...holidayRows.map((row) => ({id: row.day, kind: 'holiday' as const, from: row.day, to: row.day, title: row.name, detail: row.isTentative ? 'Public holiday, date to be confirmed' : 'Public holiday'})),
    ...eventRows.map((row) => ({id: row.id, kind: 'event' as const, from: row.from, to: row.to, title: row.title, detail: [row.time, row.place].filter(Boolean).join(', ')})),
    ...leaveRows.map((row) => ({id: row.id, kind: 'leave' as const, from: row.from, to: row.to, title: row.employeeId === actor.employeeId ? 'You’re on leave' : `${displayName(row)} is away`, detail: row.part === 'full' ? row.type : `${row.type}, ${row.part === 'am' ? 'morning' : 'afternoon'}`})),
  ];
  return entries.sort((a, b) => a.from.localeCompare(b.from) || a.title.localeCompare(b.title));
}

export async function readEvent(ctx: Context, id: string) {
  return (await ctx.db.query.events.findFirst({where: eq(events.id, id)})) ?? null;
}

/** Puts an event on everyone's calendar. A new one tells the whole team. */
export async function saveEvent(ctx: Context, {id, ...event}: z.infer<typeof eventInput>): Promise<void> {
  need(ctx, 'manager');
  const {db, now, actor} = ctx;
  if (id) {
    await db.batch([db.update(events).set(event).where(eq(events.id, id)), audit(ctx, `Changed the event “${event.title}”`)]);
    return;
  }
  const team = await db.select({id: user.id}).from(user).where(eq(user.isActive, true));
  const when = `${formatRange(event.from, event.to)}${event.time ? `, ${event.time}` : ''}${event.place ? `, ${event.place}` : ''}`;
  const notice = noticeFor(db, team.map((row) => row.id).filter((userId) => userId !== actor.userId), {title: event.title, body: `${when}.${event.note ? `\n\n${event.note}` : ''}`, href: '/calendar', email: true}, now);
  await db.batch([db.insert(events).values({...event, createdBy: actor.userId, createdAt: now}), audit(ctx, `Added the event “${event.title}”`), ...(notice ? [notice] : [])]);
}

export async function removeEvent(ctx: Context, id: string): Promise<void> {
  need(ctx, 'manager');
  const event = await readEvent(ctx, id);
  if (!event) return;
  await ctx.db.batch([ctx.db.delete(events).where(eq(events.id, id)), audit(ctx, `Removed the event “${event.title}”`)]);
}

export async function listHolidays(ctx: Context, year: number) {
  return ctx.db.select().from(holidays).where(and(gte(holidays.day, `${year}-01-01`), lte(holidays.day, `${year}-12-31`))).orderBy(asc(holidays.day));
}

/** Holidays decide what a worked day pays, so a paid month's can't change. */
export async function saveHoliday(ctx: Context, holiday: z.infer<typeof holidayInput>): Promise<void> {
  need(ctx, 'owner');
  await refuseIfFinal(ctx.db, monthOf(holiday.day));
  const {day, ...rest} = holiday;
  await ctx.db.batch([ctx.db.insert(holidays).values(holiday).onConflictDoUpdate({target: holidays.day, set: rest}), audit(ctx, `Set ${formatDay(day)} as ${holiday.name}`)]);
}

export async function removeHoliday(ctx: Context, day: Day): Promise<void> {
  need(ctx, 'owner');
  await refuseIfFinal(ctx.db, monthOf(day));
  await ctx.db.batch([ctx.db.delete(holidays).where(eq(holidays.day, day)), audit(ctx, `Removed the holiday on ${formatDay(day)}`)]);
}
