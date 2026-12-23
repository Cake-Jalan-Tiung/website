import {describe, expect, it} from 'vitest';
import {instantAt} from '../lib/dates';
import {holidaysFor, type WorkPattern} from './pattern';
import {summariseMonth, workedMinutes, type MonthFacts, type Shift} from './time';

/** The shop shuts on Thursdays. */
const pattern: WorkPattern = {workDays: [0, 1, 2, 3, 5, 6], restDay: 4};
const shift = (day: string, from: string, to: string | null): Shift => ({day, clockIn: instantAt(day, from), clockOut: to === null ? null : instantAt(day, to), breakMinutes: 60});
const facts = (more: Partial<MonthFacts>): MonthFacts => ({month: '2027-05', joinedOn: '2025-01-01', leftOn: null, basis: 'monthly', hoursPerDay: 8, pattern, holidays: [], shifts: [], leave: [], overtime: new Map(), ...more});

describe('public holidays', () => {
  it('moves one on the rest day to the next working day', () => expect(holidaysFor(pattern, ['2027-05-20'])).toEqual(new Set(['2027-05-21'])));
  it('moves past a holiday that is already there', () => expect([...holidaysFor(pattern, ['2027-05-20', '2027-05-21'])].sort()).toEqual(['2027-05-21', '2027-05-22']));
  it('moves past a day off', () => expect(holidaysFor({workDays: [1, 2, 3, 4, 5], restDay: 0}, ['2027-02-07'])).toEqual(new Set(['2027-02-08'])));
  it('leaves the others alone', () => expect(holidaysFor(pattern, ['2027-05-17'])).toEqual(new Set(['2027-05-17'])));
});

it('takes the break off a shift past five hours only', () => {
  expect(workedMinutes(shift('2027-05-03', '08:00', '17:00'))).toBe(480);
  expect(workedMinutes(shift('2027-05-03', '08:00', '13:00'))).toBe(300);
  expect(workedMinutes(shift('2027-05-03', '08:00', '13:20'))).toBe(300);
  expect(workedMinutes(shift('2027-05-03', '08:00', null))).toBe(0);
});

describe('a month', () => {
  it('pays overtime only once it is decided', () => {
    const shifts = [shift('2027-05-03', '08:00', '19:00')];
    expect(summariseMonth(facts({shifts}))).toMatchObject({time: {normalMinutes: 480, overtimeMinutes: 0}, undecidedMinutes: 120});
    expect(summariseMonth(facts({shifts, overtime: new Map([['2027-05-03', 90]])}))).toMatchObject({time: {overtimeMinutes: 90}, undecidedMinutes: 0});
    expect(summariseMonth(facts({shifts, overtime: new Map([['2027-05-03', 0]])}))).toMatchObject({time: {overtimeMinutes: 0}, undecidedMinutes: 0});
    expect(summariseMonth(facts({shifts, overtime: new Map([['2027-05-03', 500]])})).time.overtimeMinutes).toBe(120);
  });
  it('adds split shifts into one day', () =>
    expect(summariseMonth(facts({shifts: [shift('2027-05-03', '07:00', '11:00'), shift('2027-05-03', '14:00', '19:00')]}))).toMatchObject({time: {normalMinutes: 480}, undecidedMinutes: 60}));
  it('sorts rest days and holidays', () => {
    const {time} = summariseMonth(facts({holidays: ['2027-05-17'], shifts: [shift('2027-05-06', '08:00', '12:00'), shift('2027-05-13', '08:00', '14:00'), shift('2027-05-17', '08:00', '10:00')]}));
    expect(time).toMatchObject({normalMinutes: 0, restHalfDays: 1, restFullDays: 1, holidaysWorked: 1});
  });
  it('pays hourly staff for a holiday on a day they work, moved or not', () => {
    const holidays = ['2027-05-17', '2027-05-20'];
    expect(summariseMonth(facts({basis: 'hourly', holidays})).time.paidHolidays).toBe(2);
    expect(summariseMonth(facts({basis: 'hourly', holidays, pattern: {workDays: [6, 0], restDay: 4}})).time.paidHolidays).toBe(1);
    expect(summariseMonth(facts({basis: 'hourly', holidays, joinedOn: '2027-05-18'})).time.paidHolidays).toBe(1);
  });
  it('counts leave and open shifts of this month only', () =>
    expect(summariseMonth(facts({
      leave: [{day: '2027-04-30', halves: 2, isPaid: false}, {day: '2027-05-01', halves: 1, isPaid: false}, {day: '2027-05-02', halves: 2, isPaid: true}],
      shifts: [shift('2027-05-04', '08:00', null), shift('2027-06-01', '08:00', null)],
    }))).toMatchObject({time: {unpaidLeaveHalves: 1, paidLeaveHalves: 2}, openShifts: 1}));
});
