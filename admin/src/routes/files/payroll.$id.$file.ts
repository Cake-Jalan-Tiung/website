import {createFileRoute} from '@tanstack/react-router';
import {exportFile, isExportId} from '../../payroll/exports';
import {readExport, readPayslip} from '../../payroll/payroll.server';
import {payslipFile} from '../../payroll/payslip-file.server';
import {fileResponse} from '../../server/file-response.server';

/** `$file` is one of the exports, or a person's id for their payslip. */
export const Route = createFileRoute('/files/payroll/$id/$file')({
  server: {
    handlers: {
      GET: ({request, params: {id, file}}) =>
        fileResponse(request, async (ctx) => {
          if (isExportId(file)) return exportFile(file, await readExport(ctx, id, file));
          return payslipFile(await readPayslip(ctx, id, file));
        }),
    },
  },
});
