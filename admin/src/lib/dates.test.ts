import {expect, it} from 'vitest';
import {birthdayFromIc, fromToday} from './dates';

it('reads a birthday from an IC number, in the right century', () => {
  expect(birthdayFromIc('980412-10-5678', '2026-12-23')).toBe('1998-04-12');
  expect(birthdayFromIc('070301105678', '2026-12-23')).toBe('2007-03-01');
  expect(birthdayFromIc('981312105678', '2026-12-23')).toBeNull();
  expect(birthdayFromIc('98041210', '2026-12-23')).toBeNull();
});

it('says how far off a day is, across a year’s end', () => {
  const say = (day: string) => fromToday(day, '2026-12-31');
  expect(['2026-12-31', '2027-01-01', '2027-01-02', '2026-12-30', '2026-12-29'].map(say)).toEqual(['Today', 'Tomorrow', 'In 2 days', 'Yesterday', '2 days ago']);
});
