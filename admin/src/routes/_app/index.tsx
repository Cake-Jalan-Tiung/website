import {createFileRoute} from '@tanstack/react-router';
import {Avatar} from '@astryxdesign/core/Avatar';
import {Button} from '@astryxdesign/core/Button';
import {Divider} from '@astryxdesign/core/Divider';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {Grid} from '@astryxdesign/core/Grid';
import {List, ListItem} from '@astryxdesign/core/List';
import {HStack, StackItem, VStack} from '@astryxdesign/core/Stack';
import {Text} from '@astryxdesign/core/Text';
import type {CalendarEntry} from '../../calendar/calendar.server';
import {Clock} from '../../home/Clock';
import {getHome} from '../../home/functions';
import type {Home} from '../../home/home.server';
import {daysBetween, formatDay, formatMonth, formatMonthName, formatRange, formatWeekday, fromToday, monthOf} from '../../lib/dates';
import {formatHalves} from '../../leave/rules';
import {formatSen} from '../../lib/money';
import {Page, Panel} from '../../ui/Page';
import {Figure, State} from '../../ui/show';

export const Route = createFileRoute('/_app/')({loader: () => getHome(), component: HomePage});

function HomePage() {
  const {me} = Route.useRouteContext();
  const {today, clock, coming, team, due, mine} = Route.useLoaderData();
  return (
    <Page title={`Hello, ${me.name}`} description={formatDay(today)}>
      {clock && <Clock {...clock} />}
      {mine && <Mine {...mine} />}
      <Grid columns={{minWidth: 320, max: 2}} gap={5} align="start">
        {team && (
          <VStack gap={5}>
            <ToDo tasks={tasksFrom(due, team, today)} isLeading={!clock} />
            <Team people={team.people} />
          </VStack>
        )}
        <Coming entries={coming} today={today} />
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

type Team = NonNullable<Home['team']>;
type Task = {key: string; title: string; detail: string; href: string; action: string; late?: string};

/** Most pressing first: what is late, then people waiting on an answer, then what is due next. */
function tasksFrom(due: Home['due'], {pendingLeave, overtime}: Team, today: string): Task[] {
  const dated = due.map(({day, title, href, action, isLate}) => {
    const days = daysBetween(day, today);
    return {key: `${day}${title}`, title, detail: isLate ? `Was due ${formatDay(day)}` : `By ${formatDay(day)} · ${fromToday(day, today).toLowerCase()}`, href, action, late: isLate ? `${days} ${days === 1 ? 'day' : 'days'} late` : undefined};
  });
  return [
    ...dated.filter(({late}) => late),
    ...(pendingLeave > 0 ? [{key: 'leave', title: pendingLeave === 1 ? 'One leave request to decide' : `${pendingLeave} leave requests to decide`, detail: 'They are waiting for your answer', href: '/leave', action: 'Open leave'}] : []),
    ...overtime.map(({month, people}) => ({key: `overtime${month}`, title: people === 1 ? 'Overtime to decide for one person' : `Overtime to decide for ${people} people`, detail: `${formatMonth(month)} · it isn’t paid until you decide`, href: `/attendance?month=${month}`, action: 'Open attendance'})),
    ...dated.filter(({late}) => !late),
  ];
}

/** The next thing to do, with its button, over whatever comes after it. */
function ToDo({tasks: [next, ...later], isLeading}: {tasks: Task[]; isLeading: boolean}) {
  return (
    <Panel title="To do">
      {!next ? (
        <Text color="secondary">You’re all caught up. Nothing is waiting for you.</Text>
      ) : (
        <>
          <HStack gap={4} wrap="wrap" vAlign="center">
            <StackItem size="fill">
              <VStack gap={1}>
                <Text weight="semibold">{next.title}</Text>
                <Text type="supporting" color="secondary">{next.detail}</Text>
                {next.late && <State variant="error" label={next.late} />}
              </VStack>
            </StackItem>
            <Button variant={isLeading ? 'primary' : 'secondary'} label={next.action} href={next.href} />
          </HStack>
          {later.length > 0 && (
            <>
              <Divider />
              <List edge="outset">
                {later.map(({key, title, detail, href, late}) => <ListItem key={key} label={title} description={detail} href={href} endContent={late ? <State variant="error" label={late} /> : undefined} />)}
              </List>
            </>
          )}
        </>
      )}
    </Panel>
  );
}

type Person = Team['people'][number];
const PRESENCE = {in: {variant: 'success', label: 'In'}, out: {variant: 'warning', label: 'Not in'}, done: {variant: 'neutral', label: 'Finished'}, leave: {variant: 'accent', label: 'On leave'}} as const;
const DAYS_OFF = {work: 'Off', off: 'Day off', rest: 'Rest day', holiday: 'Public holiday'} as const;
const ORDER = ['in', 'out', 'done', 'leave', 'off'];

function Team({people}: {people: Person[]}) {
  const inNow = people.filter(({state}) => state === 'in').length;
  const working = people.filter(({state}) => state !== 'leave' && state !== 'off').length;
  return (
    <Panel title="Who’s in" summary={people.length === 0 ? undefined : working === 0 ? 'Nobody is working today' : `${inNow} of ${working} ${working === 1 ? 'is' : 'are'} in now`} link={people.length ? {href: '/attendance', label: 'Attendance'} : undefined}>
      {people.length === 0 ? (
        <EmptyState isCompact title="Nobody here yet" description="Add the team under People, and they can clock in." actions={<Button label="Open People" href="/people" />} />
      ) : (
        <List edge="outset">
          {people.toSorted((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).map((person) => (
            <ListItem
              key={person.employeeId}
              startContent={<Avatar name={person.name} size="md" tooltip={false} />}
              label={person.name}
              description={person.state === 'in' ? `Since ${person.since}` : person.state === 'done' ? `${person.since} to ${person.until}` : (person.leave ?? person.position)}
              href={`/attendance/${person.employeeId}`}
              endContent={person.state === 'off' ? <Text color="secondary">{DAYS_OFF[person.kind]}</Text> : <State {...PRESENCE[person.state]} />}
            />
          ))}
        </List>
      )}
    </Panel>
  );
}

function Coming({entries, today}: {entries: CalendarEntry[]; today: string}) {
  return (
    <Panel title="Coming up" link={{href: '/calendar', label: 'Calendar'}}>
      {entries.length === 0 ? (
        <Text color="secondary">Nothing in the next six weeks.</Text>
      ) : (
        <List edge="outset">
          {entries.map(({kind, id, from, to, title, detail}) => (
            <ListItem
              key={`${kind}${id}`}
              startContent={<DateMark day={from} />}
              label={title}
              description={[from === to ? formatWeekday(from) : formatRange(from, to), detail].filter(Boolean).join(' · ')}
              href={`/calendar?month=${monthOf(from)}`}
              endContent={<Text type="supporting" color="secondary" textWrap="nowrap">{from < today ? 'Now' : fromToday(from, today)}</Text>}
            />
          ))}
        </List>
      )}
    </Panel>
  );
}

/** A day as a calendar's leaf, so a list of dates can be read down its edge. */
function DateMark({day}: {day: string}) {
  return (
    <VStack gap={0} width={36} hAlign="center">
      <Text type="large" weight="medium" hasTabularNumbers>{Number(day.slice(8))}</Text>
      <Text type="supporting" color="secondary">{formatMonthName(day)}</Text>
    </VStack>
  );
}
