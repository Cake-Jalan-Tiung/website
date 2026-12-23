import {z} from 'zod';
import * as f from '../lib/fields';

export const eventInput = z
  .object({id: f.id.nullable(), title: f.required('what it is', 120), from: f.day, to: f.day, time: f.time.or(z.literal('')), place: f.text(120), note: f.text(600)})
  .refine((event) => event.to >= event.from, {path: ['to'], message: 'It ends before it starts'});
export const holidayInput = z.object({day: f.day, name: f.required('a name', 80), isTentative: z.boolean()});
export const spanInput = z.object({from: f.day, to: f.day}).refine((span) => span.to >= span.from);
