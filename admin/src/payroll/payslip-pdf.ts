// The payslip on paper: one A4 page, what the Employment Regulations 1957 ask a payslip to say.
import fontkit from '@pdf-lib/fontkit';
import {PDFDocument, rgb, type PDFFont} from 'pdf-lib';
import {formatDay, formatMonth} from '../lib/dates';
import {formatSen} from '../lib/money';
import type {PayslipView} from './payroll.server';
import {slipSections, type SlipLine} from './slip-lines';
// Static cuts: fontkit draws Jost's variable font blank once subset.
import bookUrl from '../../assets/fonts/Jost-400-Book.ttf?inline';
import mediumUrl from '../../assets/fonts/Jost-500-Medium.ttf?inline';
import lockupUrl from '../../assets/marks/lockup.png?inline';

const bytes = (dataUrl: string): Uint8Array => Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (char) => char.charCodeAt(0));

const PAGE = {width: 595.28, height: 841.89};
const M = 48;
const INK = rgb(0.067, 0.067, 0.067);
const QUIET = rgb(0.43, 0.43, 0.43);
const RULE = rgb(0.85, 0.85, 0.85);

export const payslipFilename = ({month, person}: Pick<PayslipView, 'month' | 'person'>): string => `Payslip ${month} ${person.code}.pdf`;

export async function payslipPdf({company, month, payOn, person, slip, yearToDate}: PayslipView): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`Payslip, ${formatMonth(month)}`);
  doc.setAuthor(company.legalName);
  const book = await doc.embedFont(bytes(bookUrl), {subset: true});
  const medium = await doc.embedFont(bytes(mediumUrl), {subset: true});
  const lockup = await doc.embedPng(bytes(lockupUrl));
  const page = doc.addPage([PAGE.width, PAGE.height]);

  /** Jost has Latin letters; anything else would print as an empty box. */
  const known = new Set(book.getCharacterSet());
  const clean = (text: string) => [...text].map((char) => (known.has(char.codePointAt(0) ?? 0) ? char : '?')).join('');
  type Style = {font?: PDFFont; size?: number; color?: typeof INK; align?: 'left' | 'right'; width?: number};
  const write = (text: string, x: number, y: number, {font = book, size = 10, color = INK, align = 'left', width = Infinity}: Style = {}) => {
    let shown = clean(text);
    if (font.widthOfTextAtSize(shown, size) > width) {
      while (shown && font.widthOfTextAtSize(`${shown}…`, size) > width) shown = shown.slice(0, -1);
      shown += '…';
    }
    page.drawText(shown, {x: align === 'right' ? x - font.widthOfTextAtSize(shown, size) : x, y, font, size, color});
  };
  const rule = (x: number, y: number, width: number) => page.drawLine({start: {x, y}, end: {x: x + width, y}, thickness: 0.75, color: RULE});

  const right = PAGE.width - M;
  const markHeight = 40;
  page.drawImage(lockup, {x: M, y: PAGE.height - M - markHeight, height: markHeight, width: (lockup.width / lockup.height) * markHeight});
  write('Payslip', right, PAGE.height - M - 16, {font: medium, size: 20, align: 'right'});
  write(formatMonth(month), right, PAGE.height - M - 34, {size: 12, align: 'right'});

  let y = PAGE.height - M - 76;
  write(company.legalName, M, y, {font: medium});
  write([company.registrationNo, company.address].filter(Boolean).join(' · '), M, y - 14, {size: 9, color: QUIET, width: right - M});
  y -= 44;

  const facts: [string, string][] = [
    ['Name', person.fullName], ['Pay day', formatDay(payOn)],
    ['Position', person.position], ['Staff code', person.code],
    [person.isForeign ? 'Passport' : 'IC number', person.identityNo || '–'], ['Tax number', person.taxNo || '–'],
    ['EPF number', person.epfNo || '–'], ['SOCSO number', person.socsoNo || person.identityNo || '–'],
    ['Paid to', [person.bankName, person.bankAccount].filter(Boolean).join(' ') || '–'],
  ];
  const half = (right - M) / 2;
  facts.forEach(([label, value], i) => {
    const x = M + (i % 2) * half;
    const at = y - Math.floor(i / 2) * 18;
    write(label, x, at, {size: 9, color: QUIET});
    write(value, x + 84, at, {width: half - 96});
  });
  y -= Math.ceil(facts.length / 2) * 18 + 20;

  const sections = slipSections(slip);
  const gap = 32;
  const column = (right - M - gap) / 2;
  const list = (title: string, lines: readonly SlipLine[], total: [string, number], x: number, top: number): number => {
    write(title, x, top, {font: medium, size: 11});
    rule(x, top - 8, column);
    let at = top - 24;
    for (const {label, detail, amount} of lines) {
      const sum = formatSen(amount);
      write(label, x, at, {width: column - book.widthOfTextAtSize(sum, 10) - 8});
      write(sum, x + column, at, {align: 'right'});
      if (detail) write(detail, x, (at -= 12), {size: 8.5, color: QUIET, width: column});
      at -= 16;
    }
    rule(x, at + 8, column);
    write(total[0], x, at - 8, {font: medium});
    write(formatSen(total[1]), x + column, at - 8, {font: medium, align: 'right'});
    return at - 8;
  };
  const top = y;
  const leftEnd = list('Earned', [...sections.earned, ...sections.claims], ['Total earned', slip.gross + slip.claims], M, top);
  const rightEnd = list('Taken off', sections.deducted, ['Total taken off', sections.totalDeducted], M + column + gap, top);
  y = Math.min(leftEnd, rightEnd) - 40;

  rule(M, y + 24, right - M);
  write('Net pay', M, y, {font: medium, size: 16});
  write(formatSen(slip.net), right, y, {font: medium, size: 16, align: 'right'});
  rule(M, y - 14, right - M);
  y -= 48;

  const employerTotal = sections.employer.reduce((total, line) => total + line.amount, 0);
  list('Paid by the company on top', sections.employer, ['Total', employerTotal], M, y);
  list(
    `This year so far, ${formatMonth(month)} included`,
    [
      {label: 'Taxable pay', detail: null, amount: yearToDate.pay + slip.taxable},
      {label: 'EPF, your share', detail: null, amount: yearToDate.epf + slip.epfEmployee},
    ],
    ['PCB', yearToDate.pcb + slip.pcb],
    M + column + gap,
    y,
  );

  write(`Made by computer, so it needs no signature. Wages for EPF ${formatSen(slip.epfWages)}, for SOCSO and EIS ${formatSen(slip.socsoWages)}.`, M, M, {size: 8.5, color: QUIET, width: right - M});
  return doc.save();
}
