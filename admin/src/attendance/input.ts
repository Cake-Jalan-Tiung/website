import {z} from 'zod';
import * as f from '../lib/fields';

/** Where the phone says it is; null when it wouldn't. */
export const positionInput = z.object({lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180)}).nullable();
export const shiftInput = z.object({
  id: f.id.nullable(),
  employeeId: f.id,
  day: f.day,
  from: f.time,
  /** At or before `from` means the next morning; null leaves the shift running. */
  to: f.time.nullable(),
  breakMinutes: z.number().int().min(0).max(240),
  note: f.required('why, so it’s clear later', 200),
});
export const overtimeInput = z.object({employeeId: f.id, day: f.day, minutes: z.number().int().min(0).max(24 * 60)});
export const timesheetInput = z.object({employeeId: f.id, month: f.month});
