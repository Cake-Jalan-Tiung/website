import {z} from 'zod';
import {ROLES} from '../auth/roles';
import * as f from '../lib/fields';
import {isAddedKind} from '../payroll/items';
import {isReliefId} from '../payroll/statutory/pcb';

export const STATUSES = ['citizen', 'resident', 'foreign'] as const;
export const EMPLOYMENTS = ['full_time', 'part_time', 'contract', 'intern'] as const;

/** What a person may keep up to date themselves. Everything an employer has to stand behind is the owner's to change. */
export const contactInput = z.object({
  preferredName: f.text(60),
  phone: f.text(30),
  address: f.text(400),
  emergencyName: f.text(120),
  emergencyPhone: f.text(30),
});
export type ContactInput = z.infer<typeof contactInput>;

export const personInput = contactInput
  .extend({
    fullName: f.required('their full name, as on their IC', 120),
    email: f.email,
    dateOfBirth: f.day,
    status: z.enum(STATUSES),
    identityNo: z.string().transform((value) => value.replace(/[\s-]/g, '').toUpperCase()).pipe(z.string().max(20)),
    passportCountry: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/, 'Two letters, such as ID or BD'),
    position: f.required('their job', 80),
    outletId: f.id.nullable(),
    employment: z.enum(EMPLOYMENTS),
    joinedOn: f.day,
    workDays: z.array(f.weekday).min(1, 'Pick at least one working day').max(6, 'Everyone has a rest day each week').transform((days) => [...new Set(days)].sort((a, b) => a - b)),
    restDay: f.weekday,
    hoursPerDay: z.number().min(1).max(8, 'A normal day is at most 8 hours'),
    bankName: f.text(80),
    bankAccount: f.digits(24),
    epfNo: f.digits(20),
    socsoNo: f.text(20),
    taxNo: z.string().transform((value) => value.replace(/^\s*(IG|SG|OG)/i, '')).pipe(f.digits(11)),
    hasEpf: z.boolean(),
    hasEis: z.boolean(),
    socso: z.enum(['auto', 'first', 'second', 'none']),
    isTaxResident: z.boolean(),
    taxCategory: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    taxChildren: z.number().int().min(0).max(40),
    isDisabled: z.boolean(),
    hasDisabledSpouse: z.boolean(),
    role: z.enum(ROLES),
  })
  .superRefine((person, issue) => {
    if (person.workDays.includes(person.restDay)) issue.addIssue({code: 'custom', path: ['restDay'], message: 'The rest day can’t also be a working day'});
    if (person.status !== 'foreign' && person.identityNo && !/^\d{12}$/.test(person.identityNo)) issue.addIssue({code: 'custom', path: ['identityNo'], message: 'An IC number has 12 digits'});
    if (person.dateOfBirth >= person.joinedOn) issue.addIssue({code: 'custom', path: ['dateOfBirth'], message: 'Check the date of birth: it is after they joined'});
  });
export type PersonInput = z.infer<typeof personInput>;

export const payInput = z.object({basis: z.enum(['monthly', 'hourly']), amount: f.sen.min(1, 'Enter their pay')});
export const newPersonInput = z.object({person: personInput, pay: payInput});
export const payChangeInput = payInput.extend({employeeId: f.id, fromMonth: f.month, note: f.text(200)});

export const monthlyItemInput = z
  .object({employeeId: f.id, kind: z.string().refine(isAddedKind, 'Pick what it is'), label: f.text(80), amount: f.sen.min(1, 'Enter an amount'), fromMonth: f.month, toMonth: f.month.nullable()})
  .refine((item) => item.toMonth === null || item.toMonth >= item.fromMonth, {path: ['toMonth'], message: 'It ends before it starts'});

export const taxOpeningInput = z.object({employeeId: f.id, year: z.number().int().min(2020).max(2100), pay: f.sen, epf: f.sen, pcb: f.sen, zakat: f.sen, reliefs: f.sen});
export const taxReliefInput = z.object({employeeId: f.id, month: f.month, relief: z.string().refine(isReliefId, 'Pick a relief'), amount: f.sen.min(1, 'Enter an amount')});
export const leavingInput = z.object({employeeId: f.id, leftOn: f.day.nullable()});
