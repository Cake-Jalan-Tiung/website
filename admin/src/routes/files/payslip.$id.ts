import {createFileRoute} from '@tanstack/react-router';
import {readPayslipById} from '../../payroll/payroll.server';
import {payslipFile} from '../../payroll/payslip-file.server';
import {fileResponse} from '../../server/file-response.server';

export const Route = createFileRoute('/files/payslip/$id')({
  server: {handlers: {GET: ({request, params}) => fileResponse(request, async (ctx) => payslipFile(await readPayslipById(ctx, params.id)))}},
});
