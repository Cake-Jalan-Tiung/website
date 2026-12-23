// What every service works with: the database, who is asking, and when. Services take it as their first
// argument and check the asker themselves, so no route can forget to.
import {atLeast, type Role} from '../auth/roles';
import type {Db} from '../db/db.server';
import {auditLog} from '../db/schema';
import {Refusal} from './refusal';

export type Actor = {userId: string; name: string; email: string; role: Role; employeeId: string | null};
export type Context = {db: Db; actor: Actor; now: Date};

/** Stops anyone below `role`. The message is for a person who followed an old link, not a hint to an attacker. */
export function need({actor}: Pick<Context, 'actor'>, role: Role): void {
  if (!atLeast(actor.role, role)) throw new Refusal('You don’t have access to this.', 403);
}

/** The asker's own staff record. Owners need not have one. */
export function ownRecord({actor}: Pick<Context, 'actor'>): string {
  if (!actor.employeeId) throw new Refusal('Your sign-in has no staff record yet. An owner can add one under People.');
  return actor.employeeId;
}

/** The person's own record, or anyone's for `role` and above. */
export function needSelfOr(ctx: Pick<Context, 'actor'>, employeeId: string, role: Role): void {
  if (ctx.actor.employeeId !== employeeId) need(ctx, role);
}

/** Nobody approves their own leave, hours or overtime; an owner answers to no one, so may. */
export function needNotSelf({actor}: Pick<Context, 'actor'>, employeeId: string): void {
  if (actor.role !== 'owner' && actor.employeeId === employeeId) throw new Refusal('Someone else has to decide on your own record.', 403);
}

/** The audit line for a change, to go in the same batch as the change. */
export const audit = ({db, actor, now}: Context, action: string, employeeId: string | null = null) => db.insert(auditLog).values({at: now, actorId: actor.userId, action, employeeId});
