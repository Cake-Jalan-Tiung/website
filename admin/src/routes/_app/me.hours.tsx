import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {getTimesheet} from '../../attendance/functions';
import {TimesheetView} from '../../attendance/TimesheetView';
import {monthOf} from '../../lib/dates';
import {month} from '../../lib/fields';
import {needRecord} from '../../shell/own';
import {Page} from '../../ui/Page';
import {MonthNav} from '../../ui/show';

export const Route = createFileRoute('/_app/me/hours')({
  validateSearch: z.object({month: month.optional().catch(undefined)}),
  loaderDeps: ({search}) => search,
  loader: ({deps, context}) => getTimesheet({data: {employeeId: needRecord(context.me), month: deps.month ?? monthOf(context.me.today)}}),
  component: function MyHours() {
    const sheet = Route.useLoaderData();
    const {me} = Route.useRouteContext();
    return (
      <Page title="My hours" description="What payroll reads. If something is wrong, tell your manager before the month ends." width="reading">
        <MonthNav month={sheet.month} max={monthOf(me.today)} href={(next) => `/me/hours?month=${next}`} />
        <TimesheetView sheet={sheet} today={me.today} />
      </Page>
    );
  },
});
