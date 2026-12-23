import {useState} from 'react';
import {createFileRoute} from '@tanstack/react-router';
import {MagnifyingGlassIcon} from '@heroicons/react/24/outline';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Link} from '@astryxdesign/core/Link';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import {TextInput} from '@astryxdesign/core/TextInput';
import {ROLE_LABELS} from '../../../auth/roles';
import {formatShortDay, yearOf} from '../../../lib/dates';
import {getPeople} from '../../../people/functions';
import {EMPLOYMENT_OPTIONS, labelOf} from '../../../people/labels';
import {DataTable, type Column} from '../../../ui/DataTable';
import {Page} from '../../../ui/Page';
import {State} from '../../../ui/show';

export const Route = createFileRoute('/_app/people/')({loader: () => getPeople(), component: People});

function People() {
  const {me} = Route.useRouteContext();
  const people = Route.useLoaderData();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState('here');
  type Row = (typeof people)[number];
  const words = query.trim().toLowerCase();
  const rows = people.filter((person) => person.hasLeft === (shown === 'left') && `${person.fullName} ${person.preferredName} ${person.position} ${person.code}`.toLowerCase().includes(words));
  const add = me.role === 'owner' && <Button variant="primary" label="Add someone" href="/people/new" />;
  const columns: [Column<Row>, ...Column<Row>[]] = [
    {key: 'name', header: 'Name', renderCell: ({id, fullName, code}) => <VStack gap={0}><Link href={`/people/${id}`} color="primary" weight="medium">{fullName}</Link><Text type="supporting" color="secondary">{code}</Text></VStack>},
    {key: 'position', header: 'Position', renderCell: ({position, employment}) => <VStack gap={0}><Text>{position}</Text><Text type="supporting" color="secondary">{labelOf(EMPLOYMENT_OPTIONS, employment)}</Text></VStack>},
    {key: 'phone', header: 'Phone', renderCell: ({phone}) => (phone ? <Link href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</Link> : null)},
    {key: 'joinedOn', header: 'Joined', renderCell: ({joinedOn}) => <Text textWrap="nowrap">{formatShortDay(joinedOn)} {yearOf(joinedOn)}</Text>},
    {key: 'role', header: 'Access', renderCell: ({role, canSignIn}) => (canSignIn ? <Text>{ROLE_LABELS[role ?? 'staff']}</Text> : <State variant="neutral" label="Can’t sign in" />)},
  ];
  return (
    <Page title="People" actions={people.length > 0 && add}>
      {people.length === 0 ? (
        <EmptyState title="Add your first person" description="They get an email with the way in, and can clock in the same day." actions={add || undefined} />
      ) : (
        <VStack gap={4}>
          <HStack gap={3} wrap="wrap" vAlign="center">
            <StackItem size="fill"><TextInput label="Find someone" isLabelHidden placeholder="Name or position" startIcon={MagnifyingGlassIcon} value={query} onChange={setQuery} hasClear /></StackItem>
            <SegmentedControl label="Show" value={shown} onChange={setShown}>
              <SegmentedControlItem value="here" label="Here now" />
              <SegmentedControlItem value="left" label="Left" />
            </SegmentedControl>
          </HStack>
          {rows.length === 0 ? <EmptyState isCompact title={words ? 'No one matches' : 'No one has left'} /> : <DataTable rows={rows} columns={columns} idOf="id" />}
        </VStack>
      )}
    </Page>
  );
}
