// The admin's tables. Money is integer sen, days are the shop's calendar days as YYYY-MM-DD,
// leave is counted in half days, and instants are epoch milliseconds.
import {sql} from 'drizzle-orm';
import {index, integer, primaryKey, real, sqliteTable, text, uniqueIndex, type AnySQLiteColumn} from 'drizzle-orm/sqlite-core';
import type {Payslip} from '../payroll/calculate';
import {user} from './auth-schema';

export * from './auth-schema';

const id = () => text('id').primaryKey().$defaultFn(() => crypto.randomUUID());
const at = (name: string) => integer(name, {mode: 'timestamp_ms'});
const createdAt = () => at('created_at').notNull().$defaultFn(() => new Date());
const flag = (name: string) => integer(name, {mode: 'boolean'});
const actor = (name: string) => text(name).references(() => user.id);
const employee = () => text('employee_id').notNull().references((): AnySQLiteColumn => employees.id);

/** One row: the employer as statutory bodies and payslips know it, and the shop's own rules. */
export const company = sqliteTable('company', {
  id: integer('id').primaryKey(),
  name: text('name').notNull(),
  legalName: text('legal_name').notNull(),
  registrationNo: text('registration_no').notNull().default(''),
  address: text('address').notNull().default(''),
  epfNo: text('epf_no').notNull().default(''),
  socsoNo: text('socso_no').notNull().default(''),
  /** LHDN's employer number, digits only. */
  taxNo: text('tax_no').notNull().default(''),
  /** The day of the following month wages are paid. By the seventh, by law (Employment Act, section 19). */
  payDay: integer('pay_day').notNull().default(5),
  /** The unpaid break taken off a shift past five hours. */
  breakMinutes: integer('break_minutes').notNull().default(60),
  /** The first year whose leave is recorded here. */
  leaveRecordsFrom: integer('leave_records_from').notNull(),
});

export const outlets = sqliteTable('outlets', {
  id: id(),
  name: text('name').notNull(),
  address: text('address').notNull().default(''),
  /** Where clock-ins are measured from; null until someone sets the pin. */
  lat: real('lat'),
  lng: real('lng'),
});

export const employees = sqliteTable('employees', {
  id: id(),
  userId: text('user_id').unique().references(() => user.id),
  code: text('code').notNull().unique(),
  fullName: text('full_name').notNull(),
  preferredName: text('preferred_name').notNull().default(''),
  email: text('email').notNull().unique(),
  phone: text('phone').notNull().default(''),
  address: text('address').notNull().default(''),
  emergencyName: text('emergency_name').notNull().default(''),
  emergencyPhone: text('emergency_phone').notNull().default(''),
  dateOfBirth: text('date_of_birth').notNull(),
  status: text('status', {enum: ['citizen', 'resident', 'foreign']}).notNull(),
  /** MyKad number for citizens and residents, digits only; passport number for foreign staff. */
  identityNo: text('identity_no').notNull().default(''),
  passportCountry: text('passport_country').notNull().default(''),

  position: text('position').notNull(),
  outletId: text('outlet_id').references(() => outlets.id),
  employment: text('employment', {enum: ['full_time', 'part_time', 'contract', 'intern']}).notNull(),
  joinedOn: text('joined_on').notNull(),
  leftOn: text('left_on'),
  workDays: text('work_days', {mode: 'json'}).$type<number[]>().notNull(),
  restDay: integer('rest_day').notNull(),
  hoursPerDay: real('hours_per_day').notNull().default(8),

  bankName: text('bank_name').notNull().default(''),
  bankAccount: text('bank_account').notNull().default(''),
  epfNo: text('epf_no').notNull().default(''),
  socsoNo: text('socso_no').notNull().default(''),
  /** LHDN's income tax number, digits only. */
  taxNo: text('tax_no').notNull().default(''),
  hasEpf: flag('has_epf').notNull().default(true),
  hasEis: flag('has_eis').notNull().default(true),
  socso: text('socso', {enum: ['auto', 'first', 'second', 'none']}).notNull().default('auto'),
  isTaxResident: flag('is_tax_resident').notNull().default(true),
  taxCategory: integer('tax_category').$type<1 | 2 | 3>().notNull().default(1),
  taxChildren: integer('tax_children').notNull().default(0),
  isDisabled: flag('is_disabled').notNull().default(false),
  hasDisabledSpouse: flag('has_disabled_spouse').notNull().default(false),
  createdAt: createdAt(),
});

/** What someone is paid, from the first of a month. The newest row that has started is the one in force. */
export const payRates = sqliteTable('pay_rates', {
  id: id(),
  employeeId: employee(),
  from: text('from_day').notNull(),
  basis: text('basis', {enum: ['monthly', 'hourly']}).notNull(),
  amount: integer('amount').notNull(),
  note: text('note').notNull().default(''),
  createdBy: actor('created_by'),
  createdAt: createdAt(),
}, (table) => [uniqueIndex('pay_rates_from').on(table.employeeId, table.from)]);

/** Allowances and deductions that repeat every month between two months. */
export const monthlyItems = sqliteTable('monthly_items', {
  id: id(),
  employeeId: employee(),
  kind: text('kind').notNull(),
  label: text('label').notNull(),
  amount: integer('amount').notNull(),
  fromMonth: text('from_month').notNull(),
  toMonth: text('to_month'),
}, (table) => [index('monthly_items_employee').on(table.employeeId)]);

/** Pay and PCB earlier in the year from a previous employer (form TP3), or from before this app. */
export const taxOpenings = sqliteTable('tax_openings', {
  employeeId: employee(),
  year: integer('year').notNull(),
  pay: integer('pay').notNull(),
  epf: integer('epf').notNull(),
  pcb: integer('pcb').notNull(),
  zakat: integer('zakat').notNull(),
  reliefs: integer('reliefs').notNull(),
}, (table) => [primaryKey({columns: [table.employeeId, table.year]})]);

/** Reliefs claimed through payroll (form TP1), in the month they were claimed. */
export const taxReliefs = sqliteTable('tax_reliefs', {
  id: id(),
  employeeId: employee(),
  month: text('month').notNull(),
  relief: text('relief').notNull(),
  amount: integer('amount').notNull(),
}, (table) => [index('tax_reliefs_employee').on(table.employeeId, table.month)]);

export const shifts = sqliteTable('shifts', {
  id: id(),
  employeeId: employee(),
  /** The day the shift began, at the shop. */
  day: text('day').notNull(),
  clockIn: at('clock_in').notNull(),
  clockOut: at('clock_out'),
  breakMinutes: integer('break_minutes').notNull(),
  outletId: text('outlet_id').references(() => outlets.id),
  /** Metres from the outlet; null when the phone gave no location or the outlet has no pin. */
  inDistance: integer('in_distance'),
  outDistance: integer('out_distance'),
  /** Set when a manager entered or changed the times. */
  editedBy: actor('edited_by'),
  note: text('note').notNull().default(''),
  /** When someone was reminded that it is still open. */
  remindedAt: at('reminded_at'),
}, (table) => [
  index('shifts_day').on(table.day),
  index('shifts_employee').on(table.employeeId, table.day),
  // One shift at a time: two taps on Clock in make one shift.
  uniqueIndex('shifts_open').on(table.employeeId).where(sql`clock_out IS NULL`),
]);

/** A manager's word on a day's overtime; 0 minutes is a no. */
export const overtimeDecisions = sqliteTable('overtime_decisions', {
  employeeId: employee(),
  day: text('day').notNull(),
  minutes: integer('minutes').notNull(),
  decidedBy: actor('decided_by'),
  decidedAt: at('decided_at').notNull(),
}, (table) => [primaryKey({columns: [table.employeeId, table.day]})]);

export const leaveTypes = sqliteTable('leave_types', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  isPaid: flag('is_paid').notNull(),
  tiers: text('tiers', {mode: 'json'}).$type<[number, number, number] | null>(),
  isEarnedMonthly: flag('is_earned_monthly').notNull().default(false),
  carriesOver: flag('carries_over').notNull().default(false),
  countsCalendarDays: flag('counts_calendar_days').notNull().default(false),
  minServiceMonths: integer('min_service_months').notNull().default(0),
  needsPaper: flag('needs_paper').notNull().default(false),
  /** What staff read when they pick it. */
  hint: text('hint').notNull().default(''),
  position: integer('position').notNull(),
});

export const leaveRequests = sqliteTable('leave_requests', {
  id: id(),
  employeeId: employee(),
  typeId: text('type_id').notNull().references(() => leaveTypes.id),
  from: text('from_day').notNull(),
  to: text('to_day').notNull(),
  part: text('part', {enum: ['full', 'am', 'pm']}).notNull(),
  halves: integer('halves').notNull(),
  reason: text('reason').notNull().default(''),
  /** The paper's key in the FILES bucket, and the name it was sent with. */
  paperKey: text('paper_key'),
  paperName: text('paper_name'),
  state: text('state', {enum: ['pending', 'approved', 'declined', 'cancelled']}).notNull().default('pending'),
  decidedBy: actor('decided_by'),
  decidedAt: at('decided_at'),
  decisionNote: text('decision_note').notNull().default(''),
  createdAt: createdAt(),
}, (table) => [index('leave_requests_state').on(table.state), index('leave_requests_employee').on(table.employeeId)]);

/** Each day a pending or approved request uses. Rows go when it is declined or cancelled. */
export const leaveDays = sqliteTable('leave_days', {
  requestId: text('request_id').notNull().references(() => leaveRequests.id, {onDelete: 'cascade'}),
  employeeId: employee(),
  day: text('day').notNull(),
  halves: integer('halves').notNull(),
}, (table) => [
  // Nobody is away twice on one day.
  primaryKey({columns: [table.employeeId, table.day]}),
  index('leave_days_day').on(table.day),
  index('leave_days_request').on(table.requestId),
]);

/** Days added to or taken from a year's balance by hand, always with a reason. */
export const leaveAdjustments = sqliteTable('leave_adjustments', {
  id: id(),
  employeeId: employee(),
  typeId: text('type_id').notNull().references(() => leaveTypes.id),
  year: integer('year').notNull(),
  halves: integer('halves').notNull(),
  reason: text('reason').notNull(),
  createdBy: actor('created_by'),
  createdAt: createdAt(),
}, (table) => [index('leave_adjustments_employee').on(table.employeeId, table.year)]);

export const holidays = sqliteTable('holidays', {
  day: text('day').primaryKey(),
  name: text('name').notNull(),
  /** The government may still move it: it follows the moon. */
  isTentative: flag('is_tentative').notNull().default(false),
});

export const events = sqliteTable('events', {
  id: id(),
  title: text('title').notNull(),
  from: text('from_day').notNull(),
  to: text('to_day').notNull(),
  /** "15:00", or empty for the whole day. */
  time: text('time').notNull().default(''),
  place: text('place').notNull().default(''),
  note: text('note').notNull().default(''),
  createdBy: actor('created_by'),
  createdAt: createdAt(),
}, (table) => [index('events_from').on(table.from)]);

export const payrolls = sqliteTable('payrolls', {
  id: id(),
  month: text('month').notNull().unique(),
  state: text('state', {enum: ['draft', 'final']}).notNull().default('draft'),
  payOn: text('pay_on').notNull(),
  createdAt: createdAt(),
  finalisedBy: actor('finalised_by'),
  finalisedAt: at('finalised_at'),
});

/** Who a payslip was for, as things stood when it was worked out. */
export type PayslipPerson = {
  code: string; fullName: string; position: string; identityNo: string; passportCountry: string; isForeign: boolean;
  bankName: string; bankAccount: string; epfNo: string; socsoNo: string; taxNo: string;
};

/** Written when a payroll is made final. A draft has none: it is worked out afresh whenever it is looked at. */
export const payslips = sqliteTable('payslips', {
  id: id(),
  payrollId: text('payroll_id').notNull().references(() => payrolls.id, {onDelete: 'cascade'}),
  employeeId: employee(),
  person: text('person', {mode: 'json'}).$type<PayslipPerson>().notNull(),
  slip: text('slip', {mode: 'json'}).$type<Payslip>().notNull(),
}, (table) => [uniqueIndex('payslips_person').on(table.payrollId, table.employeeId)]);

/** Lines added to one payroll by hand. */
export const payrollItems = sqliteTable('payroll_items', {
  id: id(),
  payrollId: text('payroll_id').notNull().references(() => payrolls.id, {onDelete: 'cascade'}),
  employeeId: employee(),
  kind: text('kind').notNull(),
  label: text('label').notNull(),
  amount: integer('amount').notNull(),
}, (table) => [index('payroll_items_payroll').on(table.payrollId)]);

export const notifications = sqliteTable('notifications', {
  id: id(),
  userId: text('user_id').notNull().references(() => user.id, {onDelete: 'cascade'}),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  href: text('href').notNull(),
  createdAt: createdAt(),
  readAt: at('read_at'),
  email: text('email', {enum: ['none', 'due', 'sending', 'sent', 'failed']}).notNull(),
  emailAttempts: integer('email_attempts').notNull().default(0),
  emailAt: at('email_at'),
}, (table) => [index('notifications_user').on(table.userId, table.createdAt), index('notifications_email').on(table.email)]);

/** Who changed what. Written with the change itself, and never edited. */
export const auditLog = sqliteTable('audit_log', {
  id: integer('id').primaryKey({autoIncrement: true}),
  at: at('at').notNull().$defaultFn(() => new Date()),
  actorId: actor('actor_id'),
  action: text('action').notNull(),
  /** The person it was about, when it was about one. */
  employeeId: text('employee_id').references(() => employees.id),
}, (table) => [index('audit_log_at').on(table.at)]);
