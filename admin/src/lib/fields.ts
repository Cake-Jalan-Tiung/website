// The shapes people type into forms, checked the same way on the page and on the server.
import {z} from 'zod';
import {isDay, isMonth} from './dates';

export const text = (max = 200) => z.string().trim().max(max);
export const required = (what: string, max = 200) => z.string().trim().min(1, `Enter ${what}`).max(max);
export const day = z.string().refine(isDay, 'Enter a date');
export const month = z.string().refine(isMonth, 'Pick a month');
export const year = z.number().int().min(2020).max(2100);
export const id = z.string().min(1).max(64);
export const email = z.string().trim().toLowerCase().pipe(z.email('Enter an email address'));
/** Numbers people write with spaces and dashes: kept as the digits alone. */
export const digits = (max: number) => z.string().transform((value) => value.replace(/[\s-]/g, '')).pipe(z.string().regex(/^\d*$/, 'Digits only').max(max));
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time');
/** An amount in sen, up to a million ringgit: past that it is a slip of the finger. */
export const sen = z.number().int().min(0).max(1_000_000_00);
export const weekday = z.number().int().min(0).max(6);

/** The first thing wrong with a form, in words. */
export const firstProblem = (error: z.ZodError): string => error.issues[0]?.message ?? 'Check what you entered.';
