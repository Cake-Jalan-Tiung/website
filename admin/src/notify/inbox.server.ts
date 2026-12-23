import {and, count, desc, eq, isNull} from 'drizzle-orm';
import {notifications} from '../db/schema';
import type {Context} from '../server/context.server';

/** The asker's newest notices, and how many are unread. */
export async function readInbox({db, actor}: Context, limit = 50) {
  const [rows, [unread]] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, actor.userId)).orderBy(desc(notifications.createdAt)).limit(limit),
    db.select({count: count()}).from(notifications).where(and(eq(notifications.userId, actor.userId), isNull(notifications.readAt))),
  ]);
  return {
    unread: unread?.count ?? 0,
    notices: rows.map(({id, title, body, href, createdAt, readAt}) => ({id, title, body, href, at: createdAt.getTime(), isRead: readAt !== null})),
  };
}

export async function countUnread({db, actor}: Context): Promise<number> {
  const [row] = await db.select({count: count()}).from(notifications).where(and(eq(notifications.userId, actor.userId), isNull(notifications.readAt)));
  return row?.count ?? 0;
}

/** Marks one notice read, or all of them. Only ever the asker's own. */
export async function markRead({db, actor, now}: Context, id: string | null): Promise<void> {
  await db.update(notifications).set({readAt: now}).where(and(eq(notifications.userId, actor.userId), isNull(notifications.readAt), id === null ? undefined : eq(notifications.id, id)));
}
