import {z} from 'zod';
import * as f from '../lib/fields';
import {isAddedKind} from './items';

export const payrollItemInput = z.object({payrollId: f.id, employeeId: f.id, kind: z.string().refine(isAddedKind, 'Pick what it is'), label: f.text(80), amount: f.sen.min(1, 'Enter an amount')});
/** The totals the owner was looking at, so nothing that changed since is finalised unseen. */
export const finaliseInput = z.object({id: f.id, net: z.number().int(), cost: z.number().int()});
export const payOnInput = z.object({id: f.id, payOn: f.day});
