import {beforeEach, expect, it} from 'vitest';
import {PDFDocument} from 'pdf-lib';
import {clockIn, countUndecided, decideOvertime, saveShift} from '../src/attendance/attendance.server';
import {readHome} from '../src/home/home.server';
import {instantAt} from '../src/lib/dates';
import {addPayrollItem, discardPayroll, finalisePayroll, listPayrolls, readMyPay, readPayroll, readPayslip, readPayslipById, reopenPayroll, setPayOn, startPayroll} from '../src/payroll/payroll.server';
import {payslipPdf} from '../src/payroll/payslip-pdf';
import {addMonthlyItem, addTaxRelief, changePay, endMonthlyItem, readPerson, setLeaving, setTaxOpening} from '../src/people/people.server';
import {makeWorld, noticesTo, refusal, type World} from './world';

let world: World;
beforeEach(async () => { world = await makeWorld(); });
const february = instantAt('2027-02-02', '09:00');
const boss = () => world.owner(february);
const finalise = async (id: string) => {
  const {totals} = await readPayroll(boss(), id);
  await finalisePayroll(boss(), {id, net: totals.net, cost: totals.cost});
};
const entry = async (id: string, employeeId: string) => {
  const found = (await readPayroll(boss(), id)).entries.find((candidate) => candidate.employeeId === employeeId);
  if (!found) throw new Error('Not on this payroll');
  return found;
};

it('pays a month from the records, live until it is final', async () => {
  const id = await startPayroll(boss(), '2027-01');
  expect((await entry(id, world.aina.id)).slip).toMatchObject({gross: 2_600_00, net: 2_277_00});
  // New Year's Day and Thaipusam both fall on Fridays, which Ben works.
  expect((await entry(id, world.ben.id)).slip).toMatchObject({gross: 160_00});

  // Hours, overtime and items entered after it was opened show up at once.
  await saveShift(world.manager.as(february), {id: null, employeeId: world.ben.id, day: '2027-01-06', from: '08:00', to: '18:00', breakMinutes: 60, note: 'Forgot'});
  expect(await entry(id, world.ben.id)).toMatchObject({slip: {gross: 240_00}, notices: expect.arrayContaining([{level: 'check', text: '1h of overtime is undecided, so it isn’t paid here.'}])});
  await decideOvertime(world.manager.as(february), {employeeId: world.ben.id, day: '2027-01-06', minutes: 60});
  expect((await entry(id, world.ben.id)).slip.gross).toBe(255_00);
  await addPayrollItem(boss(), {payrollId: id, employeeId: world.aina.id, kind: 'bonus', label: '', amount: 500_00});
  expect((await entry(id, world.aina.id)).slip).toMatchObject({gross: 3_100_00, epfWages: 3_100_00, socsoWages: 2_600_00});

  expect(await readMyPay(world.aina.as(february))).toEqual([]);
  await finalise(id);
  const [mine] = await readMyPay(world.aina.as(february));
  expect(mine).toMatchObject({month: '2027-01', payOn: '2027-02-05', slip: {gross: 3_100_00}});
  expect(await noticesTo(world.aina.userId)).toContain('Your January 2027 payslip is ready');
  expect((await readPayslipById(world.aina.as(february), mine?.id ?? '')).person.fullName).toBe('Aina binti Ahmad');
  expect(await refusal(readPayslipById(world.ben.as(february), mine?.id ?? ''))).toMatch(/access/);
  expect(await refusal(readPayslipById(world.manager.as(february), mine?.id ?? ''))).toMatch(/access/);
});

it('refuses totals the owner hasn’t seen', async () => {
  const id = await startPayroll(boss(), '2027-01');
  const {totals} = await readPayroll(boss(), id);
  await addPayrollItem(boss(), {payrollId: id, employeeId: world.aina.id, kind: 'commission', label: '', amount: 10_00});
  expect(await refusal(finalisePayroll(boss(), {id, net: totals.net, cost: totals.cost}))).toMatch(/Something changed/);
});

it('is made final once when two owners press together', async () => {
  const id = await startPayroll(boss(), '2027-01');
  const {totals} = await readPayroll(boss(), id);
  const press = () => finalisePayroll(boss(), {id, net: totals.net, cost: totals.cost});
  const results = await Promise.allSettled([press(), press()]);
  expect(results.filter(({status}) => status === 'fulfilled')).toHaveLength(1);
  expect((await readPayroll(boss(), id)).entries).toHaveLength(3);
  expect((await noticesTo(world.aina.userId)).filter((title) => title.includes('payslip'))).toHaveLength(1);
});

it('locks a paid month until the newest payroll is reopened', async () => {
  const id = await startPayroll(boss(), '2027-01');
  await finalise(id);
  const final = /January 2027’s payroll is final/;
  expect(await refusal(changePay(boss(), {employeeId: world.aina.id, basis: 'monthly', amount: 3_000_00, fromMonth: '2027-01', note: ''}))).toMatch(final);
  expect(await refusal(saveShift(world.manager.as(february), {id: null, employeeId: world.ben.id, day: '2027-01-06', from: '08:00', to: '17:00', breakMinutes: 60, note: 'x'}))).toMatch(final);
  expect(await refusal(addPayrollItem(boss(), {payrollId: id, employeeId: world.aina.id, kind: 'bonus', label: '', amount: 1}))).toMatch(final);
  expect(await refusal(addTaxRelief(boss(), {employeeId: world.aina.id, month: '2027-01', relief: 'sports', amount: 1}))).toMatch(final);
  expect(await refusal(discardPayroll(boss(), id))).toMatch(final);

  const next = await startPayroll(boss(), '2027-02');
  expect(await refusal(reopenPayroll(boss(), id))).toMatch(/Only the latest/);
  await discardPayroll(boss(), next);
  await reopenPayroll(boss(), id);
  expect(await readMyPay(world.aina.as(february))).toEqual([]);
  await changePay(boss(), {employeeId: world.aina.id, basis: 'monthly', amount: 3_000_00, fromMonth: '2027-01', note: ''});
  expect((await entry(id, world.aina.id)).slip.gross).toBe(3_000_00);
});

it('goes month by month', async () => {
  const id = await startPayroll(boss(), '2027-01');
  expect(await startPayroll(boss(), '2027-01')).toBe(id);
  expect(await refusal(startPayroll(boss(), '2027-02'))).toMatch(/Finish January 2027 first/);
  await finalise(id);
  expect(await refusal(startPayroll(boss(), '2027-03'))).toMatch(/February 2027 comes next/);
  expect(await listPayrolls(boss())).toMatchObject({next: '2027-02', payrolls: [{month: '2027-01', state: 'final', people: 3}]});
  expect(await refusal(startPayroll(boss(), '2027-09'))).toMatch(/too far ahead/);
});

it('carries tax through the year, earlier employers included', async () => {
  await changePay(boss(), {employeeId: world.aina.id, basis: 'monthly', amount: 8_000_00, fromMonth: '2027-01', note: ''});
  const january = await startPayroll(boss(), '2027-01');
  const first = (await entry(january, world.aina.id)).slip;
  expect(first.pcb).toBeGreaterThan(0);
  await finalise(january);
  const second = await startPayroll(boss(), '2027-02');
  expect((await entry(second, world.aina.id)).yearToDate).toEqual({pay: 8_000_00, epf: first.epfEmployee, pcb: first.pcb, zakat: 0, reliefs: 0});
  expect((await entry(second, world.aina.id)).slip.pcb).toBe(first.pcb);
  await addTaxRelief(boss(), {employeeId: world.aina.id, month: '2027-02', relief: 'lifestyle', amount: 2_500_00});
  expect((await entry(second, world.aina.id)).slip.pcb).toBeLessThan(first.pcb);
  await setTaxOpening(boss(), {employeeId: world.aina.id, year: 2027, pay: 50_000_00, epf: 0, pcb: 0, zakat: 0, reliefs: 0});
  expect((await entry(second, world.aina.id)).slip.pcb).toBeGreaterThan(first.pcb);
  expect(await refusal(addTaxRelief(boss(), {employeeId: world.aina.id, month: '2027-02', relief: 'lifestyle', amount: 1}))).toMatch(/passes the year’s limit/);
});

it('stops a payroll that can’t be paid', async () => {
  const id = await startPayroll(boss(), '2027-01');
  await addPayrollItem(boss(), {payrollId: id, employeeId: world.ben.id, kind: 'advance', label: '', amount: 900_00});
  expect((await entry(id, world.ben.id)).notices[0]?.level).toBe('stop');
  const {totals} = await readPayroll(boss(), id);
  expect(await refusal(finalisePayroll(boss(), {id, net: totals.net, cost: totals.cost}))).toMatch(/^Ben: Deductions are more/);
  expect(await refusal(setPayOn(boss(), id, '2027-02-08'))).toMatch(/due by Sun, 7 Feb 2027/);
});

it('pays leavers to their last day, then leaves them out', async () => {
  await setLeaving(boss(), {employeeId: world.aina.id, leftOn: '2027-01-15'});
  const january = await startPayroll(boss(), '2027-01');
  expect((await entry(january, world.aina.id)).slip.gross).toBe(1_258_06);
  await finalise(january);
  const second = await startPayroll(boss(), '2027-02');
  await expect(entry(second, world.aina.id)).rejects.toThrow('Not on this payroll');
  expect(await refusal(clockIn(world.aina.as(february), null))).toMatch(/last day has passed/);
  expect((await readMyPay(world.aina.as(february)))).toHaveLength(1);
});

it('keeps an ended allowance on the payrolls that paid it', async () => {
  await addMonthlyItem(boss(), {employeeId: world.aina.id, kind: 'allowance', label: 'Shift lead', amount: 200_00, fromMonth: '2027-01', toMonth: null});
  const january = await startPayroll(boss(), '2027-01');
  expect((await entry(january, world.aina.id)).slip.gross).toBe(2_800_00);
  await finalise(january);
  const item = (await readPerson(boss(), world.aina.id)).private?.items[0];
  await endMonthlyItem(boss(), item?.id ?? '');
  const second = await startPayroll(boss(), '2027-02');
  expect((await entry(second, world.aina.id)).slip.gross).toBe(2_600_00);
  await discardPayroll(boss(), second);
  await reopenPayroll(boss(), january);
  expect((await entry(january, world.aina.id)).slip.gross).toBe(2_800_00);
});

it('reads a final payslip as it was, whatever changes later', async () => {
  const id = await startPayroll(boss(), '2027-01');
  await finalise(id);
  await changePay(boss(), {employeeId: world.aina.id, basis: 'monthly', amount: 9_000_00, fromMonth: '2027-02', note: ''});
  expect((await readPayslip(boss(), id, world.aina.id)).slip.gross).toBe(2_600_00);
});

it('says when LHDN’s tables for the year are missing', async () => {
  const id = await startPayroll(boss(), '2027-01');
  expect((await readPayroll(boss(), id)).notices.map(({text}) => text).join()).toMatch(/LHDN’s 2026 tables/);
});


it('draws a payslip as a PDF, for its owner only', async () => {
  const id = await startPayroll(boss(), '2027-01');
  await finalise(id);
  const pdf = await payslipPdf(await readPayslip(world.aina.as(february), id, world.aina.id));
  expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-');
  expect((await PDFDocument.load(pdf)).getPageCount()).toBe(1);
  expect(await refusal(readPayslip(world.ben.as(february), id, world.aina.id))).toBe('You don’t have access to this.');
});

it('asks for no overtime decision in a month that is final', async () => {
  await saveShift(world.manager.as(february), {id: null, employeeId: world.ben.id, day: '2027-01-06', from: '08:00', to: '18:00', breakMinutes: 60, note: 'Forgot'});
  expect(await countUndecided(boss(), '2027-01')).toBe(1);
  // Home sends you to the month it is in, not to the one on now.
  const {team} = await readHome(boss());
  expect(team?.overtime).toEqual([{month: '2027-01', people: 1}]);
  await finalise(await startPayroll(boss(), '2027-01'));
  expect(await countUndecided(boss(), '2027-01')).toBe(0);
  expect((await readHome(boss())).team?.overtime).toEqual([]);
});

it('warns when a payroll starts partway through the year with no earlier pay entered', async () => {
  const id = await startPayroll(world.owner(instantAt('2027-04-02', '09:00')), '2027-03');
  const warned = async () => (await entry(id, world.aina.id)).notices.some(({text}) => text.startsWith('No pay from earlier this year'));
  expect(await warned()).toBe(true);
  await setTaxOpening(boss(), {employeeId: world.aina.id, year: 2027, pay: 5_200_00, epf: 572_00, pcb: 0, zakat: 0, reliefs: 0});
  expect(await warned()).toBe(false);
});

it('starts a change of pay in the first month still open', async () => {
  const openMonth = async () => (await readPerson(world.owner(instantAt('2027-01-31', '20:00')), world.aina.id)).private?.openMonth;
  expect(await openMonth()).toBe('2027-01');
  await finalise(await startPayroll(boss(), '2027-01'));
  expect(await openMonth()).toBe('2027-02');
});
