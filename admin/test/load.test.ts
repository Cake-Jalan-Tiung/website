// A team far bigger than the shop's, and people pressing at the same moment.
import {env} from 'cloudflare:workers';
import {expect, it} from 'vitest';
import {readTeamMonth} from '../src/attendance/attendance.server';
import * as schema from '../src/db/schema';
import {readHome} from '../src/home/home.server';
import {addDays, instantAt, type Day} from '../src/lib/dates';
import {askForLeave, readLeave, readTeamBalances} from '../src/leave/leave.server';
import {listPayrolls, readExport, readPayroll, finalisePayroll, startPayroll} from '../src/payroll/payroll.server';
import {listPeople} from '../src/people/people.server';
import {db, details, makeWorld} from './world';

const TEAM = 120;
const february = instantAt('2027-02-02', '09:00');

it(`runs a month for ${TEAM} people with ${TEAM * 26} shifts`, async () => {
  const world = await makeWorld();
  const {role: _role, ...record} = details();
  const people = Array.from({length: TEAM}, (_, i) => ({...record, id: `p${i}`, userId: `u${i}`, code: `L-${i}`, fullName: `Person ${i}`, preferredName: '', email: `p${i}@example.com`, createdAt: world.at}));
  const days: Day[] = Array.from({length: 31}, (_, i) => addDays('2027-01-01', i)).filter((_, i) => i % 7 !== 0).slice(0, 26);
  const insertPeople = people.flatMap((person, i) => [
    db.insert(schema.user).values({id: person.userId, name: person.fullName, email: person.email, emailVerified: true, role: 'staff', createdAt: world.at, updatedAt: world.at}),
    db.insert(schema.employees).values(person),
    db.insert(schema.payRates).values({employeeId: person.id, from: '2026-01-01', basis: i % 2 ? 'hourly' : 'monthly', amount: i % 2 ? 10_00 : 2_000_00 + i * 50_00}),
    ...days.map((day) => db.insert(schema.shifts).values({employeeId: person.id, day, clockIn: instantAt(day, '09:00'), clockOut: instantAt(day, '18:00'), breakMinutes: 60})),
  ]);
  for (let at = 0; at < insertPeople.length; at += 400) {
    const [first, ...rest] = insertPeople.slice(at, at + 400);
    if (first) await db.batch([first, ...rest]);
  }

  const owner = world.owner(february);
  const id = await startPayroll(owner, '2027-01');
  const {entries, totals} = await readPayroll(owner, id);
  expect(entries).toHaveLength(TEAM + 3);
  await finalisePayroll(owner, {id, net: totals.net, cost: totals.cost});
  expect((await listPayrolls(owner)).payrolls[0]).toMatchObject({state: 'final', people: TEAM + 3, totals: {net: totals.net}});
  expect((await readExport(owner, id, 'bank')).entries).toHaveLength(TEAM + 3);
  expect(await listPeople(owner)).toHaveLength(TEAM + 3);
  expect(await readTeamMonth(owner, '2027-01')).toHaveLength(TEAM + 3);
  expect((await readTeamBalances(owner, 2027)).people).toHaveLength(TEAM + 3);
  await readHome(owner);
}, 60_000);

it('finalises once when two owners press together', async () => {
  const world = await makeWorld();
  const owner = world.owner(february);
  const id = await startPayroll(owner, '2027-01');
  const {totals: {net, cost}} = await readPayroll(owner, id);
  const results = await Promise.allSettled([1, 2, 3].map(() => finalisePayroll(owner, {id, net, cost})));
  expect(results.filter(({status}) => status === 'fulfilled')).toHaveLength(1);
  expect(await db.select().from(schema.payslips)).toHaveLength(3);
});

it('never books more leave than there is, however fast it was asked for', async () => {
  const world = await makeWorld();
  const ask = (from: Day, to: Day) => askForLeave(world.aina.as(), env.FILES, {typeId: 'annual', from, to, part: 'full', reason: ''}, null);
  const left = async () => (await readLeave(world.owner(), world.aina.id, 2027)).types.find(({id}) => id === 'annual')?.balance?.left ?? 0;
  expect(await left()).toBe(16); // Eight days, in halves.
  const asked = await Promise.allSettled([ask('2027-03-01', '2027-03-06'), ask('2027-04-05', '2027-04-10'), ask('2027-05-03', '2027-05-04')]);
  // Five days, five days and two: only one of the fives fits, and the two always does.
  expect(asked.filter(({status}) => status === 'fulfilled')).toHaveLength(2);
  expect(asked.flatMap((result) => (result.status === 'rejected' ? [String(result.reason)] : []))[0]).toContain('of annual leave left in 2027');
  expect(await left()).toBe(2);
});
