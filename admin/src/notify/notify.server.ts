// Notifications: a row per person, written with the change it is about, so neither exists without the
// other. The email goes out after the response; the hourly job sends whatever did not make it.
import {and, eq, inArray, lt, or, sql} from 'drizzle-orm';
import {APP_NAME} from '../app';
import {changed, type Db} from '../db/db.server';
import {notifications, user} from '../db/schema';
import {sendEmail, type EmailEnv} from './email.server';

export type NotifyEnv = EmailEnv & {SITE_URL: string};
export type Notice = {
  title: string;
  body?: string;
  /** A path in the app. */
  href: string;
  /** Also by email. The email says no more than the notice: never an amount of pay. */
  email: boolean;
};

const ATTEMPTS = 5;
/** A send still marked as going after this long died with its request. */
const STUCK_MS = 10 * 60_000;
const PER_RUN = 40;

/** The statement that tells `userIds`, for the batch the change is in; null when there is nobody to tell. */
export function noticeFor(db: Db, userIds: readonly string[], {title, body = '', href, email}: Notice, now: Date) {
  const to = [...new Set(userIds)];
  if (to.length === 0) return null;
  // D1 binds at most 100 values a statement, so the people travel as one JSON list.
  return db.insert(notifications).select(sql`
    SELECT lower(hex(randomblob(16))), value, ${title}, ${body}, ${href}, ${now.getTime()}, NULL, ${email ? 'due' : 'none'}, 0, NULL
    FROM json_each(${JSON.stringify(to)})`);
}

/** Users who decide on things: managers and owners who can sign in, `except` one. */
export async function deciders(db: Db, except?: string): Promise<string[]> {
  const rows = await db.select({id: user.id}).from(user).where(and(eq(user.isActive, true), inArray(user.role, ['manager', 'owner'])));
  return rows.map(({id}) => id).filter((id) => id !== except);
}

export async function sendDueEmails(db: Db, env: NotifyEnv, now: Date): Promise<void> {
  const owed = or(
    eq(notifications.email, 'due'),
    and(eq(notifications.email, 'failed'), lt(notifications.emailAttempts, ATTEMPTS)),
    and(eq(notifications.email, 'sending'), lt(notifications.emailAttempts, ATTEMPTS), lt(notifications.emailAt, new Date(now.getTime() - STUCK_MS))),
  );
  const rows = await db
    .select({notice: notifications, to: user.email, isActive: user.isActive})
    .from(notifications)
    .innerJoin(user, eq(user.id, notifications.userId))
    .where(owed)
    .orderBy(notifications.createdAt)
    .limit(PER_RUN);

  for (const {notice, to, isActive} of rows) {
    // Whoever changes the row first sends it: a request and the hourly job never both do.
    const claim = await db
      .update(notifications)
      .set({email: 'sending', emailAttempts: notice.emailAttempts + 1, emailAt: now})
      .where(and(eq(notifications.id, notice.id), eq(notifications.emailAttempts, notice.emailAttempts), eq(notifications.email, notice.email)));
    if (changed(claim) === 0) continue;
    let state: 'sent' | 'failed' | 'none' = 'none';
    if (isActive) {
      try {
        await sendEmail(env, to, {subject: notice.title, title: notice.title, body: notice.body || `Open ${APP_NAME} to see it.`, action: {label: 'Open', href: new URL(notice.href, env.SITE_URL).href}});
        state = 'sent';
      } catch (error) {
        console.error('Notification email not sent', notice.id, error);
        state = 'failed';
      }
    }
    await db.update(notifications).set({email: state}).where(eq(notifications.id, notice.id));
  }
}
