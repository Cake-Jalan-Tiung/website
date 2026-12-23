// The first page: today for whoever is looking.
import {count, eq} from 'drizzle-orm';
import {atLeast} from '../auth/roles';
import {countUndecided, readClock, readToday} from '../attendance/attendance.server';
import {readCalendar} from '../calendar/calendar.server';
import {leaveRequests} from '../db/schema';
import {addDays, addMonths, dayAt, monthOf, yearOf, type Day} from '../lib/dates';
import {readLeave} from '../leave/leave.server';
import {listPayrolls, readMyPay} from '../payroll/payroll.server';
import type {Context} from '../server/context.server';

/** EPF, SOCSO, EIS and PCB for a month are all due by the fifteenth of the next. */
const STATUTORY_DUE_DAY = 15;
export type Due = {day: Day; title: string; href: string; action: string; isLate: boolean};

async function readDue(ctx: Context): Promise<Due[]> {
  const today = dayAt(ctx.now);
  const {payrolls, next} = await listPayrolls(ctx);
  const due: Due[] = [];
  for (const {id, month, state, payOn} of payrolls.slice(0, 2)) {
    const contributions = `${addMonths(month, 1)}-${STATUTORY_DUE_DAY}`;
    if (state === 'draft') due.push({day: payOn, title: 'Finish the payroll and pay wages', href: `/payroll/${id}`, action: 'Open payroll', isLate: payOn < today});
    else if (payOn >= today) due.push({day: payOn, title: 'Pay wages', href: `/payroll/${id}`, action: 'Open payroll', isLate: false});
    if (contributions >= today) due.push({day: contributions, title: 'Pay EPF, SOCSO, EIS and PCB', href: `/payroll/${id}`, action: 'Open payroll', isLate: false});
  }
  // Nothing opened yet for a month that has ended: that is the next thing to do.
  if (next && next < monthOf(today)) due.push({day: `${addMonths(next, 1)}-07`, title: 'Start last month’s payroll', href: '/payroll', action: 'Start payroll', isLate: `${addMonths(next, 1)}-07` < today});
  return due.sort((a, b) => a.day.localeCompare(b.day));
}

export async function readHome(ctx: Context) {
  const today = dayAt(ctx.now);
  const {role, employeeId} = ctx.actor;
  const isTeam = atLeast(role, 'manager');
  const month = monthOf(today);
  const [clock, coming, team, due, own] = await Promise.all([
    readClock(ctx),
    readCalendar(ctx, today, addDays(today, 45)),
    isTeam ? Promise.all([readToday(ctx), ctx.db.select({count: count()}).from(leaveRequests).where(eq(leaveRequests.state, 'pending')), Promise.all([addMonths(month, -1), month].map(async (of) => ({month: of, people: await countUndecided(ctx, of)})))]) : null,
    role === 'owner' ? readDue(ctx) : [],
    employeeId ? Promise.all([readLeave(ctx, employeeId, yearOf(today)), readMyPay(ctx)]) : null,
  ]);
  return {
    today,
    clock,
    coming: coming.slice(0, 6),
    team: team ? {people: team[0], pendingLeave: team[1][0]?.count ?? 0, overtime: team[2].filter(({people}) => people > 0)} : null,
    due,
    mine: own
      ? {
          leave: own[0].types.filter((type) => type.id === 'annual' || type.id === 'sick').map(({id, name, balance}) => ({id, name, left: balance?.left ?? null})),
          payslip: own[1][0] ? {id: own[1][0].id, month: own[1][0].month, net: own[1][0].slip.net, payOn: own[1][0].payOn} : null,
        }
      : null,
  };
}
export type Home = Awaited<ReturnType<typeof readHome>>;
