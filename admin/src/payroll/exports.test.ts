import {describe, expect, it} from 'vitest';
import {calculatePayslip, NO_TIME, type Payee} from './calculate';
import {cp39, exportFile} from './exports';
import {NOTHING_YET} from './statutory/pcb';

const payee: Payee = {
  status: 'citizen', dateOfBirth: '1990-05-10', joinedOn: '2020-01-01', leftOn: null, basis: 'monthly', rate: 8_000_00, hoursPerDay: 8,
  tax: {isResident: true, category: 1, children: 0, isDisabled: false, hasDisabledSpouse: false}, hasEpf: true, hasEis: true, socso: 'auto',
};
const person = {code: 'CJT-001', fullName: 'Aina binti Ahmad', position: 'Baker', identityNo: '900510105678', passportCountry: '', isForeign: false, bankName: 'Maybank', bankAccount: '001122334455', epfNo: '12345678', socsoNo: '', taxNo: '12345678901'};
const slip = calculatePayslip('2026-01', payee, NO_TIME, [{kind: 'cp38', label: 'CP38', amount: 50_00, isMonthly: false}], NOTHING_YET, 0);
const untaxed = calculatePayslip('2026-01', {...payee, rate: 1_700_00}, NO_TIME, [], NOTHING_YET, 0);

describe('the CP39 file (LHDN’s specification 2026, Exhibit 4)', () => {
  const foreign = {...person, code: 'CJT-002', fullName: 'Siti Nurhaliza Ömer', identityNo: 'C1234567', passportCountry: 'ID', isForeign: true};
  const {name, body} = cp39({month: '2026-01', taxNo: '9876543210', entries: [{person, slip}, {person: foreign, slip}, {person, slip: untaxed}]});
  const [header = '', first = '', second = '', ...rest] = body.split('\r\n');

  it('starts with a 57-character header holding the totals', () => {
    expect(slip.pcb).toBeGreaterThan(0);
    expect(header).toHaveLength(57);
    expect(header).toBe(`H98765432109876543210202601${String(slip.pcb * 2).padStart(10, '0')}00002000001000000002`);
    expect(name).toBe('987654321001_2026.txt');
  });

  it('gives each taxed person 136 plain characters, and leaves the others out', () => {
    expect(rest).toEqual(['']);
    for (const line of [first, second]) {
      expect(line).toHaveLength(136);
      expect(line).toMatch(/^[\x20-\x7e]+$/);
    }
    expect(first.slice(0, 12)).toBe('D12345678901');
    expect(first.slice(12, 72).trimEnd()).toBe('AINA BINTI AHMAD');
    expect(first.slice(84, 96)).toBe('900510105678');
    expect(first.slice(110, 126)).toBe(`${String(slip.pcb).padStart(8, '0')}00005000`);
    expect(second.slice(84, 110)).toBe('            C1234567    ID');
  });
});

it('keeps a name from running as a formula, and an account from losing its zeros', () => {
  const {body} = exportFile('bank', {month: '2026-01', taxNo: '', entries: [{person: {...person, fullName: '=HYPERLINK("http://x","Pay")'}, slip}]});
  const row = body.split('\r\n')[1] ?? '';
  expect(row.startsWith(`"'=HYPERLINK(""http://x"",""Pay"")"`)).toBe(true);
  expect(row).toContain('"=""001122334455"""');
});
