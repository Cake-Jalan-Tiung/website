import {describe, expect, it} from 'vitest';
import {sum} from '../lib/money';
import {NO_TIME, calculatePayslip, type AddedItem, type MonthTime, type Payee} from './calculate';
import {NOTHING_YET} from './statutory/pcb';

const baker: Payee = {
  status: 'citizen', dateOfBirth: '1995-05-10', joinedOn: '2024-01-01', leftOn: null,
  basis: 'monthly', rate: 2_600_00, hoursPerDay: 8,
  tax: {isResident: true, category: 1, children: 0, isDisabled: false, hasDisabledSpouse: false},
  hasEpf: true, hasEis: true, socso: 'auto',
};
const hourly: Payee = {...baker, basis: 'hourly', rate: 10_00};
const pay = (person: Payee, time: Partial<MonthTime> = {}, items: AddedItem[] = [], month = '2027-01') => calculatePayslip(month, person, {...NO_TIME, ...time}, items, NOTHING_YET, 0);
const line = (slip: ReturnType<typeof pay>, kind: string) => sum(slip.lines.filter((entry) => entry.kind === kind).map((entry) => entry.amount));

it('pays a plain month by the official tables', () => {
  expect(pay(baker)).toMatchObject({
    gross: 2_600_00, epfEmployee: 286_00, epfEmployer: 338_00,
    socsoEmployee: 12_75, lindung24: 19_15, socsoEmployer: 44_65, eisEmployee: 5_10, eisEmployer: 5_10,
    pcb: 0, net: 2_277_00, cost: 2_987_75,
  });
});

describe('a month not worked in full (section 18A)', () => {
  it('pays from the day someone joined', () => expect(line(pay({...baker, joinedOn: '2027-01-17'}), 'basic')).toBe(1_258_06)); // 15 of 31 days
  it('pays to the day someone left', () => expect(line(pay({...baker, leftOn: '2027-02-14'}, {}, [], '2027-02'), 'basic')).toBe(1_300_00)); // 14 of 28
  it('takes unpaid leave off by calendar days', () => {
    const slip = pay(baker, {unpaidLeaveHalves: 3});
    expect(line(slip, 'unpaid_leave')).toBe(-125_81); // 1.5 of 31 days
    expect(slip.epfWages).toBe(2_600_00 - 125_81);
  });
  it('pays nothing, and contributes nothing, for a month wholly unpaid', () =>
    expect(pay(baker, {unpaidLeaveHalves: 62})).toMatchObject({gross: 0, epfEmployee: 0, epfEmployer: 0, socsoEmployer: 0, net: 0}));
});

describe('time beyond the ordinary day', () => {
  // RM2,600 ÷ 26 = RM100 a day, RM12.50 an hour.
  it('pays overtime at one and a half', () => expect(line(pay(baker, {overtimeMinutes: 120}), 'overtime')).toBe(37_50));
  it('pays rest days by half and whole days, then double', () => {
    expect(line(pay(baker, {restHalfDays: 1}), 'rest_day')).toBe(50_00);
    expect(line(pay(baker, {restFullDays: 1, restOvertimeMinutes: 60}), 'rest_day')).toBe(125_00);
    expect(line(pay(hourly, {restHalfDays: 1}), 'rest_day')).toBe(80_00);
    expect(line(pay(hourly, {restFullDays: 1}), 'rest_day')).toBe(160_00);
  });
  it('pays a public holiday two days on top, then triple', () => expect(line(pay(baker, {holidaysWorked: 1, holidayOvertimeMinutes: 60}), 'holiday_work')).toBe(237_50));
  it('works overtime on fixed allowances too, not on one-off ones', () => {
    const allowance = {kind: 'allowance', label: 'Shift lead', amount: 260_00} as const;
    expect(line(pay(baker, {overtimeMinutes: 60}, [{...allowance, isMonthly: true}]), 'overtime')).toBe(20_63);
    expect(line(pay(baker, {overtimeMinutes: 60}, [{...allowance, isMonthly: false}]), 'overtime')).toBe(18_75);
  });
  it('counts overtime for SOCSO and not for EPF', () => {
    const slip = pay(baker, {overtimeMinutes: 480});
    expect([slip.epfWages, slip.socsoWages]).toEqual([2_600_00, 2_750_00]);
  });
});

it('pays hourly staff for hours, paid leave and public holidays', () => {
  const slip = pay(hourly, {normalMinutes: 100 * 60 + 30, paidLeaveHalves: 3, paidHolidays: 1});
  expect([line(slip, 'hours'), line(slip, 'paid_leave'), line(slip, 'holiday_pay')]).toEqual([1_005_00, 120_00, 80_00]);
});

describe('added items', () => {
  const item = (kind: AddedItem['kind'], amount: number): AddedItem => ({kind, label: kind, amount, isMonthly: false});
  it('gives a bonus EPF and no SOCSO', () => expect(pay(baker, {}, [item('bonus', 1_000_00)])).toMatchObject({epfWages: 3_600_00, socsoWages: 2_600_00, taxable: 3_600_00}));
  it('leaves travel out of every contribution, and tax', () => expect(pay(baker, {}, [item('travel_allowance', 200_00)])).toMatchObject({gross: 2_800_00, epfWages: 2_600_00, socsoWages: 2_600_00, taxable: 2_600_00}));
  it('pays claims back whole, outside gross', () => expect(pay(baker, {}, [item('claim', 45_50)])).toMatchObject({gross: 2_600_00, claims: 45_50, net: 2_277_00 + 45_50}));
  it('takes deductions from net only', () => expect(pay(baker, {}, [item('advance', 300_00)])).toMatchObject({gross: 2_600_00, otherDeductions: 300_00, net: 1_977_00}));
});

describe('who contributes what', () => {
  it('changes shares the month after a sixtieth birthday', () => {
    const elder = {...baker, dateOfBirth: '1967-01-15'};
    expect(pay(elder)).toMatchObject({epfEmployee: 286_00, eisEmployee: 5_10});
    expect(pay(elder, {}, [], '2027-02')).toMatchObject({epfEmployee: 0, epfEmployer: 104_00, socsoEmployee: 0, lindung24: 19_15, eisEmployee: 0});
  });
  it('takes 2% EPF and no EIS from foreign staff', () => expect(pay({...baker, status: 'foreign'})).toMatchObject({epfEmployee: 52_00, epfEmployer: 52_00, eisEmployee: 0, socsoEmployer: 44_65}));
});

it('always adds up', () => {
  for (let rate = 1_700_00; rate < 15_000_00; rate += 333_33) {
    const slip = pay({...baker, rate}, {overtimeMinutes: 95, unpaidLeaveHalves: 1}, [{kind: 'bonus', label: 'Bonus', amount: 512_34, isMonthly: false}, {kind: 'claim', label: 'Taxi', amount: 18_20, isMonthly: false}, {kind: 'loan', label: 'Loan', amount: 50_00, isMonthly: false}]);
    expect(slip.net + slip.epfEmployee + slip.socsoEmployee + slip.lindung24 + slip.eisEmployee + slip.pcb + slip.otherDeductions).toBe(slip.gross + slip.claims);
    expect(Object.values(slip).filter((value) => typeof value === 'number').every(Number.isInteger)).toBe(true);
  }
});
