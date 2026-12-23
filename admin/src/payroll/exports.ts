// The files that leave a payroll: LHDN's CP39 text file, in LHDN's own format, and plain spreadsheets for
// everything else. The spreadsheets hold what a bank's, KWSP's or PERKESO's form asks for; they are not
// those bodies' upload formats.
import {monthNumber, yearOf, type Month} from '../lib/dates';
import {plainRinggit, sum, type Sen} from '../lib/money';
import type {PayrollEntry} from './payroll.server';

type Entry = Pick<PayrollEntry, 'person' | 'slip'>;
export type ExportFile = {name: string; type: string; body: string};

export const EXPORTS = [
  {id: 'bank', label: 'Bank transfers', hint: 'Names, accounts and net pay'},
  {id: 'epf', label: 'EPF', hint: 'Wages and both shares, for i-Akaun (Employer)'},
  {id: 'socso', label: 'SOCSO and EIS', hint: 'Wages and every share, for PERKESO ASSIST'},
  {id: 'cp39', label: 'PCB text file', hint: 'LHDN’s CP39 format, for e-Data PCB'},
  {id: 'summary', label: 'Whole payroll', hint: 'Every figure, a row a person'},
] as const;
export type ExportId = (typeof EXPORTS)[number]['id'];
export const isExportId = (value: string): value is ExportId => EXPORTS.some((entry) => entry.id === value);

/** One spreadsheet cell. A leading = + - @ would run as a formula in someone's Excel, so text that starts with one is quoted as text. */
function cell(value: string): string {
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
/** Long numbers as text, so a spreadsheet doesn't round an account or drop its leading zero. */
const codeCell = (value: string): string => (value ? `"=""${value.replace(/[^0-9A-Za-z -]/g, '')}"""` : '');
type Cell = {text: string};
const words = (value: string): Cell => ({text: cell(value)});
const number = (value: string): Cell => ({text: codeCell(value)});
const money = (value: Sen): Cell => ({text: plainRinggit(value)});
/** The mark at the front has Excel read names as UTF-8. */
const table = (header: readonly string[], rows: readonly (readonly Cell[])[]): string => `\uFEFF${[header.map(words), ...rows].map((row) => row.map(({text}) => text).join(',')).join('\r\n')}\r\n`;

const pad = (value: number, length: number): string => {
  const text = String(value);
  if (text.length > length) throw new Error(`${value} does not fit ${length} digits`);
  return text.padStart(length, '0');
};
/** LHDN's file is plain ASCII capitals. */
const left = (value: string, length: number): string => value.normalize('NFD').replace(/[^\x20-\x7e]/g, '').toUpperCase().slice(0, length).padEnd(length, ' ');

/**
 * CP39 as LHDN reads it: "Specification for MTD Calculations Using Computerized Calculation" 2026, Exhibit 4.
 * One 57-character header, then 136 characters for each person with PCB or CP38.
 */
export function cp39({month, taxNo, entries}: {month: Month; taxNo: string; entries: readonly Entry[]}): ExportFile {
  const employer = taxNo.padStart(10, '0');
  const rows = entries.filter(({slip}) => slip.pcb > 0 || slip.cp38 > 0);
  const of = (key: 'pcb' | 'cp38') => rows.map(({slip}) => slip[key]).filter((amount) => amount > 0);
  const period = `${yearOf(month)}${pad(monthNumber(month), 2)}`;
  const header = `H${employer}${employer}${period}${pad(sum(of('pcb')), 10)}${pad(of('pcb').length, 5)}${pad(sum(of('cp38')), 10)}${pad(of('cp38').length, 5)}`;
  const details = rows.map(({person, slip}) =>
    [
      'D',
      (person.taxNo || '0').padStart(11, '0'),
      left(person.fullName, 60),
      left('', 12),
      left(person.isForeign ? '' : person.identityNo, 12),
      left(person.isForeign ? person.identityNo : '', 12),
      left(person.isForeign ? person.passportCountry : '', 2),
      pad(slip.pcb, 8),
      pad(slip.cp38, 8),
      left(person.code, 10),
    ].join(''),
  );
  return {name: `${employer}${pad(monthNumber(month), 2)}_${yearOf(month)}.txt`, type: 'text/plain; charset=us-ascii', body: `${[header, ...details].join('\r\n')}\r\n`};
}

export function exportFile(id: ExportId, {month, taxNo, entries}: {month: Month; taxNo: string; entries: readonly Entry[]}): ExportFile {
  const file = (name: string, header: readonly string[], rows: readonly (readonly Cell[])[]): ExportFile => ({name: `${name} ${month}.csv`, type: 'text/csv; charset=utf-8', body: table(header, rows)});
  switch (id) {
    case 'cp39':
      return cp39({month, taxNo, entries});
    case 'bank':
      return file('Bank transfers', ['Name', 'IC or passport', 'Bank', 'Account', 'Amount (RM)', 'Reference'], entries.filter(({slip}) => slip.net > 0).map(({person, slip}) => [words(person.fullName), number(person.identityNo), words(person.bankName), number(person.bankAccount), money(slip.net), words(`Salary ${month}`)]));
    case 'epf':
      return file('EPF', ['EPF number', 'IC or passport', 'Name', 'Wages (RM)', 'Employer (RM)', 'Employee (RM)'], entries.filter(({slip}) => slip.epfEmployer + slip.epfEmployee > 0).map(({person, slip}) => [number(person.epfNo), number(person.identityNo), words(person.fullName), money(slip.epfWages), money(slip.epfEmployer), money(slip.epfEmployee)]));
    case 'socso':
      return file('SOCSO and EIS', ['IC, passport or SOCSO number', 'Name', 'Wages (RM)', 'SOCSO employer (RM)', 'SOCSO employee (RM)', 'Lindung 24 Jam employee (RM)', 'EIS employer (RM)', 'EIS employee (RM)'], entries.filter(({slip}) => slip.socsoEmployer + slip.eisEmployer + slip.lindung24 > 0).map(({person, slip}) => [number(person.socsoNo || person.identityNo), words(person.fullName), money(slip.socsoWages), money(slip.socsoEmployer), money(slip.socsoEmployee), money(slip.lindung24), money(slip.eisEmployer), money(slip.eisEmployee)]));
    case 'summary':
      return file(
        'Payroll',
        ['Code', 'Name', 'Position', 'Gross (RM)', 'Claims (RM)', 'EPF employee (RM)', 'SOCSO employee (RM)', 'Lindung 24 Jam (RM)', 'EIS employee (RM)', 'PCB (RM)', 'Other deductions (RM)', 'Net (RM)', 'EPF employer (RM)', 'SOCSO employer (RM)', 'EIS employer (RM)', 'Cost (RM)'],
        entries.map(({person, slip: s}) => [words(person.code), words(person.fullName), words(person.position), ...[s.gross, s.claims, s.epfEmployee, s.socsoEmployee, s.lindung24, s.eisEmployee, s.pcb, s.otherDeductions, s.net, s.epfEmployer, s.socsoEmployer, s.eisEmployer, s.cost].map(money)]),
      );
  }
}
