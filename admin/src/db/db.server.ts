import {drizzle, type DrizzleD1Database} from 'drizzle-orm/d1';
import * as schema from './schema';

export type Db = DrizzleD1Database<typeof schema>;
export const openDb = (binding: D1Database): Db => drizzle(binding, {schema});

/** Rows a statement changed, for guarded updates: `UPDATE … WHERE state = 'pending'` that found nothing changed nothing. */
export const changed = (result: D1Result): number => result.meta.changes;
