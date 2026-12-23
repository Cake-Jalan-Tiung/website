// Who is asking, read from the database on every request: a change of role or a closed sign-in counts at once.
import {env, waitUntil} from 'cloudflare:workers';
import {eq} from 'drizzle-orm';
import {createAuth} from '../auth/auth.server';
import {openDb} from '../db/db.server';
import {employees, user} from '../db/schema';
import {sendDueEmails} from '../notify/notify.server';
import type {Actor, Context} from './context.server';

export const auth = () => createAuth(env, waitUntil);

export async function readActor(headers: Headers): Promise<Actor | null> {
  const session = await auth().api.getSession({headers});
  if (!session) return null;
  const [row] = await openDb(env.DB)
    .select({userId: user.id, name: user.name, email: user.email, role: user.role, isActive: user.isActive, employeeId: employees.id})
    .from(user)
    .leftJoin(employees, eq(employees.userId, user.id))
    .where(eq(user.id, session.user.id));
  if (!row?.isActive) return null;
  const {isActive: _isActive, ...actor} = row;
  return actor;
}

export async function readContext(headers: Headers): Promise<Context | null> {
  const actor = await readActor(headers);
  return actor && {db: openDb(env.DB), actor, now: new Date()};
}

/** Sends the emails a change has just queued, once the person has their answer. The hourly job catches the rest. */
export function deliverLater(): void {
  waitUntil(sendDueEmails(openDb(env.DB), env, new Date()).catch((error: unknown) => console.error('Emails not sent', error)));
}
