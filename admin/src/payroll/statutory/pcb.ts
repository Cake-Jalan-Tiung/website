// PCB, the monthly tax deduction, by LHDN's "Specification for MTD Calculations Using Computerized
// Calculation" 2026 (updated 1 January 2026), sections D(a), D(b)1 and D(b)2. Letters are LHDN's own.
// pcb.test.ts works LHDN's published example, January to April, to the sen.
// Not covered, as the shop has none: Returning Expert Programme, Specified Region and C-suite rates.
import type {Sen} from '../../lib/money';

/** LHDN's categories: 1 single; 2 married, spouse not working; 3 married, spouse working, or widowed, divorced or single with an adopted child. */
export type TaxCategory = 1 | 2 | 3;

type Bracket = {from: Sen; rate: number; tax: Sen; taxCategory2: Sen};
type TaxYear = {
  year: number;
  brackets: readonly Bracket[];
  individual: Sen;
  spouse: Sen;
  child: Sen;
  disabled: Sen;
  disabledSpouse: Sen;
  /** Relief for EPF in a year (K). */
  epfLimit: Sen;
  nonResidentRate: number;
};

const bracket = (from: number, rate: number, tax: number, taxCategory2 = tax): Bracket => ({from: from * 100, rate, tax: tax * 100, taxCategory2: taxCategory2 * 100});

/**
 * One entry per tax year, newest last. When LHDN publishes a year's specification, add its
 * entry here from the document; until then that year is worked on the newest one and marked provisional.
 */
const TAX_YEARS: readonly TaxYear[] = [
  {
    year: 2026,
    // Table 1: M, R, B for categories 1 and 3, B for category 2.
    brackets: [
      bracket(5_000, 1, -400, -800),
      bracket(20_000, 3, -250, -650),
      bracket(35_000, 6, 600),
      bracket(50_000, 11, 1_500),
      bracket(70_000, 19, 3_700),
      bracket(100_000, 25, 9_400),
      bracket(400_000, 26, 84_400),
      bracket(600_000, 28, 136_400),
      bracket(2_000_000, 30, 528_400),
    ],
    individual: 9_000_00,
    spouse: 4_000_00,
    child: 2_000_00,
    disabled: 7_000_00,
    disabledSpouse: 6_000_00,
    epfLimit: 4_000_00,
    nonResidentRate: 30,
  },
];

/** The specification a year's PCB is worked on. `isProvisional`: LHDN's own for that year is not in this app yet. */
export function taxYear(year: number): TaxYear & {isProvisional: boolean} {
  const known = TAX_YEARS.findLast((entry) => entry.year <= year);
  if (!known) throw new Error(`No PCB specification for ${year}`);
  return {...known, isProvisional: known.year !== year};
}

export type TaxProfile = {
  isResident: boolean;
  category: TaxCategory;
  /** LHDN's C: a child over 18 in higher education or a disabled child counts as 4, both as 8. */
  children: number;
  isDisabled: boolean;
  hasDisabledSpouse: boolean;
};

/** Earlier months of the year, with those at a previous employer (form TP3). */
export type YearToDate = {pay: Sen; epf: Sen; pcb: Sen; zakat: Sen; reliefs: Sen};
export const NOTHING_YET: YearToDate = {pay: 0, epf: 0, pcb: 0, zakat: 0, reliefs: 0};

export type MonthPay = {
  /** 1 is January. */
  month: number;
  /** Y1, K1: normal remuneration, and the EPF on it. */
  normal: Sen;
  normalEpf: Sen;
  /** Yt, Kt: bonus and other one-off pay, and the EPF on it. */
  additional: Sen;
  additionalEpf: Sen;
  /** LP1: reliefs claimed this month on form TP1. */
  reliefs: Sen;
  zakat: Sen;
};

/** "Calculations is limited to two decimal points only and omit the subsequent figures" (E.1). */
const cut = Math.trunc;
/** Rounded up to the next five sen (E.2). */
const upToFive = (sen: Sen): Sen => Math.ceil(sen / 5) * 5;
/** Less than ten ringgit is not deducted (E.3). */
const worthDeducting = (sen: Sen): Sen => (sen < 10_00 ? 0 : sen);

function taxOn(p: Sen, year: TaxYear, category: TaxCategory): Sen {
  const at = year.brackets.findLast((entry) => p > entry.from);
  if (!at) return 0;
  return cut(((p - at.from) * at.rate) / 100) + (category === 2 ? at.taxCategory2 : at.tax);
}

export function pcb(profile: TaxProfile, soFar: YearToDate, pay: MonthPay, inYear: number): Sen {
  const year = taxYear(inYear);
  if (!profile.isResident) return upToFive(cut(((pay.normal + pay.additional) * year.nonResidentRate) / 100));

  const n = 12 - pay.month;
  const K = Math.min(soFar.epf, year.epfLimit);
  const K1 = Math.min(pay.normalEpf, year.epfLimit - K);
  const Kt = Math.min(pay.additionalEpf, year.epfLimit - K - K1);
  const reliefs =
    year.individual +
    (profile.category === 2 ? year.spouse : 0) +
    (profile.isDisabled ? year.disabled : 0) +
    (profile.hasDisabledSpouse ? year.disabledSpouse : 0) +
    (profile.category === 1 ? 0 : year.child * profile.children) +
    soFar.reliefs +
    pay.reliefs;

  /** P: the year's chargeable income, seen from this month, with or without this month's additional pay. */
  const chargeable = (withAdditional: boolean): Sen => {
    const kt = withAdditional ? Kt : 0;
    const K2 = n === 0 ? 0 : Math.min(cut((year.epfLimit - K - K1 - kt) / n), K1);
    return soFar.pay - K + (pay.normal - K1) + (pay.normal - K2) * n + (withAdditional ? pay.additional - kt : 0) - reliefs;
  };

  // Step 1: the month's PCB on normal pay. Tax cannot be below nothing once rebates are taken.
  const taxWithout = Math.max(0, taxOn(chargeable(false), year, profile.category));
  const current = Math.max(0, cut((taxWithout - soFar.zakat - soFar.pcb) / (n + 1)));
  const net = worthDeducting(current) - pay.zakat;
  if (pay.additional <= 0) return upToFive(Math.max(0, net));

  // Steps 2 to 5: the year's tax with the additional pay, less what the year is already set to pay.
  // The zakat already paid counts towards it, as in LHDN's worked example (Step 4: 2,011.50 − [1,284.00 + 0.00]).
  const taxWith = Math.max(0, taxOn(chargeable(true), year, profile.category));
  const setToPay = soFar.pcb + current * (n + 1) + soFar.zakat;
  return upToFive(Math.max(0, net + worthDeducting(taxWith - setToPay)));
}

/** Optional reliefs an employee can claim through payroll on form TP1, with each year's limit (E.14.ii, 2026). */
export const RELIEFS = [
  {id: 'parents_medical', label: 'Medical, special needs and carer costs for parents or grandparents', limit: 8_000_00},
  {id: 'support_equipment', label: 'Basic supporting equipment for a disabled person', limit: 6_000_00},
  {id: 'education_self', label: 'Higher education fees (self)', limit: 7_000_00},
  {id: 'tourism_culture', label: 'Entrance to tourist attractions and cultural programmes', limit: 1_000_00},
  {id: 'medical', label: 'Medical costs, serious disease, vaccination and check-ups', limit: 10_000_00},
  {id: 'sspn', label: 'Net deposit in SSPN', limit: 8_000_00},
  {id: 'alimony', label: 'Alimony to a former wife', limit: 4_000_00},
  {id: 'life_insurance', label: 'Life insurance, takaful or voluntary EPF', limit: 3_000_00},
  {id: 'prs', label: 'Private Retirement Scheme and deferred annuity', limit: 3_000_00},
  {id: 'education_medical_insurance', label: 'Education and medical insurance', limit: 4_000_00},
  {id: 'socso', label: 'SOCSO contributions', limit: 350_00},
  {id: 'lifestyle', label: 'Lifestyle: books, computer, phone, internet, courses', limit: 2_500_00},
  {id: 'breastfeeding', label: 'Breastfeeding equipment', limit: 1_000_00},
  {id: 'childcare', label: 'Registered childcare or kindergarten fees', limit: 3_000_00},
  {id: 'sports', label: 'Sports equipment, facilities and gym', limit: 1_000_00},
  {id: 'ev_charging', label: 'EV charging, food waste machines and home CCTV', limit: 2_500_00},
  {id: 'housing_interest', label: 'Interest on a first home loan', limit: 7_000_00},
] as const satisfies readonly {id: string; label: string; limit: Sen}[];
export type ReliefId = (typeof RELIEFS)[number]['id'];
export const isReliefId = (value: string): value is ReliefId => RELIEFS.some((relief) => relief.id === value);
