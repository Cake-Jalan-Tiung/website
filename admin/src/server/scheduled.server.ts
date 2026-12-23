// The hourly job: emails that did not go out with the change that caused them, and forgotten shifts.
import {remindOpenShifts} from '../attendance/attendance.server';
import {openDb} from '../db/db.server';
import {sendDueEmails, type NotifyEnv} from '../notify/notify.server';

export async function runScheduled(env: NotifyEnv & {DB: D1Database}, now = new Date()): Promise<void> {
  const db = openDb(env.DB);
  await remindOpenShifts(db, now);
  await sendDueEmails(db, env, now);
}
