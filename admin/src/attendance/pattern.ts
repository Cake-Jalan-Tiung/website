// Which days a person works, and which public holidays are theirs.
import {addDays, weekday, type Day} from '../lib/dates';

export type WorkPattern = {
  /** Weekdays normally worked, 0 for Sunday. */
  workDays: readonly number[];
  /** The week's rest day (Employment Act, section 59). A weekday that is neither is a day off. */
  restDay: number;
};
export type DayKind = 'work' | 'off' | 'rest' | 'holiday';

/**
 * The days a person has as paid public holidays. One that falls on their rest day, or on another
 * holiday already moved there, is taken on the next day they would have worked (section 60D(1)).
 * The shop is shut on Thursdays, so this moves every Thursday holiday for most of its staff.
 */
export function holidaysFor(pattern: WorkPattern, holidays: readonly Day[]): Set<Day> {
  const sorted = [...new Set(holidays)].sort();
  const taken = new Set(sorted.filter((day) => weekday(day) !== pattern.restDay));
  for (const day of sorted.filter((candidate) => weekday(candidate) === pattern.restDay)) {
    let next = addDays(day, 1);
    // A pattern with no working day at all would never find one; a fortnight is past any real cluster.
    for (let tries = 0; tries < 14 && (taken.has(next) || !pattern.workDays.includes(weekday(next))); tries++) next = addDays(next, 1);
    taken.add(next);
  }
  return taken;
}

export function dayKind(day: Day, pattern: WorkPattern, holidays: ReadonlySet<Day>): DayKind {
  if (holidays.has(day)) return 'holiday';
  if (weekday(day) === pattern.restDay) return 'rest';
  return pattern.workDays.includes(weekday(day)) ? 'work' : 'off';
}
