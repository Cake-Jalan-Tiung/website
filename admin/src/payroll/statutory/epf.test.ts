import {describe, expect, it} from 'vitest';
import official from './official/epf-2025-10.json';
import {epf, type Status} from './epf';

const parts: [string, number[][], {status: Status; age: number}][] = [
  ['Part A, under sixty', official.A, {status: 'citizen', age: 30}],
  ['Part C, permanent residents from sixty', official.C, {status: 'resident', age: 60}],
  ['Part E, citizens from sixty', official.E, {status: 'citizen', age: 60}],
];

describe.each(parts)('%s', (_name, rows, who) => {
  it('matches every row of the Third Schedule', () => {
    expect(rows).toHaveLength(401);
    let from = 1;
    for (const [upTo = 0, employer, employee] of rows) {
      expect(epf(upTo, who), `wages of ${upTo} sen`).toEqual({employer, employee});
      expect(epf(from, who), `wages of ${from} sen`).toEqual({employer, employee});
      from = upTo + 1;
    }
  });
});

it('uses the exact percentage above RM20,000, rounded up to the ringgit', () =>
  expect(epf(20_000_01, {status: 'citizen', age: 40})).toEqual({employer: 2_401_00, employee: 2_201_00}));

it('takes 2% each for a foreign employee', () => expect(epf(1_710_00, {status: 'foreign', age: 30})).toEqual({employer: 35_00, employee: 35_00}));

it('keeps the employer at 13% when only a bonus passes RM5,000', () => {
  expect(epf(6_000_00, {status: 'citizen', age: 30, bonus: 3_000_00}).employer).toBe(780_00);
  expect(epf(6_000_00, {status: 'citizen', age: 30}).employer).toBe(720_00);
});
