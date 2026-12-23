import {describe, expect, it} from 'vitest';
import {NOTHING_YET, pcb, taxYear, type MonthPay, type TaxProfile, type YearToDate} from './pcb';

const profile: TaxProfile = {isResident: true, category: 3, children: 3, isDisabled: false, hasDisabledSpouse: false};
const month = (number: number, more: Partial<MonthPay> = {}): MonthPay => ({month: number, normal: 5_500_00, normalEpf: 605_00, additional: 0, additionalEpf: 0, reliefs: 0, zakat: 0, ...more});
const after = (months: number, pcbPaid: number, reliefs = 0): YearToDate => ({pay: 5_500_00 * months, epf: 605_00 * months, pcb: pcbPaid, zakat: 0, reliefs});

describe("LHDN's worked example (specification 2026, Exhibit 5)", () => {
  it('January: RM110.00', () => expect(pcb(profile, NOTHING_YET, month(1), 2026)).toBe(110_00));
  it('February: RM110.00', () => expect(pcb(profile, after(1, 110_00), month(2), 2026)).toBe(110_00));
  it('March, RM300 of reliefs claimed: RM108.20', () => expect(pcb(profile, after(2, 220_00), month(3, {reliefs: 300_00}), 2026)).toBe(108_20));
  it('April, RM300 of reliefs and a bonus of RM8,250: RM833.70', () =>
    expect(pcb(profile, after(3, 328_20, 300_00), month(4, {reliefs: 300_00, additional: 8_250_00, additionalEpf: 908_00}), 2026)).toBe(833_70));
});

describe('terms and conditions', () => {
  const single: TaxProfile = {...profile, category: 1, children: 0};
  it('takes 30% from a non-resident', () => expect(pcb({...single, isResident: false}, NOTHING_YET, month(1, {normal: 3_000_00}), 2026)).toBe(900_00));
  it('takes nothing from the minimum wage', () => expect(pcb(single, NOTHING_YET, month(1, {normal: 1_700_00, normalEpf: 187_00}), 2026)).toBe(0));
  it('takes nothing when a month comes to less than RM10', () => {
    // P = 12 × (3,500 − 333.33…) − 9,000 ≈ 29,000: tax 270 − 250 = 20 a year.
    expect(pcb(single, NOTHING_YET, month(1, {normal: 3_500_00, normalEpf: 385_00}), 2026)).toBe(0);
  });
  it('takes zakat off the month, and never below nothing', () => {
    expect(pcb(profile, NOTHING_YET, month(1, {zakat: 100_00}), 2026)).toBe(10_00);
    expect(pcb(profile, NOTHING_YET, month(1, {zakat: 200_00}), 2026)).toBe(0);
  });
  it('spreads zakat paid earlier over the rest of the year', () => {
    const {pay, epf} = after(1, 0);
    expect(pcb(profile, {pay, epf, pcb: 0, zakat: 1_320_00, reliefs: 0}, month(2), 2026)).toBe(0);
  });
  it('asks the whole of the last month’s tax in December', () => {
    const paid = pcb(profile, after(11, 1_210_00), month(12), 2026);
    expect(paid).toBe(110_00);
  });
  it('rounds up to five sen', () => {
    for (let normal = 4_000_00; normal < 12_000_00; normal += 123_45) expect(pcb(single, NOTHING_YET, month(1, {normal, normalEpf: 440_00}), 2026) % 5).toBe(0);
  });
  it('gives children relief only in categories 2 and 3', () =>
    expect(pcb({...single, children: 3}, NOTHING_YET, month(1), 2026)).toBe(pcb(single, NOTHING_YET, month(1), 2026)));
});

it('marks a year LHDN’s specification is not in for', () => {
  expect(taxYear(2026).isProvisional).toBe(false);
  expect(taxYear(2027)).toMatchObject({year: 2026, isProvisional: true});
});
