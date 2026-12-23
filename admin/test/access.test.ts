import {env} from 'cloudflare:workers';
import {beforeEach, expect, it} from 'vitest';
import {clockIn, decideOvertime, readTeamMonth, readTimesheet, readToday, removeShift, saveShift} from '../src/attendance/attendance.server';
import {readCalendar, removeHoliday, saveEvent, saveHoliday} from '../src/calendar/calendar.server';
import {changeCompany, findCompany, readSettings, saveLeaveType, saveOutlet} from '../src/company/company.server';
import {adjustLeave, decideLeave, readLeave, readPaper, readTeamBalances, readTeamLeave, askForLeave, attachPaper, cancelLeave} from '../src/leave/leave.server';
import {listPayrolls, readPayroll, readPayslip, startPayroll, finalisePayroll, addPayrollItem, reopenPayroll, discardPayroll} from '../src/payroll/payroll.server';
import {addMonthlyItem, addPerson, addTaxRelief, changePay, changePerson, listPeople, readActivity, readPerson, readTax, sendInvite, setLeaving, setSignIn, setTaxOpening} from '../src/people/people.server';
import type {Context} from '../src/server/context.server';
import {details, makeWorld, refusal, type World} from './world';

const NO = 'You don’t have access to this.';
let world: World;
beforeEach(async () => { world = await makeWorld(); });

const forOwners = ({aina}: World): [string, (ctx: Context) => Promise<unknown>][] => [
  ['add a person', (ctx) => addPerson(ctx, {person: details({email: 'new@example.com'}), pay: {basis: 'monthly', amount: 1}})],
  ['change a person', (ctx) => changePerson(ctx, aina.id, details({role: 'owner'}))],
  ['change pay', (ctx) => changePay(ctx, {employeeId: aina.id, basis: 'monthly', amount: 9_000_00, fromMonth: '2027-01', note: ''})],
  ['add a monthly item', (ctx) => addMonthlyItem(ctx, {employeeId: aina.id, kind: 'allowance', label: '', amount: 1, fromMonth: '2027-01', toMonth: null})],
  ['read tax', (ctx) => readTax(ctx, aina.id, 2027)],
  ['set a tax opening', (ctx) => setTaxOpening(ctx, {employeeId: aina.id, year: 2027, pay: 0, epf: 0, pcb: 0, zakat: 0, reliefs: 0})],
  ['add a relief', (ctx) => addTaxRelief(ctx, {employeeId: aina.id, month: '2027-01', relief: 'sports', amount: 1})],
  ['set a last day', (ctx) => setLeaving(ctx, {employeeId: aina.id, leftOn: '2027-02-01'})],
  ['shut someone out', (ctx) => setSignIn(ctx, aina.id, false)],
  ['invite', (ctx) => sendInvite(ctx, aina.id)],
  ['read the activity', (ctx) => readActivity(ctx, null)],
  ['read settings', (ctx) => readSettings(ctx)],
  ['change the company', async (ctx) => changeCompany(ctx, await findCompany(ctx.db))],
  ['save an outlet', (ctx) => saveOutlet(ctx, {id: null, name: 'x', address: '', lat: null, lng: null})],
  ['save a leave type', (ctx) => saveLeaveType(ctx, {id: 'annual', name: 'x', isPaid: true, tiers: [99, 99, 99], isEarnedMonthly: false, carriesOver: false, needsPaper: false, hint: ''})],
  ['set a holiday', (ctx) => saveHoliday(ctx, {day: '2027-04-01', name: 'x', isTentative: false})],
  ['remove a holiday', (ctx) => removeHoliday(ctx, '2027-01-01')],
  ['list payrolls', (ctx) => listPayrolls(ctx)],
  ['start a payroll', (ctx) => startPayroll(ctx, '2027-01')],
  ['read a payroll', (ctx) => readPayroll(ctx, 'any')],
  ['finalise a payroll', (ctx) => finalisePayroll(ctx, {id: 'any', net: 0, cost: 0})],
  ['add to a payroll', (ctx) => addPayrollItem(ctx, {payrollId: 'any', employeeId: aina.id, kind: 'bonus', label: '', amount: 1})],
  ['reopen a payroll', (ctx) => reopenPayroll(ctx, 'any')],
  ['discard a payroll', (ctx) => discardPayroll(ctx, 'any')],
  ['read someone’s payslip', (ctx) => readPayslip(ctx, 'any', aina.id)],
];
const forManagers = ({aina}: World): [string, (ctx: Context) => Promise<unknown>][] => [
  ['list people', (ctx) => listPeople(ctx)],
  ['read a person', (ctx) => readPerson(ctx, aina.id)],
  ['see who is in', (ctx) => readToday(ctx)],
  ['read the team’s month', (ctx) => readTeamMonth(ctx, '2027-01')],
  ['read a timesheet', (ctx) => readTimesheet(ctx, aina.id, '2027-01')],
  ['save a shift', (ctx) => saveShift(ctx, {id: null, employeeId: aina.id, day: '2027-01-02', from: '08:00', to: '17:00', breakMinutes: 60, note: 'x'})],
  ['remove a shift', (ctx) => removeShift(ctx, 'any')],
  ['decide overtime', (ctx) => decideOvertime(ctx, {employeeId: aina.id, day: '2027-01-02', minutes: 0})],
  ['read team leave', (ctx) => readTeamLeave(ctx)],
  ['read balances', (ctx) => readTeamBalances(ctx, 2027)],
  ['read someone’s leave', (ctx) => readLeave(ctx, aina.id, 2027)],
  ['decide leave', (ctx) => decideLeave(ctx, {id: 'any', isApproved: true, note: ''})],
  ['adjust leave', (ctx) => adjustLeave(ctx, {employeeId: aina.id, typeId: 'annual', year: 2027, halves: 2, reason: 'x'})],
  ['add an event', (ctx) => saveEvent(ctx, {id: null, title: 'x', from: '2027-01-05', to: '2027-01-05', time: '', place: '', note: ''})],
];

it('keeps staff out of everything that isn’t theirs', async () => {
  for (const [what, act] of [...forOwners(world), ...forManagers(world)]) expect(await refusal(act(world.ben.as())), what).toBe(NO);
});
it('keeps managers out of pay, payroll and settings', async () => {
  for (const [what, act] of forOwners(world)) expect(await refusal(act(world.manager.as())), what).toBe(NO);
});

it('shows managers a person without their pay, IC, bank or tax', async () => {
  const seen = await readPerson(world.manager.as(), world.aina.id);
  expect(seen).toMatchObject({name: 'Aina', position: 'Baker', private: null});
  const all = JSON.stringify([seen, await listPeople(world.manager.as())]);
  for (const secret of ['980412105678', '112233445566', '12345678', '260000', '1998-04-12']) expect(all).not.toContain(secret);
});
it('shows people all of their own record', async () => {
  expect((await readPerson(world.aina.as(), world.aina.id)).private).toMatchObject({identityNo: '980412105678', bankAccount: '112233445566', rates: [{amount: 2_600_00}]});
});

it('lets nobody but an owner decide on their own record', async () => {
  const mine = {employeeId: world.manager.id};
  const own = 'Someone else has to decide on your own record.';
  expect(await refusal(saveShift(world.manager.as(), {id: null, ...mine, day: '2027-01-02', from: '08:00', to: '17:00', breakMinutes: 60, note: 'x'}))).toBe(own);
  expect(await refusal(decideOvertime(world.manager.as(), {...mine, day: '2027-01-02', minutes: 0}))).toBe(own);
  expect(await refusal(adjustLeave(world.manager.as(), {...mine, typeId: 'annual', year: 2027, halves: 2, reason: 'x'}))).toBe(own);
  const id = await askForLeave(world.manager.as(), env.FILES, {typeId: 'annual', from: '2027-03-01', to: '2027-03-01', part: 'full', reason: ''}, null);
  expect(await refusal(decideLeave(world.manager.as(), {id, isApproved: true, note: ''}))).toBe(own);
  await decideLeave(world.owner(), {id, isApproved: true, note: ''});
});

it('keeps one person’s leave and papers from another', async () => {
  const pdf = new TextEncoder().encode('%PDF-1.7 certificate');
  const id = await askForLeave(world.aina.as(), env.FILES, {typeId: 'sick', from: '2027-01-04', to: '2027-01-04', part: 'full', reason: 'Fever'}, {name: 'mc.pdf', bytes: pdf});
  expect(await refusal(readPaper(world.ben.as(), env.FILES, id))).toBe(NO);
  expect(await refusal(attachPaper(world.ben.as(), env.FILES, id, {name: 'x.pdf', bytes: pdf}))).toBe(NO);
  expect(await refusal(cancelLeave(world.ben.as(), id))).toBe(NO);
  expect((await readPaper(world.aina.as(), env.FILES, id)).name).toBe('mc.pdf');
  expect(new Uint8Array(await (await readPaper(world.manager.as(), env.FILES, id)).object.arrayBuffer())).toEqual(pdf);

  await decideLeave(world.manager.as(), {id, isApproved: true, note: ''});
  const seenBy = async (ctx: Context) => (await readCalendar(ctx, '2027-01-01', '2027-01-31')).filter(({kind}) => kind === 'leave').map(({title}) => title);
  expect(await seenBy(world.aina.as())).toEqual(['You’re on leave']);
  expect(await seenBy(world.ben.as())).toEqual([]);
  expect(await seenBy(world.manager.as())).toEqual(['Aina is away']);
});

it('refuses an owner with no staff record what only staff have', async () => {
  expect(await refusal(clockIn(world.owner(), null))).toMatch(/no staff record/);
});

it('keeps at least one owner', async () => {
  const ownerRecord = await addPerson(world.owner(), {person: details({fullName: 'The Owner', email: 'owner@example.com', role: 'staff'}), pay: {basis: 'monthly', amount: 5_000_00}});
  // Adding their own record never costs an owner the keys.
  expect((await readPerson(world.owner(), ownerRecord)).role).toBe('owner');
  expect(await refusal(changePerson(world.owner(), ownerRecord, details({fullName: 'The Owner', email: 'owner@example.com', role: 'staff'})))).toMatch(/only owner/);
  expect(await refusal(setSignIn(world.owner(), ownerRecord, false))).toMatch(/only owner/);
  await changePerson(world.owner(), world.manager.id, details({fullName: 'Mei Ling', email: 'mei@example.com', role: 'owner'}));
  await changePerson(world.owner(), ownerRecord, details({fullName: 'The Owner', email: 'owner@example.com', role: 'staff'}));
});
