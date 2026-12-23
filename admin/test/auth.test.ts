import {env} from 'cloudflare:workers';
import {getAuthTables} from 'better-auth/db';
import {eq, getTableColumns} from 'drizzle-orm';
import type {SQLiteTable} from 'drizzle-orm/sqlite-core';
import {beforeEach, expect, it} from 'vitest';
import {createAuth} from '../src/auth/auth.server';
import * as authSchema from '../src/db/auth-schema';
import * as schema from '../src/db/schema';
import {setSignIn} from '../src/people/people.server';
import {db, makeWorld} from './world';

const SITE = 'http://localhost:5189';
let sent: {to: string; code: string}[] = [];
let waiting: Promise<unknown>[] = [];
const EMAIL = {
  send: async (message: {to?: unknown; subject?: string}) => {
    sent.push({to: String(message.to), code: /^\d{6}/.exec(message.subject ?? '')?.[0] ?? ''});
    return {messageId: 'test'};
  },
} satisfies SendEmail;
const auth = () => createAuth({DB: env.DB, EMAIL, AUTH_SECRET: 'a-secret-long-enough-for-the-tests-0123456789', OWNER_EMAIL: 'boss@example.com', SITE_URL: SITE}, (work) => waiting.push(work));
const post = async (path: string, body: unknown, cookie = '') => {
  const response = await auth().handler(new Request(`${SITE}/api/auth${path}`, {method: 'POST', headers: {'content-type': 'application/json', origin: SITE, cookie, 'cf-connecting-ip': '203.0.113.7'}, body: JSON.stringify(body)}));
  await Promise.all(waiting);
  return response;
};
const ask = (email: string) => post('/email-otp/send-verification-otp', {email, type: 'sign-in'});
const enter = (email: string, otp: string) => post('/sign-in/email-otp', {email, otp});
const cookieOf = (response: Response) => response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ');
const sessionFor = async (cookie: string) => auth().api.getSession({headers: new Headers({cookie})});

beforeEach(() => { sent = []; waiting = []; });

it('has every table and field Better Auth asks for', () => {
  const tables = new Map<string, SQLiteTable>(Object.entries({...authSchema}));
  for (const {modelName, fields} of Object.values(getAuthTables(auth().options))) {
    const table = tables.get(modelName);
    if (!table) throw new Error(`No table for ${modelName}`);
    const columns = Object.keys(getTableColumns(table));
    for (const field of Object.keys(fields)) expect(columns, `${modelName}.${field}`).toContain(field);
  }
});

it('makes the first owner from OWNER_EMAIL, once', async () => {
  await ask('Boss@Example.com');
  const code = sent[0]?.code ?? '';
  const response = await enter('boss@example.com', code);
  expect(response.status).toBe(200);
  expect(await sessionFor(cookieOf(response))).toMatchObject({user: {email: 'boss@example.com', role: 'owner'}});
  // A code works once.
  expect((await enter('boss@example.com', code)).status).toBeGreaterThanOrEqual(400);
  // Demoted later, asking for a code doesn't bring the role back.
  await db.update(schema.user).set({role: 'staff'}).where(eq(schema.user.email, 'boss@example.com'));
  await ask('boss@example.com');
  expect(await db.query.user.findMany({columns: {role: true}})).toEqual([{role: 'staff'}]);
});

it('answers a stranger the same way, sends nothing, and makes no user', async () => {
  await makeWorld();
  const [stranger, staff] = [await ask('stranger@example.com'), await ask('aina@example.com')];
  expect([stranger.status, await stranger.text()]).toEqual([staff.status, await staff.text()]);
  expect(sent.map(({to}) => to)).toEqual(['aina@example.com']);
  expect((await enter('stranger@example.com', '123456')).status).toBeGreaterThanOrEqual(400);
  expect(await db.query.user.findFirst({where: eq(schema.user.email, 'stranger@example.com')})).toBeUndefined();
});

it('shuts someone out at once, and keeps them out', async () => {
  const world = await makeWorld();
  await ask('aina@example.com');
  const cookie = cookieOf(await enter('aina@example.com', sent[0]?.code ?? ''));
  expect(await sessionFor(cookie)).not.toBeNull();
  await setSignIn(world.owner(), world.aina.id, false);
  expect(await sessionFor(cookie)).toBeNull();
  await ask('aina@example.com');
  expect(sent).toHaveLength(1);
});

it('lets nobody give themselves a role', async () => {
  await makeWorld();
  await ask('aina@example.com');
  const cookie = cookieOf(await enter('aina@example.com', sent[0]?.code ?? ''));
  await post('/update-user', {role: 'owner', isActive: true}, cookie);
  expect(await db.query.user.findFirst({columns: {role: true}, where: eq(schema.user.email, 'aina@example.com')})).toEqual({role: 'staff'});
});
