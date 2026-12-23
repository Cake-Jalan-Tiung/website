// The company's own details, its outlets, and its leave policy.
import {asc, eq, max} from 'drizzle-orm';
import type {z} from 'zod';
import type {Db} from '../db/db.server';
import {company, leaveTypes, outlets} from '../db/schema';
import type {leaveTypeInput} from '../leave/input';
import {listTypes} from '../leave/leave.server';
import {audit, need, type Context} from '../server/context.server';
import {Refusal} from '../server/refusal';
import type {companyInput, outletInput} from './input';

export type Company = typeof company.$inferSelect;

export async function findCompany(db: Db): Promise<Company> {
  const row = await db.query.company.findFirst();
  if (!row) throw new Error('The company row is missing: migrations have not run');
  return row;
}

export const listOutlets = (db: Db) => db.select().from(outlets).orderBy(asc(outlets.name));

export async function readSettings(ctx: Context) {
  need(ctx, 'owner');
  const [details, places, types] = await Promise.all([findCompany(ctx.db), listOutlets(ctx.db), listTypes(ctx.db)]);
  return {company: details, outlets: places, leaveTypes: types};
}

export async function changeCompany(ctx: Context, input: z.infer<typeof companyInput>): Promise<void> {
  need(ctx, 'owner');
  await ctx.db.batch([ctx.db.update(company).set(input).where(eq(company.id, 1)), audit(ctx, 'Changed the company’s details')]);
}

export async function saveOutlet(ctx: Context, {id, ...outlet}: z.infer<typeof outletInput>): Promise<void> {
  need(ctx, 'owner');
  if ((outlet.lat === null) !== (outlet.lng === null)) throw new Refusal('Enter both parts of the location, or neither.');
  await ctx.db.batch([
    id ? ctx.db.update(outlets).set(outlet).where(eq(outlets.id, id)) : ctx.db.insert(outlets).values(outlet),
    audit(ctx, `${id ? 'Changed' : 'Added'} the outlet ${outlet.name}`),
  ]);
}

/** Changes a kind of leave, or adds one of the shop's own. What the law shapes, such as maternity's calendar days, stays as it is. */
export async function saveLeaveType(ctx: Context, {id, ...type}: z.infer<typeof leaveTypeInput>): Promise<void> {
  need(ctx, 'owner');
  const {db} = ctx;
  const [last] = await db.select({position: max(leaveTypes.position)}).from(leaveTypes);
  await db.batch([
    id ? db.update(leaveTypes).set(type).where(eq(leaveTypes.id, id)) : db.insert(leaveTypes).values({...type, id: crypto.randomUUID(), position: (last?.position ?? 0) + 1}),
    audit(ctx, `${id ? 'Changed' : 'Added'} the leave policy for ${type.name}`),
  ]);
}
