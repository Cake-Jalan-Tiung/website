import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {getTimesheet} from '../../../attendance/functions';
import {TimesheetView} from '../../../attendance/TimesheetView';
import {monthOf} from '../../../lib/dates';
import {month} from '../../../lib/fields';
import {Page} from '../../../ui/Page';
import {MonthNav} from '../../../ui/show';

export const Route = createFileRoute('/_app/attendance/$id')({
  validateSearch: z.object({month: month.optional().catch(undefined)}),
  loaderDeps: ({search}) => search,
  loader: ({params, deps, context}) => getTimesheet({data: {employeeId: params.id, month: deps.month ?? monthOf(context.me.today)}}),
  component: function PersonMonth() {
    const sheet = Route.useLoaderData();
    const {me} = Route.useRouteContext();
    return (
      <Page title={sheet.name} back={{href: `/attendance?month=${sheet.month}`, label: 'Attendance'}} actions={<MonthNav month={sheet.month} max={monthOf(me.today)} href={(next) => `/attendance/${sheet.employeeId}?month=${next}`} />}>
        <TimesheetView sheet={sheet} today={me.today} />
      </Page>
    );
  },
});
