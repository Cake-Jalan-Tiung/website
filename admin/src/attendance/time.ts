// From clock times to the month's time as payroll needs it.
import {eachDay, firstOf, lastOf, type Day, type Month} from '../lib/dates';
import {NO_TIME, type MonthTime, type PayBasis} from '../payroll/calculate';
import {dayKind, holidaysFor, type DayKind, type WorkPattern} from './pattern';

export type Shift = {day: Day; clockIn: Date; clockOut: Date | null; breakMinutes: number};
export type LeaveDay = {day: Day; halves: number; isPaid: boolean};

/** Section 60A(1)(a): nobody works past five hours without a break, so a longer shift has one taken off it. */
export const BREAK_AFTER_MINUTES = 5 * 60;

export function workedMinutes({clockIn, clockOut, breakMinutes}: Pick<Shift, 'clockIn' | 'clockOut' | 'breakMinutes'>): number {
  if (!clockOut) return 0;
  const minutes = Math.max(0, Math.floor((clockOut.getTime() - clockIn.getTime()) / 60_000));
  return minutes > BREAK_AFTER_MINUTES ? Math.max(BREAK_AFTER_MINUTES, minutes - breakMinutes) : minutes;
}

/** Minutes past the day's normal hours; on a day off, every minute. */
export const extraMinutes = (kind: DayKind, worked: number, hoursPerDay: number): number => (kind === 'off' ? worked : Math.max(0, worked - hoursPerDay * 60));

export type MonthFacts = {
  month: Month;
  joinedOn: Day;
  leftOn: Day | null;
  basis: PayBasis;
  hoursPerDay: number;
  pattern: WorkPattern;
  /** The shop's public holidays, before any is moved off a rest day. */
  holidays: readonly Day[];
  shifts: readonly Shift[];
  leave: readonly LeaveDay[];
  /** Overtime minutes a manager has decided on, by day: a declined day is 0. */
  overtime: ReadonlyMap<Day, number>;
};

export type MonthSummary = {
  time: MonthTime;
  /** Overtime worked that nobody has decided on: not paid until someone does. */
  undecidedMinutes: number;
  /** Shifts with no clock-out: they count for nothing until they are closed. */
  openShifts: number;
};

export function summariseMonth(facts: MonthFacts): MonthSummary {
  const {month, pattern, hoursPerDay} = facts;
  const time: MonthTime = {...NO_TIME};
  let undecidedMinutes = 0;
  const holidays = holidaysFor(pattern, facts.holidays);
  const normal = hoursPerDay * 60;

  const worked = new Map<Day, number>();
  const inMonth = facts.shifts.filter((shift) => shift.day.startsWith(month));
  for (const shift of inMonth) worked.set(shift.day, (worked.get(shift.day) ?? 0) + workedMinutes(shift));

  for (const [day, minutes] of worked) {
    if (minutes === 0) continue;
    const kind = dayKind(day, pattern, holidays);
    const extra = extraMinutes(kind, minutes, hoursPerDay);
    const decided = facts.overtime.get(day);
    const payable = Math.min(extra, decided ?? 0);
    if (decided === undefined) undecidedMinutes += extra;
    if (kind === 'work' || kind === 'off') {
      time.normalMinutes += minutes - extra;
      time.overtimeMinutes += payable;
    } else if (kind === 'rest') {
      if (minutes * 2 <= normal) time.restHalfDays += 1;
      else time.restFullDays += 1;
      time.restOvertimeMinutes += payable;
    } else {
      time.holidaysWorked += 1;
      time.holidayOvertimeMinutes += payable;
    }
  }

  for (const day of facts.leave.filter((entry) => entry.day.startsWith(month))) {
    if (day.isPaid) time.paidLeaveHalves += day.halves;
    else time.unpaidLeaveHalves += day.halves;
  }

  if (facts.basis === 'hourly') {
    const from = facts.joinedOn > firstOf(month) ? facts.joinedOn : firstOf(month);
    const to = facts.leftOn && facts.leftOn < lastOf(month) ? facts.leftOn : lastOf(month);
    // A holiday on a day they would not have worked costs an hourly person nothing.
    time.paidHolidays = eachDay(from, to).filter((day) => holidays.has(day) && dayKind(day, pattern, new Set()) === 'work').length;
  }

  return {time, undecidedMinutes, openShifts: inMonth.filter((shift) => !shift.clockOut).length};
}
