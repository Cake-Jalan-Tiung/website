// How much leave a person has, and which days a request uses. Everything is counted in half days.
import {dayKind, holidaysFor, type WorkPattern} from '../attendance/pattern';
import {addDays, addMonthsToDay, eachDay, yearOf, yearsOn, type Day} from '../lib/dates';

export type LeavePart = 'full' | 'am' | 'pm';
export type LeaveRule = {
  /** Days a year for under two, two to five, and five or more years of service; null when there is no limit. */
  tiers: readonly [number, number, number] | null;
  /** Earned month by month, as annual leave is (section 60E(1)); otherwise the year's days are there from the start. */
  isEarnedMonthly: boolean;
  /** What is left at the end of a year may be taken through the next one, and then lapses (section 60E(2)). */
  carriesOver: boolean;
  /** Counts every day of the period, rest days and holidays with it, as maternity leave does. */
  countsCalendarDays: boolean;
  /** Months of service before it can be taken. */
  minServiceMonths: number;
};
export type Service = {joinedOn: Day; leftOn: Day | null};
export type UsedDay = {day: Day; halves: number};

const tierAt = (tiers: readonly [number, number, number], years: number): number => (years < 2 ? tiers[0] : years < 5 ? tiers[1] : tiers[2]);

/** The days a request takes from the balance: working days, or every day for leave counted by the calendar. */
export function leaveDays(rule: Pick<LeaveRule, 'countsCalendarDays'>, from: Day, to: Day, part: LeavePart, pattern: WorkPattern, holidays: readonly Day[]): UsedDay[] {
  const theirs = holidaysFor(pattern, holidays);
  const days = eachDay(from, to).filter((day) => rule.countsCalendarDays || dayKind(day, pattern, theirs) === 'work');
  return days.map((day) => ({day, halves: part === 'full' ? 2 : 1}));
}

/** The year's own days, before anything carried over, adjusted or taken. Null when there is no limit. */
export function entitledHalves({tiers, isEarnedMonthly}: LeaveRule, {joinedOn, leftOn}: Service, year: number): number | null {
  if (!tiers) return null;
  const yearEnd = `${year}-12-31`;
  const last = leftOn && leftOn < yearEnd ? leftOn : yearEnd;
  if (joinedOn > yearEnd || last < `${year}-01-01`) return 0;
  if (!isEarnedMonthly) return tierAt(tiers, yearsOn(joinedOn, last)) * 2;
  // Each completed month of service earns a twelfth of its tier, in the year it is completed.
  let twelfths = 0;
  const first = Math.max(0, (year - yearOf(joinedOn) - 1) * 12);
  for (let served = first; ; served++) {
    const completedOn = addDays(addMonthsToDay(joinedOn, served + 1), -1);
    if (completedOn > last) break;
    if (yearOf(completedOn) === year) twelfths += tierAt(tiers, Math.floor(served / 12));
  }
  // Half a day or more counts as one, less is dropped (section 60E(1), first proviso).
  return Math.floor(twelfths / 12 + 0.5) * 2;
}

export type Balance = {
  /** Null when there is no limit. */
  entitled: number | null;
  carried: number;
  adjusted: number;
  taken: number;
  pending: number;
  /** What can still be asked for; null when there is no limit. */
  left: number | null;
};

export type LeaveRecord = UsedDay & {isApproved: boolean};
export type Adjustment = {year: number; halves: number};

/**
 * A year's balance. Leave carried over is used before the year's own. `recordsFrom` is the first year
 * this app holds: nothing is assumed about earlier ones, whose leftovers are entered as an adjustment.
 */
export function balanceFor(rule: LeaveRule, service: Service, year: number, records: readonly LeaveRecord[], adjustments: readonly Adjustment[], recordsFrom: number): Balance {
  const used = (in_: number, isApproved: boolean) => records.filter((record) => yearOf(record.day) === in_ && record.isApproved === isApproved).reduce((total, record) => total + record.halves, 0);
  const adjustedIn = (in_: number) => adjustments.filter((entry) => entry.year === in_).reduce((total, entry) => total + entry.halves, 0);

  let carried = 0;
  if (rule.carriesOver) {
    for (let earlier = Math.max(recordsFrom, yearOf(service.joinedOn)); earlier < year; earlier++) {
      const own = (entitledHalves(rule, service, earlier) ?? 0) + adjustedIn(earlier);
      const fromOwn = Math.max(0, used(earlier, true) + used(earlier, false) - carried);
      carried = Math.max(0, own - fromOwn);
    }
  }
  const entitled = entitledHalves(rule, service, year);
  const adjusted = adjustedIn(year);
  const taken = used(year, true);
  const pending = used(year, false);
  return {entitled, carried, adjusted, taken, pending, left: entitled === null ? null : entitled + carried + adjusted - taken - pending};
}

export const hasServedFor = (rule: LeaveRule, service: Service, on: Day): boolean => addMonthsToDay(service.joinedOn, rule.minServiceMonths) <= on;

/** 3 → "1½ days" */
export function formatHalves(halves: number): string {
  const size = Math.abs(halves);
  const whole = Math.floor(size / 2);
  const text = size % 2 ? `${whole || ''}½` : String(whole);
  return `${halves < 0 ? '−' : ''}${text} ${size > 2 || size === 0 ? 'days' : 'day'}`;
}

/** Not everyone's to take, so balances leave these out until some has been asked for. */
const BIRTH_LEAVE = ['maternity', 'paternity'];
export const isBirthLeave = (typeId: string): boolean => BIRTH_LEAVE.includes(typeId);
