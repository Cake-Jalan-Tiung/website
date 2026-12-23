import {z} from 'zod';
import * as f from '../lib/fields';

export const leaveInput = z
  .object({typeId: f.id, from: f.day, to: f.day, part: z.enum(['full', 'am', 'pm']), reason: f.text(400)})
  .refine((leave) => leave.to >= leave.from, {path: ['to'], message: 'It ends before it starts'})
  .refine((leave) => leave.part === 'full' || leave.from === leave.to, {path: ['part'], message: 'Half a day is for one day only'});
export type LeaveInput = z.infer<typeof leaveInput>;
export const decisionInput = z.object({id: f.id, isApproved: z.boolean(), note: f.text(400)});
export const adjustmentInput = z.object({
  employeeId: f.id,
  typeId: f.id,
  year: z.number().int().min(2020).max(2100),
  halves: z.number().int().min(-400).max(400).refine((halves) => halves !== 0, 'Enter how many days'),
  reason: f.required('why, so it’s clear later', 200),
});
export const leaveTypeInput = z.object({
  id: f.id.nullable(),
  name: f.required('a name', 60),
  isPaid: z.boolean(),
  tiers: z.tuple([z.number().min(0).max(366), z.number().min(0).max(366), z.number().min(0).max(366)]).nullable(),
  isEarnedMonthly: z.boolean(),
  carriesOver: z.boolean(),
  needsPaper: z.boolean(),
  hint: f.text(200),
});

/** The papers a request can carry, told apart by their first bytes: a file's name and type are only claims. */
export const PAPER_MAX_BYTES = 10 * 1024 * 1024;
export function paperType(bytes: Uint8Array): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  const starts = (...signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
  if (starts(0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  return null;
}
