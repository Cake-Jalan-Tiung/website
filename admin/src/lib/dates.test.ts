import {expect, it} from 'vitest';
import {birthdayFromIc} from './dates';

it('reads a birthday from an IC number, in the right century', () => {
  expect(birthdayFromIc('980412-10-5678', '2026-12-23')).toBe('1998-04-12');
  expect(birthdayFromIc('070301105678', '2026-12-23')).toBe('2007-03-01');
  expect(birthdayFromIc('981312105678', '2026-12-23')).toBeNull();
  expect(birthdayFromIc('98041210', '2026-12-23')).toBeNull();
});
