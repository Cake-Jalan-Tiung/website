// Dates in this app are the shop's own calendar days, written YYYY-MM-DD, and months YYYY-MM.
// Malaysia keeps UTC+8 all year, so a day never needs a time zone library.

export type Day = string;
export type Month = string;

export const TIME_ZONE = 'Asia/Kuala_Lumpur';
const OFFSET_MS = 8 * 3_600_000;
const DAY_MS = 86_400_000;

const utc = (day: Day) => Date.parse(`${day}T00:00:00Z`);
const toDay = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);

export const isDay = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(utc(value)) && toDay(utc(value)) === value;
export const isMonth = (value: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** The shop's calendar day at this instant. */
export const dayAt = (at: Date): Day => toDay(at.getTime() + OFFSET_MS);
/** The instant a wall-clock time at the shop happens: ("2027-01-04", "08:30"). */
export const instantAt = (day: Day, time: string): Date => new Date(`${day}T${time}:00+08:00`);
/** The wall-clock time at the shop, as "08:30". */
export const timeAt = (at: Date): string => new Date(at.getTime() + OFFSET_MS).toISOString().slice(11, 16);

export const addDays = (day: Day, days: number): Day => toDay(utc(day) + days * DAY_MS);
/** Whole days from one day to another; the same day is 0. */
export const daysBetween = (from: Day, to: Day): number => Math.round((utc(to) - utc(from)) / DAY_MS);
/** 0 is Sunday, as `Date` has it. */
export const weekday = (day: Day): number => new Date(utc(day)).getUTCDay();

export function eachDay(from: Day, to: Day): Day[] {
  const days: Day[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

export const monthOf = (day: Day): Month => day.slice(0, 7);
export const yearOf = (day: Day | Month): number => Number(day.slice(0, 4));
/** 1 is January. */
export const monthNumber = (month: Month): number => Number(month.slice(5, 7));
export const firstOf = (month: Month): Day => `${month}-01`;
export const lastOf = (month: Month): Day => addDays(firstOf(addMonths(month, 1)), -1);
export const daysIn = (month: Month): number => Number(lastOf(month).slice(8));

export function addMonths(month: Month, months: number): Month {
  const index = yearOf(month) * 12 + monthNumber(month) - 1 + months;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Whole years lived or served on `on`: a birthday counts from the day itself. */
export function yearsOn(since: Day, on: Day): number {
  const years = yearOf(on) - yearOf(since);
  return on.slice(5) < since.slice(5) ? years - 1 : years;
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('en-MY', {timeZone: 'UTC', ...options});
  return (day: Day) => formatter.format(utc(day));
};
/** "Mon, 4 Jan 2027" */
export const formatDay = format({weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'});
/** "4 Jan" */
export const formatShortDay = format({day: 'numeric', month: 'short'});
/** "Mon" */
export const formatWeekday = format({weekday: 'short'});
/** "Jan" */
export const formatMonthName = format({month: 'short'});
const longMonth = format({month: 'long', year: 'numeric'});
/** "January 2027" */
export const formatMonth = (month: Month): string => longMonth(firstOf(month));

/** "4 Jan 2027", or "4 – 6 Jan 2027". */
export function formatRange(from: Day, to: Day): string {
  if (from === to) return formatDay(from);
  const start = monthOf(from) === monthOf(to) ? String(Number(from.slice(8))) : `${formatShortDay(from)}${yearOf(from) === yearOf(to) ? '' : ` ${yearOf(from)}`}`;
  return `${start} – ${formatShortDay(to)} ${yearOf(to)}`;
}

/** How far off a day is: "Today", "In 3 days", "2 days ago". */
export function fromToday(day: Day, today: Day): string {
  const days = daysBetween(today, day);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

/** 495 → "8h 15m" */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours}h` : '', rest || !hours ? `${rest}m` : ''].filter(Boolean).join(' ');
}

/** The same day some months later, or the month's last day when it has no such day. */
export function addMonthsToDay(day: Day, months: number): Day {
  const month = addMonths(monthOf(day), months);
  return `${month}-${String(Math.min(Number(day.slice(8)), daysIn(month))).padStart(2, '0')}`;
}

/** The birthday an IC number starts with (YYMMDD), or null. Two-digit years past `today`'s are the last century's. */
export function birthdayFromIc(identityNo: string, today: Day): Day | null {
  const digits = identityNo.replace(/[\s-]/g, '');
  if (!/^\d{12}$/.test(digits)) return null;
  const century = Number(digits.slice(0, 2)) > yearOf(today) % 100 ? '19' : '20';
  const day = `${century}${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4, 6)}`;
  return isDay(day) ? day : null;
}
