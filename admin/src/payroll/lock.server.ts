// A final payroll is a record of what was paid. Nothing it was worked out from changes until an owner reopens it.
import {and, desc, eq} from 'drizzle-orm';
import type {Db} from '../db/db.server';
import {payrolls} from '../db/schema';
import {addMonths, formatMonth, type Month} from '../lib/dates';
import {Refusal} from '../server/refusal';

export async function isFinal(db: Db, month: Month): Promise<boolean> {
  return (await db.query.payrolls.findFirst({columns: {id: true}, where: and(eq(payrolls.month, month), eq(payrolls.state, 'final'))})) !== undefined;
}

export async function refuseIfFinal(db: Db, month: Month): Promise<void> {
  if (await isFinal(db, month)) throw new Refusal(`${formatMonth(month)}’s payroll is final. An owner can reopen it first.`);
}

/** The first month from `month` on that can still change. Months are finalised in order, so it follows the last final one. */
export async function firstOpenMonth(db: Db, month: Month): Promise<Month> {
  const last = await db.query.payrolls.findFirst({columns: {month: true}, where: eq(payrolls.state, 'final'), orderBy: desc(payrolls.month)});
  return last && last.month >= month ? addMonths(last.month, 1) : month;
}
