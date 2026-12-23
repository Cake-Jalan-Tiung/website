import {z} from 'zod';
import * as f from '../lib/fields';

export const companyInput = z.object({
  name: f.required('the name', 80),
  legalName: f.required('the registered name', 120),
  registrationNo: f.text(40),
  address: f.text(300),
  epfNo: f.digits(20),
  socsoNo: f.text(20),
  taxNo: z.string().transform((value) => value.replace(/^\s*E\s*/i, '')).pipe(f.digits(10)),
  payDay: z.number().int().min(1).max(7, 'Wages are due by the 7th of the next month'),
  breakMinutes: z.number().int().min(0).max(120),
  leaveRecordsFrom: z.number().int().min(2020).max(2100),
});
export const outletInput = z.object({
  id: f.id.nullable(),
  name: f.required('a name', 80),
  address: f.text(300),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
});
