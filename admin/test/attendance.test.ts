import {env} from 'cloudflare:workers';
import {eq} from 'drizzle-orm';
import {beforeEach, expect, it} from 'vitest';
import {clockIn, clockOut, decideOvertime, metresBetween, readClock, readTeamMonth, readTimesheet, readToday, remindOpenShifts, removeShift, saveShift} from '../src/attendance/attendance.server';
import {outlets, shifts} from '../src/db/schema';
import {instantAt} from '../src/lib/dates';
import {runScheduled} from '../src/server/scheduled.server';
import {db, makeWorld, noticesTo, refusal, type World} from './world';

let world: World;
beforeEach(async () => { world = await makeWorld(); });
const at = (day: string, time: string) => instantAt(day, time);
const dayOf = async (day: string) => (await readTimesheet(world.manager.as(at('2027-01-31', '23:00')), world.aina.id, '2027-01')).days.find((entry) => entry.day === day);

it('clocks in once and out once', async () => {
  await clockIn(world.aina.as(at('2027-01-04', '07:55')), null);
  expect(await refusal(clockIn(world.aina.as(at('2027-01-04', '07:56')), null))).toMatch(/already clocked in/);
  expect(await readClock(world.aina.as(at('2027-01-04', '12:00')))).toMatchObject({since: at('2027-01-04', '07:55').getTime(), isForgotten: false});
  expect(await readToday(world.manager.as(at('2027-01-04', '12:00')))).toContainEqual(expect.objectContaining({name: 'Aina', state: 'in', since: '07:55'}));
  await clockOut(world.aina.as(at('2027-01-04', '17:55')), null);
  expect(await refusal(clockOut(world.aina.as(at('2027-01-04', '17:56')), null))).toMatch(/not clocked in/);
  expect(await dayOf('2027-01-04')).toMatchObject({worked: 540, extra: 60, allowed: null});
});

it('takes one of two taps at once', async () => {
  const now = at('2027-01-04', '08:00');
  const results = await Promise.allSettled([clockIn(world.aina.as(now), null), clockIn(world.aina.as(now), null)]);
  expect(results.map(({status}) => status).sort()).toEqual(['fulfilled', 'rejected']);
});

it('notes how far from the shop, and never refuses for it', async () => {
  await db.update(outlets).set({lat: 3.0733, lng: 101.5185}).where(eq(outlets.id, 'seksyen-4'));
  await clockIn(world.aina.as(at('2027-01-04', '08:00')), {lat: 3.0833, lng: 101.5185});
  await clockOut(world.aina.as(at('2027-01-04', '12:00')), {lat: 3.0733, lng: 101.5185});
  expect((await dayOf('2027-01-04'))?.shifts).toMatchObject([{isFar: true, distance: 1112}]);
  expect(metresBetween({lat: 3, lng: 101}, {lat: 3, lng: 101})).toBe(0);
});

it('asks for the phone’s place only once a shop has one', async () => {
  const wants = async () => (await readClock(world.aina.as()))?.wantsPlace;
  expect(await wants()).toBe(false);
  await db.update(outlets).set({lat: 3.07, lng: 101.5});
  expect(await wants()).toBe(true);
});

it('keeps a night shift on the day it began', async () => {
  await clockIn(world.aina.as(at('2027-01-04', '22:00')), null);
  await clockOut(world.aina.as(at('2027-01-05', '02:00')), null);
  expect(await dayOf('2027-01-04')).toMatchObject({worked: 240});
  expect(await dayOf('2027-01-05')).toMatchObject({worked: 0});
});

it('corrects shifts, tells the person, and refuses nonsense', async () => {
  const shift = {id: null, employeeId: world.aina.id, day: '2027-01-02', from: '08:00', to: '18:00', breakMinutes: 60, note: 'Phone was flat'};
  const manager = world.manager.as(at('2027-01-04', '09:00'));
  await saveShift(manager, shift);
  expect(await noticesTo(world.aina.userId)).toContain('A shift was added for you');
  expect(await refusal(saveShift(manager, {...shift, from: '17:00', to: '19:00'}))).toMatch(/overlaps/);
  expect(await refusal(saveShift(manager, {...shift, day: '2027-01-05'}))).toMatch(/hasn’t come yet/);
  expect(await refusal(saveShift(manager, {...shift, day: '2027-01-03', to: null}))).toMatch(/when the shift ended/);
  const [row] = await db.select().from(shifts);
  await saveShift(manager, {...shift, id: row?.id ?? '', to: '19:00'});
  expect(await dayOf('2027-01-02')).toMatchObject({worked: 600, extra: 120, shifts: [{isEdited: true, note: 'Phone was flat'}]});
  expect(await refusal(decideOvertime(manager, {employeeId: world.aina.id, day: '2027-01-02', minutes: 121}))).toMatch(/worked 2h past/);
  await decideOvertime(manager, {employeeId: world.aina.id, day: '2027-01-02', minutes: 90});
  expect(await dayOf('2027-01-02')).toMatchObject({allowed: 90});
  await removeShift(manager, row?.id ?? '');
  expect(await db.select().from(shifts)).toEqual([]);
});

it('counts working days with nothing on them, up to yesterday', async () => {
  const line = (await readTeamMonth(world.manager.as(at('2027-01-05', '09:00')), '2027-01')).find(({employeeId}) => employeeId === world.aina.id);
  // 1 January is a holiday; the 2nd, 3rd and 4th were working days.
  expect(line).toMatchObject({missing: 3, expected: 3, daysWorked: 0});
});

it('counts a day with hours as recorded, today’s included', async () => {
  await clockIn(world.aina.as(at('2027-01-05', '08:00')), null);
  const line = (await readTeamMonth(world.manager.as(at('2027-01-05', '09:00')), '2027-01')).find(({employeeId}) => employeeId === world.aina.id);
  expect(line).toMatchObject({missing: 3, expected: 4, forgotten: 0});
  const nextDay = (await readTeamMonth(world.manager.as(at('2027-01-06', '09:00')), '2027-01')).find(({employeeId}) => employeeId === world.aina.id);
  expect(nextDay).toMatchObject({forgotten: 1});
});

it('doesn’t call someone missing on a day they don’t work', async () => {
  const stateOn = async (day: string) => (await readToday(world.manager.as(at(day, '12:00')))).find(({employeeId}) => employeeId === world.aina.id);
  expect(await stateOn('2027-01-04')).toMatchObject({state: 'out', kind: 'work'});
  expect(await stateOn('2027-01-07')).toMatchObject({state: 'off', kind: 'rest'});
  expect(await stateOn('2027-01-01')).toMatchObject({state: 'off', kind: 'holiday'});
  await clockIn(world.aina.as(at('2027-01-07', '08:00')), null);
  expect(await stateOn('2027-01-07')).toMatchObject({state: 'in'});
});

it('reminds about a forgotten shift once, by notice and email', async () => {
  await clockIn(world.aina.as(at('2027-01-04', '08:00')), null);
  await remindOpenShifts(db, at('2027-01-04', '20:00'));
  expect(await noticesTo(world.aina.userId)).not.toContain('You’re still clocked in');
  const sent: {to: unknown; subject: string}[] = [];
  let isDown = true;
  const EMAIL: SendEmail = {
    send: async (message: EmailMessage | EmailMessageBuilder) => {
      if (isDown) throw new Error('down');
      if ('subject' in message) sent.push({to: message.to, subject: message.subject});
      return {messageId: 'x'};
    },
  };
  const run = (time: string) => runScheduled({DB: env.DB, EMAIL, SITE_URL: 'https://admin.example.com'}, at('2027-01-04', time));
  await run('23:00');
  expect(sent).toEqual([]);
  isDown = false;
  await run('23:59');
  await run('23:59');
  expect(sent.filter(({subject}) => subject === 'You’re still clocked in')).toEqual([{to: 'aina@example.com', subject: 'You’re still clocked in'}]);
  expect(await noticesTo(world.manager.userId)).toContain('Aina didn’t clock out');
});
