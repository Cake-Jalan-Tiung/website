import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Link} from '@astryxdesign/core/Link';
import {Text} from '@astryxdesign/core/Text';
import {VStack} from '@astryxdesign/core/Stack';
import {getTeamMonth} from '../../../attendance/functions';
import {formatMinutes, monthOf} from '../../../lib/dates';
import {month} from '../../../lib/fields';
import {DataTable, type Column} from '../../../ui/DataTable';
import {Page} from '../../../ui/Page';
import {MonthNav, State} from '../../../ui/show';

export const Route = createFileRoute('/_app/attendance/')({
  validateSearch: z.object({month: month.optional().catch(undefined)}),
  loaderDeps: ({search}) => search,
  loader: async ({deps, context}) => {
    const shown = deps.month ?? monthOf(context.me.today);
    return {shown, lines: await getTeamMonth({data: {month: shown}})};
  },
  component: Attendance,
});

function Attendance() {
  const {shown, lines} = Route.useLoaderData();
  const {me} = Route.useRouteContext();
  type Line = (typeof lines)[number];
  const columns: [Column<Line>, ...Column<Line>[]] = [
    {key: 'name', header: 'Name', renderCell: ({employeeId, name}) => <Link href={`/attendance/${employeeId}?month=${shown}`}>{name}</Link>},
    {key: 'daysWorked', header: 'Days', align: 'end', renderCell: ({daysWorked}) => <Text hasTabularNumbers>{daysWorked}</Text>},
    {key: 'worked', header: 'Hours', align: 'end', renderCell: ({worked}) => <Text hasTabularNumbers textWrap="nowrap">{formatMinutes(worked)}</Text>},
    {
      key: 'notes',
      header: 'To look at',
      renderCell: ({undecided, open, missing}) => {
        const notes = [undecided > 0 && `${formatMinutes(undecided)} of overtime to decide`, open > 0 && 'A shift is still open', missing > 0 && `${missing} ${missing === 1 ? 'day' : 'days'} with nothing recorded`].filter((note) => note !== false);
        return notes.length ? <VStack gap={0.5}>{notes.map((note) => <State key={note} variant="warning" label={note} />)}</VStack> : <Text color="secondary">Nothing</Text>;
      },
    },
  ];
  return (
    <Page title="Attendance" description="Open someone’s month to correct a shift or decide on overtime.">
      <MonthNav month={shown} max={monthOf(me.today)} href={(next) => `/attendance?month=${next}`} />
      {lines.length === 0 ? <EmptyState title="Nobody worked here that month" description="Add the team under People, and their hours show up here." /> : <DataTable rows={lines} columns={columns} idOf="employeeId" />}
    </Page>
  );
}
