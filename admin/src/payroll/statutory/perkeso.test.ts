import {expect, it} from 'vitest';
import {PERKESO_ROWS, hasEisAt, perkeso, socsoCategoryAt} from './perkeso';

it('has PERKESO’s 65 bands, rising with wages', () => {
  expect(PERKESO_ROWS).toHaveLength(65);
  for (let i = 1; i < PERKESO_ROWS.length - 1; i++) {
    PERKESO_ROWS[i]!.forEach((value, column) => expect(value, `row ${i + 1}, column ${column}`).toBeGreaterThan(PERKESO_ROWS[i - 1]![column]!));
  }
});

it('stays within ten sen of the statutory percentages from RM200', () => {
  for (const [upTo, firstEmployer, invalidity, lindung24, secondEmployer, eis] of PERKESO_ROWS.slice(6, -1)) {
    const middle = upTo! - 50_00;
    for (const [amount, rate] of [[firstEmployer, 1.75], [invalidity, 0.5], [lindung24, 0.75], [secondEmployer, 1.25], [eis, 0.2]] as const) {
      expect(Math.abs(amount - (middle * rate) / 100), `up to ${upTo} at ${rate}%`).toBeLessThanOrEqual(10);
    }
  }
});

it('reads the official figures at the edges of a band', () => {
  const first = {category: 'first', hasEis: true} as const;
  expect(perkeso(1_700_00, first)).toEqual({employer: 28_85, invalidity: 8_25, lindung24: 12_35, eisEmployer: 3_30, eisEmployee: 3_30});
  expect(perkeso(1_700_01, first).employer).toBe(30_65);
  expect(perkeso(9_000_00, first)).toEqual({employer: 104_15, invalidity: 29_75, lindung24: 44_65, eisEmployer: 11_90, eisEmployee: 11_90});
  expect(perkeso(6_000_00, {category: 'second', hasEis: false})).toEqual({employer: 74_40, invalidity: 0, lindung24: 44_65, eisEmployer: 0, eisEmployee: 0});
});

it('knows who is covered', () => {
  expect([socsoCategoryAt(59), socsoCategoryAt(60)]).toEqual(['first', 'second']);
  expect([hasEisAt(17, 'citizen'), hasEisAt(18, 'resident'), hasEisAt(60, 'citizen'), hasEisAt(30, 'foreign')]).toEqual([false, true, false, false]);
});
