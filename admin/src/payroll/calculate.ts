// One person's payslip for one month, from facts to figures. Pure: the same facts always give the same
// payslip, and nothing here reads a clock or a database. Section numbers are the Employment Act 1955's.
import {daysBetween, daysIn, firstOf, formatMinutes, lastOf, monthNumber, yearOf, yearsOn, type Day, type Month} from '../lib/dates';
import {share, sum, type Sen} from '../lib/money';
import {itemRule, type AddedKind, type ItemKind} from './items';
import {epf, type Status} from './statutory/epf';
import {pcb, type TaxProfile, type YearToDate} from './statutory/pcb';
import {hasEisAt, perkeso, socsoCategoryAt, type SocsoCategory} from './statutory/perkeso';

export type PayBasis = 'monthly' | 'hourly';
export type Payee = {
  status: Status;
  dateOfBirth: Day;
  joinedOn: Day;
  leftOn: Day | null;
  basis: PayBasis;
  /** A month's pay, or an hour's. */
  rate: Sen;
  /** The normal hours of a day's work. */
  hoursPerDay: number;
  tax: TaxProfile;
  hasEpf: boolean;
  hasEis: boolean;
  /** `auto` follows age. */
  socso: 'auto' | SocsoCategory | 'none';
};

/** The month's time, already sorted by the kind of day it fell on (attendance/time.ts). */
export type MonthTime = {
  /** Within normal hours on ordinary days; pays hourly staff. */
  normalMinutes: number;
  overtimeMinutes: number;
  /** Rest days worked for up to half the normal hours, and for longer. */
  restHalfDays: number;
  restFullDays: number;
  restOvertimeMinutes: number;
  holidaysWorked: number;
  holidayOvertimeMinutes: number;
  /** Public holidays an hourly person is paid for, worked or not. */
  paidHolidays: number;
  /** In half days. */
  paidLeaveHalves: number;
  unpaidLeaveHalves: number;
};
export const NO_TIME: MonthTime = {
  normalMinutes: 0, overtimeMinutes: 0, restHalfDays: 0, restFullDays: 0, restOvertimeMinutes: 0,
  holidaysWorked: 0, holidayOvertimeMinutes: 0, paidHolidays: 0, paidLeaveHalves: 0, unpaidLeaveHalves: 0,
};

export type AddedItem = {kind: AddedKind; label: string; amount: Sen; isMonthly: boolean};
export type PayslipLine = {kind: ItemKind; label: string; detail: string | null; amount: Sen};

export type Payslip = {
  lines: PayslipLine[];
  /** Wages before anything is taken off; claims are not wages. */
  gross: Sen;
  claims: Sen;
  epfWages: Sen;
  socsoWages: Sen;
  taxable: Sen;
  epfEmployee: Sen;
  epfEmployer: Sen;
  socsoEmployee: Sen;
  /** The employee's Lindung 24 Jam (SKBBK) share. */
  lindung24: Sen;
  socsoEmployer: Sen;
  eisEmployee: Sen;
  eisEmployer: Sen;
  pcb: Sen;
  zakat: Sen;
  cp38: Sen;
  /** Every deduction that is not EPF, SOCSO, EIS or PCB. */
  otherDeductions: Sen;
  net: Sen;
  /** What the month costs the company. */
  cost: Sen;
};

/** Section 60I(1A): a month's ordinary rate of pay is spread over 26 days. */
const DAYS_IN_ORDINARY_MONTH = 26;

const halves = (count: number): string => `${count / 2} ${count === 2 ? 'day' : 'days'}`;
const times = (count: number): string => `${count} ${count === 1 ? 'day' : 'days'}`;

export function calculatePayslip(month: Month, person: Payee, time: MonthTime, items: readonly AddedItem[], soFar: YearToDate, reliefs: Sen): Payslip {
  const lines: PayslipLine[] = [];
  const add = (kind: ItemKind, amount: Sen, detail: string | null = null, label: string = itemRule(kind).label) => {
    if (amount !== 0) lines.push({kind, label, detail, amount});
  };

  // The ordinary rate of a day, kept as a fraction so that no sen is lost before the last step.
  const isMonthly = person.basis === 'monthly';
  const monthlyBase = person.rate + sum(items.filter((item) => item.isMonthly && 'ordinary' in itemRule(item.kind)).map((item) => item.amount));
  const dayRate = isMonthly ? {amount: monthlyBase, over: DAYS_IN_ORDINARY_MONTH} : {amount: person.rate * person.hoursPerDay, over: 1};
  const daysPay = (days: number): Sen => share(dayRate.amount, days, dayRate.over);
  const minutesPay = (minutes: number, rate: number): Sen => share(dayRate.amount, minutes * rate, dayRate.over * person.hoursPerDay * 60);

  if (isMonthly) {
    // Section 18A: a month not worked in full pays by the calendar days that were.
    const from = person.joinedOn > firstOf(month) ? person.joinedOn : firstOf(month);
    const to = person.leftOn && person.leftOn < lastOf(month) ? person.leftOn : lastOf(month);
    const employed = Math.max(0, daysBetween(from, to) + 1);
    const inMonth = daysIn(month);
    add('basic', share(person.rate, employed, inMonth), employed < inMonth ? `${employed} of ${inMonth} days` : null);
    const unpaid = Math.min(time.unpaidLeaveHalves, employed * 2);
    add('unpaid_leave', -share(person.rate, unpaid, inMonth * 2), halves(unpaid));
  } else {
    add('hours', share(person.rate, time.normalMinutes, 60), formatMinutes(time.normalMinutes));
    add('paid_leave', daysPay(time.paidLeaveHalves / 2), halves(time.paidLeaveHalves));
    add('holiday_pay', daysPay(time.paidHolidays), times(time.paidHolidays));
  }

  // Section 60A(3): one and a half times the hourly rate.
  add('overtime', minutesPay(time.overtimeMinutes, 1.5), `${formatMinutes(time.overtimeMinutes)} at 1.5×`);
  // Section 60(3): half a day's or a day's pay on top of a monthly wage; a day's or two for hourly staff; double beyond normal hours.
  add('rest_day', daysPay(isMonthly ? time.restHalfDays / 2 + time.restFullDays : time.restHalfDays + time.restFullDays * 2), times(time.restHalfDays + time.restFullDays));
  add('rest_day', minutesPay(time.restOvertimeMinutes, 2), `${formatMinutes(time.restOvertimeMinutes)} at 2×`, 'Rest day overtime');
  // Section 60D(3): two days' pay on top of the holiday's own, however short the day; triple beyond normal hours.
  add('holiday_work', daysPay(time.holidaysWorked * 2), times(time.holidaysWorked));
  add('holiday_work', minutesPay(time.holidayOvertimeMinutes, 3), `${formatMinutes(time.holidayOvertimeMinutes)} at 3×`, 'Public holiday overtime');

  for (const item of items) add(item.kind, item.amount, null, item.label);

  let gross = 0, claims = 0, epfWages = 0, normalEpfWages = 0, socsoWages = 0, normal = 0, additional = 0, bonus = 0, zakat = 0, cp38 = 0, otherDeductions = 0;
  for (const {kind, amount} of lines) {
    const rule = itemRule(kind);
    if (rule.group === 'earning') {
      gross += amount;
      if (rule.epf) epfWages += amount;
      if (rule.epf && rule.tax !== 'additional') normalEpfWages += amount;
      if (rule.socso) socsoWages += amount;
      if (rule.tax === 'normal') normal += amount;
      if (rule.tax === 'additional') additional += amount;
      if (kind === 'bonus') bonus += amount;
    } else if (rule.group === 'claim') claims += amount;
    else {
      otherDeductions += amount;
      if (kind === 'zakat') zakat += amount;
      if (kind === 'cp38') cp38 += amount;
    }
  }

  // Age counts from the first of the month, so a sixtieth birthday changes the next month's shares.
  const age = yearsOn(person.dateOfBirth, firstOf(month));
  const none = {employer: 0, employee: 0};
  const epfShares = person.hasEpf ? epf(epfWages, {status: person.status, age, bonus}) : none;
  const normalEpf = person.hasEpf ? Math.min(epfShares.employee, epf(normalEpfWages, {status: person.status, age}).employee) : 0;
  const act4 = perkeso(socsoWages, {
    category: person.socso === 'auto' ? socsoCategoryAt(age) : person.socso === 'none' ? null : person.socso,
    hasEis: person.hasEis && hasEisAt(age, person.status),
  });
  const tax = pcb(
    person.tax,
    soFar,
    {month: monthNumber(month), normal: Math.max(0, normal), normalEpf, additional, additionalEpf: epfShares.employee - normalEpf, reliefs, zakat},
    yearOf(month),
  );

  const net = gross + claims - epfShares.employee - act4.invalidity - act4.lindung24 - act4.eisEmployee - tax - otherDeductions;
  return {
    lines, gross, claims, epfWages, socsoWages, taxable: Math.max(0, normal) + additional,
    epfEmployee: epfShares.employee, epfEmployer: epfShares.employer,
    socsoEmployee: act4.invalidity, lindung24: act4.lindung24, socsoEmployer: act4.employer,
    eisEmployee: act4.eisEmployee, eisEmployer: act4.eisEmployer,
    pcb: tax, zakat, cp38, otherDeductions, net,
    cost: gross + claims + epfShares.employer + act4.employer + act4.eisEmployer,
  };
}
