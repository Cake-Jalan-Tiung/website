import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {Avatar} from '@astryxdesign/core/Avatar';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {Link} from '@astryxdesign/core/Link';
import {ProgressBar} from '@astryxdesign/core/ProgressBar';
import {Text} from '@astryxdesign/core/Text';
import {HStack, VStack} from '@astryxdesign/core/Stack';
import {proportional} from '@astryxdesign/core/Table';
import {getTeamMonth} from '../../../attendance/functions';
import {formatMinutes, monthOf} from '../../../lib/dates';
import {month} from '../../../lib/fields';
import {DataTable, usePhone, type Column} from '../../../ui/DataTable';
import {Page} from '../../../ui/Page';
import {Figure, MonthNav, State} from '../../../ui/show';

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
  const isPhone = usePhone();
  type Line = (typeof lines)[number];
  // Each column answers one question, and only what needs a decision gets a dot.
  const columns: [Column<Line>, ...Column<Line>[]] = [
    {
      key: 'name',
      header: 'Name',
      width: proportional(3, {minWidth: 160}),
      sortable: true,
      renderCell: ({employeeId, name}) => (
        <HStack gap={3} vAlign="center">
          <Avatar name={name} size="md" tooltip={false} />
          <Link href={`/attendance/${employeeId}?month=${shown}`} color="primary" weight="medium">{name}</Link>
        </HStack>
      ),
    },
    {
      key: 'missing',
      header: 'Days recorded',
      width: proportional(4, {minWidth: 216}),
      sortable: true,
      renderCell: ({expected, missing, forgotten}) =>
        expected === 0 ? <Text color="secondary">None due yet</Text> : (
          <VStack gap={1.5} width={200}>
            <HStack gap={3} hAlign="between">
              <Text hasTabularNumbers textWrap="nowrap">{expected - missing} of {expected}</Text>
              <Text color="secondary" hasTabularNumbers textWrap="nowrap">{missing ? `${missing} missing` : 'Complete'}</Text>
            </HStack>
            <ProgressBar label="Days recorded" isLabelHidden value={expected - missing} max={expected} variant={missing === 0 ? 'success' : 'accent'} />
            {forgotten > 0 && <State variant="warning" label="A shift was never ended" />}
          </VStack>
        ),
    },
    {key: 'worked', header: 'Hours worked', align: 'end', width: proportional(2, {minWidth: 136}), sortable: true, renderCell: ({worked}) => <Text hasTabularNumbers textWrap="nowrap" color={worked ? 'primary' : 'secondary'}>{worked ? formatMinutes(worked) : 'None'}</Text>},
    {key: 'undecided', header: 'Overtime to decide', width: proportional(3, {minWidth: 168}), sortable: true, renderCell: ({undecided}) => (undecided ? <State variant="warning" label={formatMinutes(undecided)} /> : <Text color="secondary">None</Text>)},
  ];
  const total = (count: (line: Line) => number) => lines.reduce((sum, line) => sum + count(line), 0);
  const [undecided, missing] = [total((line) => line.undecided), total((line) => line.missing)];
  return (
    <Page title="Attendance" description="Open someone’s month to fill in a day, correct a shift or decide on overtime." actions={<MonthNav month={shown} max={monthOf(me.today)} href={(next) => `/attendance?month=${next}`} />}>
      {lines.length === 0 ? (
        <EmptyState title="Nobody worked here that month" description="Add the team under People, and their hours show up here." actions={<Button label="Open People" href="/people" />} />
      ) : (
        <>
          {/* On a phone these would push the people themselves off the screen. */}
          {!isPhone && (
            <Grid columns={{minWidth: 200, max: 3}} gap={3}>
              <Figure label="Days with no hours" value={missing ? countDays(missing) : 'None'} note={missing ? 'Not worked, or not clocked' : 'Every working day is recorded'} />
              <Figure label="Overtime to decide" value={undecided ? formatMinutes(undecided) : 'None'} note={undecided ? 'It isn’t paid until you decide' : 'Nothing is waiting'} />
              <Figure label="Hours worked" value={formatMinutes(total((line) => line.worked))} note={`By ${lines.filter((line) => line.worked > 0).length} of ${lines.length} people`} />
            </Grid>
          )}
          <DataTable rows={lines} columns={columns} idOf="employeeId" sort={{sortKey: 'missing', direction: 'descending'}} />
        </>
      )}
    </Page>
  );
}

const countDays = (days: number): string => `${days} ${days === 1 ? 'day' : 'days'}`;
