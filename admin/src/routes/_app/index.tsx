import {createFileRoute} from '@tanstack/react-router';
import {CalendarDaysIcon, SunIcon} from '@heroicons/react/24/outline';
import {Card} from '@astryxdesign/core/Card';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {Icon} from '@astryxdesign/core/Icon';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import type {CalendarEntry} from '../../calendar/calendar.server';
import {Clock} from '../../home/Clock';
import {getHome} from '../../home/functions';
import type {Home} from '../../home/home.server';
import {formatDay, formatMonth, formatRange} from '../../lib/dates';
import {formatHalves} from '../../leave/rules';
import {formatSen} from '../../lib/money';
import {Page, Part} from '../../ui/Page';
import {State} from '../../ui/show';

export const Route = createFileRoute('/_app/')({loader: () => getHome(), component: HomePage});

function HomePage() {
  const {me} = Route.useRouteContext();
  const {today, clock, coming, team, due, mine} = Route.useLoaderData();
  return (
    <Page title={`Hello, ${me.name.split(' ')[0]}`} description={formatDay(today)}>
      {clock && <Clock {...clock} />}
      {mine && <Mine {...mine} />}
      {(team || due.length > 0) && <ToDo due={due} pendingLeave={team?.pendingLeave ?? 0} undecidedOvertime={team?.undecidedOvertime ?? 0} />}
      <Grid columns={{minWidth: 320, max: 2}} gap={6} align="start">
        {team && <Team people={team.people} />}
        <Coming entries={coming} />
      </Grid>
    </Page>
  );
}

function Mine({leave, payslip}: NonNullable<Home['mine']>) {
  return (
    <Grid columns={{minWidth: 150, max: 3}} gap={3}>
      {leave.map(({id, name, left}) => <Figure key={id} label={`${name} left`} value={left === null ? 'No limit' : formatHalves(left)} link={{href: '/me/leave', label: 'Ask for leave'}} />)}
      <Figure label={payslip ? `${formatMonth(payslip.month)} pay` : 'Payslips'} value={payslip ? formatSen(payslip.net) : 'None yet'} link={{href: '/me/pay', label: 'See payslips'}} />
    </Grid>
  );
}

function Figure({label, value, link}: {label: string; value: string; link: {href: string; label: string}}) {
  return (
    <Card variant="muted" padding={4}>
      <VStack gap={1}>
        <Text color="secondary">{label}</Text>
        <Text type="large" weight="medium" hasTabularNumbers>{value}</Text>
        <Link href={link.href} isStandalone>{link.label}</Link>
      </VStack>
    </Card>
  );
}

function ToDo({due, pendingLeave, undecidedOvertime}: {due: Home['due']; pendingLeave: number; undecidedOvertime: number}) {
  const isClear = due.length === 0 && pendingLeave === 0 && undecidedOvertime === 0;
  return (
    <Part title="To do">
      {isClear ? (
        <Text color="secondary">Nothing is waiting for you.</Text>
      ) : (
        <List hasDividers edge="flush">
          {pendingLeave > 0 && <ListItem label={pendingLeave === 1 ? 'One leave request to decide' : `${pendingLeave} leave requests to decide`} href="/leave" endContent={<State variant="warning" label="Waiting" />} />}
          {undecidedOvertime > 0 && <ListItem label={undecidedOvertime === 1 ? 'Overtime to decide for one person' : `Overtime to decide for ${undecidedOvertime} timesheets`} href="/attendance" endContent={<State variant="warning" label="Waiting" />} />}
          {due.map((entry) => <ListItem key={`${entry.day}${entry.title}`} label={entry.title} description={`By ${formatDay(entry.day)}`} href={entry.href} endContent={entry.isLate ? <State variant="error" label="Late" /> : undefined} />)}
        </List>
      )}
    </Part>
  );
}

const PRESENCE = {in: {variant: 'success', label: 'In'}, done: {variant: 'neutral', label: 'Finished'}, leave: {variant: 'accent', label: 'On leave'}, out: {variant: 'neutral', label: 'Not in'}} as const;
const ORDER = ['in', 'leave', 'done', 'out'];

function Team({people}: {people: NonNullable<Home['team']>['people']}) {
  const inNow = people.filter(({state}) => state === 'in').length;
  return (
    <Part title="Who’s in" description={people.length ? `${inNow} of ${people.length} are in now.` : undefined}>
      {people.length === 0 ? (
        <EmptyState isCompact title="Nobody here yet" description="Add the team under People, and they can clock in." />
      ) : (
        <List hasDividers edge="flush">
          {people.toSorted((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).map((person) => (
            <ListItem
              key={person.employeeId}
              label={person.name}
              description={person.state === 'in' ? `Since ${person.since}` : person.state === 'done' ? `${person.since} to ${person.until}` : (person.leave ?? person.position)}
              href={`/attendance/${person.employeeId}`}
              endContent={<State {...PRESENCE[person.state]} />}
            />
          ))}
        </List>
      )}
    </Part>
  );
}

const ENTRY_ICONS = {holiday: SunIcon, event: CalendarDaysIcon, leave: SunIcon} as const;

function Coming({entries}: {entries: CalendarEntry[]}) {
  return (
    <Part title="Coming up">
      {entries.length === 0 ? (
        <Text color="secondary">Nothing in the next six weeks.</Text>
      ) : (
        <List hasDividers edge="flush">
          {entries.map((entry) => <ListItem key={`${entry.kind}${entry.id}`} startContent={<Icon icon={ENTRY_ICONS[entry.kind]} color="secondary" />} label={entry.title} description={[formatRange(entry.from, entry.to), entry.detail].filter(Boolean).join(' · ')} href="/calendar" />)}
        </List>
      )}
    </Part>
  );
}
