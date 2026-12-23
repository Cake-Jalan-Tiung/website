// Every kind of line a payslip can carry, and what the law does with it. Which contribution a payment
// attracts is decided here and nowhere else.
//
// EPF: wages other than overtime (which covers rest-day and public-holiday work), travelling allowance
//   and reimbursements. SOCSO and EIS: all remuneration, overtime and leave pay included, other than
//   travelling allowance, special expenses and the annual bonus (Act 4, section 2(24), as PERKESO's
//   Lindung 24 Jam FAQ states it). PCB: LHDN's "normal" pay is fixed monthly pay; anything on top is
//   "additional"; exempt allowances stay out (specification 2026, sections D and E.9).

type Tax = 'normal' | 'additional' | 'exempt';
type Earning = {
  label: string;
  group: 'earning';
  epf: boolean;
  socso: boolean;
  tax: Tax;
  /** Part of the ordinary rate of pay when paid every month, so overtime is worked on it (Employment Act, sections 2 and 60I). */
  ordinary?: true;
  hint?: string;
};
type Other = {label: string; group: 'claim' | 'deduction'; hint?: string};

/** Lines the calculation writes itself. */
const COMPUTED = {
  basic: {label: 'Basic pay', group: 'earning', epf: true, socso: true, tax: 'normal'},
  hours: {label: 'Hours worked', group: 'earning', epf: true, socso: true, tax: 'normal'},
  paid_leave: {label: 'Paid leave', group: 'earning', epf: true, socso: true, tax: 'normal'},
  holiday_pay: {label: 'Public holiday pay', group: 'earning', epf: true, socso: true, tax: 'normal'},
  unpaid_leave: {label: 'Unpaid leave', group: 'earning', epf: true, socso: true, tax: 'normal'},
  overtime: {label: 'Overtime', group: 'earning', epf: false, socso: true, tax: 'additional'},
  rest_day: {label: 'Rest day work', group: 'earning', epf: false, socso: true, tax: 'additional'},
  holiday_work: {label: 'Public holiday work', group: 'earning', epf: false, socso: true, tax: 'additional'},
} as const satisfies Record<string, Earning>;

/** Lines a person adds, to one payroll or to every month. */
const ADDED = {
  allowance: {label: 'Allowance', group: 'earning', epf: true, socso: true, tax: 'normal', ordinary: true, hint: 'Taxed, with EPF and SOCSO'},
  meal_allowance: {label: 'Meal allowance', group: 'earning', epf: true, socso: true, tax: 'exempt', ordinary: true, hint: 'Same rate for all staff: not taxed'},
  travel_allowance: {label: 'Travel allowance', group: 'earning', epf: false, socso: false, tax: 'exempt', hint: 'For official duties, up to RM6,000 a year: not taxed'},
  commission: {label: 'Commission', group: 'earning', epf: true, socso: true, tax: 'additional'},
  bonus: {label: 'Bonus', group: 'earning', epf: true, socso: false, tax: 'additional', hint: 'With EPF, without SOCSO'},
  arrears: {label: 'Back pay', group: 'earning', epf: true, socso: true, tax: 'additional'},
  leave_payout: {label: 'Unused leave paid out', group: 'earning', epf: true, socso: true, tax: 'additional'},
  claim: {label: 'Expense claim', group: 'claim', hint: 'Pays back money spent: not wages'},
  advance: {label: 'Salary advance', group: 'deduction'},
  loan: {label: 'Loan repayment', group: 'deduction'},
  zakat: {label: 'Zakat', group: 'deduction', hint: 'Taken off the month’s PCB'},
  cp38: {label: 'CP38 tax instalment', group: 'deduction', hint: 'Only on LHDN’s written order'},
  other_deduction: {label: 'Other deduction', group: 'deduction'},
} as const satisfies Record<string, Earning | Other>;

export type AddedKind = keyof typeof ADDED;
export type ItemKind = AddedKind | keyof typeof COMPUTED;

const ALL: Record<ItemKind, Earning | Other> = {...COMPUTED, ...ADDED};
export const itemRule = (kind: ItemKind): Earning | Other => ALL[kind];
export const isAddedKind = (value: string): value is AddedKind => Object.hasOwn(ADDED, value);
export const ADDED_KINDS = Object.keys(ADDED).filter(isAddedKind);
