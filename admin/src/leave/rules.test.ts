import {describe, expect, it} from 'vitest';
import type {WorkPattern} from '../attendance/pattern';
import {balanceFor, entitledHalves, formatHalves, hasServedFor, leaveDays, type LeaveRule} from './rules';

const annual: LeaveRule = {tiers: [8, 12, 16], isEarnedMonthly: true, carriesOver: true, countsCalendarDays: false, minServiceMonths: 0};
const sick: LeaveRule = {...annual, tiers: [14, 18, 22], isEarnedMonthly: false, carriesOver: false};
const maternity: LeaveRule = {...sick, tiers: [98, 98, 98], countsCalendarDays: true};
const since = (joinedOn: string, leftOn: string | null = null) => ({joinedOn, leftOn});
const pattern: WorkPattern = {workDays: [0, 1, 2, 3, 5, 6], restDay: 4};

describe('annual leave earned (section 60E)', () => {
  const days = (joinedOn: string, year: number, leftOn?: string) => entitledHalves(annual, since(joinedOn, leftOn), year)! / 2;
  it('gives 8, 12 and 16 days by service', () => expect([days('2026-01-01', 2027), days('2025-01-01', 2027), days('2022-01-01', 2027)]).toEqual([8, 12, 16]));
  it('earns by completed months in the first year', () => {
    expect(days('2027-07-01', 2027)).toBe(4);
    expect(days('2027-01-17', 2027)).toBe(7); // 11 months: 7.33
    expect(days('2027-12-05', 2027)).toBe(0);
  });
  it('moves up a tier from the month two years are served', () => expect(days('2025-07-01', 2027)).toBe(10)); // 6 months at 8, 6 at 12
  it('stops earning when someone leaves', () => expect(days('2022-01-01', 2027, '2027-03-31')).toBe(4));
  it('is nothing before joining or after leaving', () => expect([days('2027-02-01', 2026), days('2022-01-01', 2028, '2027-03-31')]).toEqual([0, 0]));
  it('copes with joining on the 31st', () => expect(days('2026-01-31', 2027)).toBe(8));
});

it('gives sick leave whole from the start of the year', () => expect(entitledHalves(sick, since('2027-11-01'), 2027)).toBe(28));

describe('days a request uses', () => {
  it('skips the rest day and holidays', () => expect(leaveDays(annual, '2027-05-16', '2027-05-22', 'full', pattern, ['2027-05-17', '2027-05-20']).map(({day}) => day)).toEqual(['2027-05-16', '2027-05-18', '2027-05-19', '2027-05-22']));
  it('counts every day of maternity leave', () => expect(leaveDays(maternity, '2027-05-01', '2027-08-06', 'full', pattern, [])).toHaveLength(98));
  it('takes half a day for a half', () => expect(leaveDays(annual, '2027-05-18', '2027-05-18', 'am', pattern, [])).toEqual([{day: '2027-05-18', halves: 1}]));
});

describe('balances', () => {
  const service = since('2022-01-01');
  const taken = (year: number, days: number, isApproved = true) => Array.from({length: days}, (_, i) => ({day: `${year}-03-${String(i + 1).padStart(2, '0')}`, halves: 2, isApproved}));
  it('holds pending days back', () => expect(balanceFor(annual, service, 2027, [...taken(2027, 3), ...taken(2027, 2, false)], [], 2027)).toEqual({entitled: 32, carried: 0, adjusted: 0, taken: 6, pending: 4, left: 22}));
  it('carries what is left for one year, used first', () => {
    const records = [...taken(2027, 10), ...taken(2028, 4)];
    expect(balanceFor(annual, service, 2028, records, [], 2027)).toMatchObject({carried: 12, left: 32 + 12 - 8});
    // 2028 used 4 of the 6 carried; the other 2 lapse and 2028's own 16 carry on.
    expect(balanceFor(annual, service, 2029, records, [], 2027)).toMatchObject({carried: 32});
  });
  it('assumes nothing about years before its records', () => expect(balanceFor(annual, service, 2027, [], [{year: 2027, halves: 5}], 2027)).toMatchObject({carried: 0, adjusted: 5, left: 37}));
  it('has no limit on unpaid leave', () => expect(balanceFor({...annual, tiers: null, isEarnedMonthly: false}, service, 2027, taken(2027, 3), [], 2027)).toMatchObject({entitled: null, left: null, taken: 6}));
});

it('asks for service first where the law does', () => {
  const paternity = {...maternity, minServiceMonths: 12};
  expect([hasServedFor(paternity, since('2026-05-10'), '2027-05-09'), hasServedFor(paternity, since('2026-05-10'), '2027-05-10')]).toEqual([false, true]);
});

it('writes half days', () => expect([0, 1, 2, 3, 28, -3].map(formatHalves)).toEqual(['0 days', '½ day', '1 day', '1½ days', '14 days', '−1½ days']));
