// A payslip as a download, from either address it has.
import type {Download} from '../server/file-response.server';
import type {PayslipView} from './payroll.server';

export async function payslipFile(view: PayslipView): Promise<Download> {
  // Fonts and a PDF writer: loaded only when someone opens a payslip.
  const {payslipFilename, payslipPdf} = await import('./payslip-pdf');
  return {name: payslipFilename(view), type: 'application/pdf', body: new Blob([new Uint8Array(await payslipPdf(view))])};
}
