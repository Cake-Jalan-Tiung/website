import {useState} from 'react';
import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Link} from '@astryxdesign/core/Link';
import {NumberInput} from '@astryxdesign/core/NumberInput';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {adjustLeave, getTeamBalances, getTeamLeave} from '../../leave/functions';
import {LeaveList} from '../../leave/LeaveList';
import {formatHalves, isBirthLeave} from '../../leave/rules';
import {yearOf} from '../../lib/dates';
import {year} from '../../lib/fields';
import {Choice, FormDialog, useValues} from '../../ui/form';
import {DataTable, type Column} from '../../ui/DataTable';
import {Page, Part} from '../../ui/Page';
import {YearNav} from '../../ui/show';

export const Route = createFileRoute('/_app/leave')({
  validateSearch: z.object({year: year.optional().catch(undefined)}),
  loaderDeps: ({search}) => search,
  loader: async ({context, deps}) => {
    const shown = deps.year ?? yearOf(context.me.today);
    const [requests, balances] = await Promise.all([getTeamLeave(), getTeamBalances({data: {year: shown}})]);
    return {shown, requests, balances};
  },
  component: TeamLeave,
});

function TeamLeave() {
  const {shown, requests, balances} = Route.useLoaderData();
  const [isAdjusting, setIsAdjusting] = useState(false);
  type Line = (typeof balances.people)[number];
  const columns: [Column<Line>, ...Column<Line>[]] = [
    {key: 'name', header: 'Name', renderCell: ({employeeId, name}) => <Link href={`/people/${employeeId}`}>{name}</Link>},
    ...balances.types.flatMap(({id, name}, i): Column<Line>[] => (isBirthLeave(id) ? [] : [{key: id, header: name, align: 'end', renderCell: ({left}) => <Text hasTabularNumbers textWrap="nowrap">{formatHalves(left[i] ?? 0)}</Text>}])),
  ];
  return (
    <Page title="Leave">
      <Part title="To decide">
        {requests.pending.length === 0 ? <Text color="secondary">No requests are waiting.</Text> : <LeaveList rows={requests.pending} hasNames />}
      </Part>
      <Part title="Coming up">
        {requests.coming.length === 0 ? <Text color="secondary">Nobody is away in the next 60 days.</Text> : <LeaveList rows={requests.coming} hasNames />}
      </Part>
      <Part title="Days left" actions={balances.people.length > 0 && <Button label="Add or take off days" onClick={() => setIsAdjusting(true)} />}>
        <YearNav year={shown} href={(next) => `/leave?year=${next}`} />
        {balances.people.length === 0 ? <EmptyState isCompact title="Nobody here yet" description="Add the team under People first." /> : <DataTable rows={balances.people} columns={columns} idOf="employeeId" isCompact />}
      </Part>
      {isAdjusting && <AdjustDialog year={shown} people={balances.people} types={balances.types} onClose={() => setIsAdjusting(false)} />}
    </Page>
  );
}

function AdjustDialog({year, people, types, onClose}: {year: number; people: {employeeId: string; name: string}[]; types: {id: string; name: string}[]; onClose: () => void}) {
  const {values, bind} = useValues({employeeId: people[0]?.employeeId ?? '', typeId: types[0]?.id ?? '', direction: 'add' as 'add' | 'take', days: 1, reason: ''});
  return (
    <FormDialog onClose={onClose} title={`Add or take off days in ${year}`} subtitle="For replacement leave, or days brought in from before Sarang." submit="Save" done="Balance changed" onSubmit={() => adjustLeave({data: {employeeId: values.employeeId, typeId: values.typeId, year, halves: Math.round(values.days * 2) * (values.direction === 'add' ? 1 : -1), reason: values.reason}})}>
      <Choice label="Who" options={people.map(({employeeId, name}) => ({value: employeeId, label: name}))} {...bind('employeeId')} />
      <Choice label="Kind of leave" options={types.map(({id, name}) => ({value: id, label: name}))} {...bind('typeId')} />
      <Choice label="Change" options={[{value: 'add', label: 'Add days'}, {value: 'take', label: 'Take off days'}]} {...bind('direction')} />
      <NumberInput label="Days" min={0.5} max={200} step={0.5} {...bind('days')} />
      <TextInput label="Why" placeholder="Worked on Thursday, 4 March" {...bind('reason')} />
    </FormDialog>
  );
}
