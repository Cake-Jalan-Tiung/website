// A small shop to test in: an owner, a manager and two staff, made through the app's own services.
import {env} from 'cloudflare:workers';
import {eq} from 'drizzle-orm';
import type {Role} from '../src/auth/roles';
import {openDb} from '../src/db/db.server';
import * as schema from '../src/db/schema';
import {instantAt} from '../src/lib/dates';
import type {PersonInput} from '../src/people/input';
import {addPerson} from '../src/people/people.server';
import type {Context} from '../src/server/context.server';
import {Refusal} from '../src/server/refusal';

export const db = openDb(env.DB);

export const details = (more: Partial<PersonInput> = {}): PersonInput => ({
  fullName: 'Aina binti Ahmad', preferredName: 'Aina', email: 'aina@example.com', phone: '', address: '', emergencyName: '', emergencyPhone: '',
  dateOfBirth: '1998-04-12', status: 'citizen', identityNo: '980412105678', passportCountry: '', position: 'Baker', outletId: 'seksyen-4', employment: 'full_time', joinedOn: '2026-01-01',
  workDays: [0, 1, 2, 3, 5, 6], restDay: 4, hoursPerDay: 8, bankName: 'Maybank', bankAccount: '112233445566', epfNo: '12345678', socsoNo: '', taxNo: '', hasEpf: true, hasEis: true, socso: 'auto',
  isTaxResident: true, taxCategory: 1, taxChildren: 0, isDisabled: false, hasDisabledSpouse: false, role: 'staff', ...more,
});

export type World = Awaited<ReturnType<typeof makeWorld>>;
export async function makeWorld() {
  const at = instantAt('2027-01-04', '09:00');
  const ownerId = 'owner';
  await db.insert(schema.user).values({id: ownerId, name: 'Owner', email: 'owner@example.com', emailVerified: true, role: 'owner', createdAt: at, updatedAt: at});
  const owner = (now = at): Context => ({db, now, actor: {userId: ownerId, name: 'Owner', email: 'owner@example.com', role: 'owner', employeeId: null}});
  const join = async (input: PersonInput, amount: number, basis: 'monthly' | 'hourly' = 'monthly') => {
    const employeeId = await addPerson(owner(), {person: input, pay: {basis, amount}});
    const row = await db.query.employees.findFirst({where: eq(schema.employees.id, employeeId)});
    const actor = {userId: row?.userId ?? '', name: input.fullName, email: input.email, role: input.role satisfies Role, employeeId};
    return {id: employeeId, userId: actor.userId, as: (now = at): Context => ({db, now, actor})};
  };
  return {
    at,
    owner,
    aina: await join(details(), 2_600_00),
    ben: await join(details({fullName: 'Benjamin Lim', preferredName: 'Ben', email: 'ben@example.com', identityNo: '950101145555'}), 10_00, 'hourly'),
    manager: await join(details({fullName: 'Mei Ling', preferredName: 'Mei', email: 'mei@example.com', role: 'manager', joinedOn: '2020-01-01'}), 4_000_00),
  };
}

/** The refusal's message, or a failure if nothing was refused. */
export async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof Refusal) return error.message;
    throw error;
  }
  throw new Error('It was allowed');
}
export const noticesTo = async (userId: string) => (await db.select().from(schema.notifications).where(eq(schema.notifications.userId, userId))).map(({title}) => title);
