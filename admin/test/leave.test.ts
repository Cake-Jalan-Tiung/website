import {env} from 'cloudflare:workers';
import {beforeEach, describe, expect, it} from 'vitest';
import {instantAt} from '../src/lib/dates';
import {adjustLeave, askForLeave, cancelLeave, decideLeave, planLeave, readLeave, readTeamLeave} from '../src/leave/leave.server';
import type {LeaveInput} from '../src/leave/input';
import {finalisePayroll, readPayroll, startPayroll} from '../src/payroll/payroll.server';
import {makeWorld, noticesTo, refusal, type World} from './world';

let world: World;
beforeEach(async () => { world = await makeWorld(); });
const leave = (more: Partial<LeaveInput> = {}): LeaveInput => ({typeId: 'annual', from: '2027-03-01', to: '2027-03-03', part: 'full', reason: '', ...more});
const ask = (who: 'aina' | 'ben' | 'manager', input: LeaveInput, now?: Date) => askForLeave(world[who].as(now), env.FILES, input, null);
const left = async (id: string, type = 'annual') => (await readLeave(world.owner(), id, 2027)).types.find((entry) => entry.id === type)?.balance?.left;

it('goes from asked to approved, and tells each side', async () => {
  expect(await left(world.aina.id)).toBe(16);
  const id = await ask('aina', leave());
  expect(await left(world.aina.id)).toBe(10);
  expect(await noticesTo(world.manager.userId)).toContain('Aina asked for leave');
  expect((await readTeamLeave(world.manager.as())).pending).toMatchObject([{id, name: 'Aina', halves: 6, canDecide: true}]);
  await decideLeave(world.manager.as(), {id, isApproved: true, note: 'Enjoy'});
  expect(await noticesTo(world.aina.userId)).toContain('Your leave is approved');
  expect(await left(world.aina.id)).toBe(10);
  expect(await refusal(decideLeave(world.owner(), {id, isApproved: false, note: ''}))).toMatch(/already decided/);
});

it('gives the days back when turned down or cancelled', async () => {
  const id = await ask('aina', leave());
  await decideLeave(world.manager.as(), {id, isApproved: false, note: 'Busy week'});
  expect(await left(world.aina.id)).toBe(16);
  const again = await ask('aina', leave());
  await decideLeave(world.manager.as(), {id: again, isApproved: true, note: ''});
  await cancelLeave(world.aina.as(), again);
  expect(await left(world.aina.id)).toBe(16);
  expect(await noticesTo(world.manager.userId)).toContain('Aina cancelled their leave');
});

it('won’t let someone cancel leave that has started, but a manager can', async () => {
  const id = await ask('aina', leave());
  await decideLeave(world.manager.as(), {id, isApproved: true, note: ''});
  const during = instantAt('2027-03-02', '08:00');
  expect(await refusal(cancelLeave(world.aina.as(during), id))).toMatch(/has started/);
  await cancelLeave(world.manager.as(during), id);
});

it('refuses what isn’t there to take', async () => {
  const problem = async (input: LeaveInput) => (await planLeave(world.aina.as(), world.aina.id, input)).problem;
  // Thursdays and both days of Hari Raya, one of them moved off a Thursday, cost nothing.
  expect(await problem(leave({from: '2027-03-01', to: '2027-03-12'}))).toBeNull();
  expect(await problem(leave({from: '2027-03-01', to: '2027-03-13'}))).toBe('You have 8 days of annual leave left in 2027, and this needs 9 days.');
  expect(await problem(leave({from: '2027-03-04', to: '2027-03-04'}))).toMatch(/don’t work/);
  expect(await problem(leave({typeId: 'replacement', to: '2027-03-01'}))).toMatch(/You have 0 days/);
  expect(await problem(leave({from: '2025-12-31', to: '2025-12-31'}))).toMatch(/outside your time/);
  expect(await problem(leave({typeId: 'unpaid', to: '2027-03-31'}))).toBeNull();
  await ask('aina', leave());
  expect(await problem(leave({from: '2027-03-03', to: '2027-03-05'}))).toMatch(/already have leave/);
});

it('takes one of two requests for the same day sent at once', async () => {
  const results = await Promise.allSettled([ask('aina', leave()), ask('aina', leave())]);
  expect(results.map(({status}) => status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(await left(world.aina.id)).toBe(10);
});

it('stores 98 days of maternity leave in one go', async () => {
  await ask('aina', leave({typeId: 'maternity', from: '2027-03-01', to: '2027-06-06'}));
  expect(await left(world.aina.id, 'maternity')).toBe(0);
});

it('lets replacement days be used once a manager adds them', async () => {
  await adjustLeave(world.manager.as(), {employeeId: world.aina.id, typeId: 'replacement', year: 2027, halves: 2, reason: 'Worked Thursday'});
  await ask('aina', leave({typeId: 'replacement', to: '2027-03-01'}));
});

it('refuses a paper that isn’t what it says, and keeps nothing', async () => {
  const fake = {name: 'mc.pdf', bytes: new TextEncoder().encode('<script>')};
  expect(await refusal(askForLeave(world.aina.as(), env.FILES, leave({typeId: 'sick'}), fake))).toMatch(/PDF, JPEG or PNG/);
  expect((await env.FILES.list()).objects).toEqual([]);
});

describe('once a month is paid', () => {
  const february = instantAt('2027-02-02', '09:00');
  beforeEach(async () => {
    const id = await startPayroll(world.owner(february), '2027-01');
    const {totals} = await readPayroll(world.owner(february), id);
    await finalisePayroll(world.owner(february), {id, net: totals.net, cost: totals.cost});
  });
  it('holds leave that would change it, and lets through what wouldn’t', async () => {
    expect(await refusal(ask('aina', leave({typeId: 'unpaid', from: '2027-01-29', to: '2027-01-29'}), february))).toMatch(/January 2027’s payroll is final/);
    expect(await refusal(ask('ben', leave({typeId: 'sick', from: '2027-01-29', to: '2027-01-29'}), february))).toMatch(/payroll is final/);
    await ask('aina', leave({typeId: 'sick', from: '2027-01-29', to: '2027-01-29'}), february);
  });
});
