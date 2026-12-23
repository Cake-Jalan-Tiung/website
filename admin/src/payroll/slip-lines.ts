// A payslip as its reader takes it in: what was earned, what came off, what the company pays on top.
// The page and the PDF both read from here, so they can't disagree.
import {sum, type Sen} from '../lib/money';
import type {Payslip} from './calculate';
import {itemRule} from './items';

export type SlipLine = {label: string; detail: string | null; amount: Sen};

export function slipSections(slip: Payslip): {earned: SlipLine[]; claims: SlipLine[]; deducted: SlipLine[]; employer: SlipLine[]; totalDeducted: Sen} {
  const inGroup = (group: 'earning' | 'claim' | 'deduction') => slip.lines.filter((line) => itemRule(line.kind).group === group).map(({label, detail, amount}) => ({label, detail, amount}));
  const some = (lines: SlipLine[]) => lines.filter(({amount}) => amount !== 0);
  const line = (label: string, amount: Sen): SlipLine => ({label, detail: null, amount});
  const deducted = some([line('EPF', slip.epfEmployee), line('SOCSO', slip.socsoEmployee), line('SOCSO Lindung 24 Jam', slip.lindung24), line('EIS', slip.eisEmployee), line('PCB (income tax)', slip.pcb), ...inGroup('deduction')]);
  return {
    earned: inGroup('earning'),
    claims: inGroup('claim'),
    deducted,
    employer: some([line('EPF', slip.epfEmployer), line('SOCSO', slip.socsoEmployer), line('EIS', slip.eisEmployer)]),
    totalDeducted: sum(deducted.map(({amount}) => amount)),
  };
}
