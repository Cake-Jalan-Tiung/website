// EPF contributions: EPF Act 1991, Third Schedule, wages from 1 October 2025.
// Source: kwsp.gov.my, "third_schedule_from_-1-october-2025". The schedule is a table of bands;
// every row equals the band's top times the rate, rounded up to the next ringgit, which epf.test.ts
// checks against all 1,203 official rows. Above RM20,000 the Act asks for the exact percentage.
import type {Sen} from '../../lib/money';

/** `citizen` and `resident` (permanent resident) follow Part A, then E or C from sixty; `foreign` follows Part F. */
export type Status = 'citizen' | 'resident' | 'foreign';
export type Contribution = {employer: Sen; employee: Sen};

const BAND_CHANGE = 5_000_00;
const EXACT_ABOVE = 20_000_00;

/** Rates in tenths of a percent, so 6.5% stays a whole number. */
type Part = {employerLow: number; employerHigh: number; employee: number};
const PART_A: Part = {employerLow: 130, employerHigh: 120, employee: 110};
const PART_C: Part = {employerLow: 65, employerHigh: 60, employee: 55};
const PART_E: Part = {employerLow: 40, employerHigh: 40, employee: 0};
const PART_F: Part = {employerLow: 20, employerHigh: 20, employee: 20};

const upToRinggit = (wages: Sen, rate: number): Sen => Math.ceil((wages * rate) / 100_000) * 100;

function bandTop(wages: Sen): Sen {
  const step = wages <= BAND_CHANGE ? 20_00 : 100_00;
  return Math.ceil(wages / step) * step;
}

/**
 * @param wages the month's wages that attract EPF, any bonus included
 * @param bonus the part of `wages` that is bonus: when only the bonus carries wages past RM5,000,
 *   the employer stays on the lower band's rate (the note under Parts A and C)
 */
export function epf(wages: Sen, {status, age, bonus = 0}: {status: Status; age: number; bonus?: Sen}): Contribution {
  if (wages <= 10_00) return {employer: 0, employee: 0};
  if (status === 'foreign') return {employer: upToRinggit(wages, PART_F.employerLow), employee: upToRinggit(wages, PART_F.employee)};
  const part = age < 60 ? PART_A : status === 'citizen' ? PART_E : PART_C;
  const base = wages > EXACT_ABOVE ? wages : bandTop(wages);
  if (wages > BAND_CHANGE && wages - bonus <= BAND_CHANGE) {
    return {employer: upToRinggit(wages, part.employerLow), employee: upToRinggit(base, part.employee)};
  }
  return {employer: upToRinggit(base, wages <= BAND_CHANGE ? part.employerLow : part.employerHigh), employee: upToRinggit(base, part.employee)};
}
