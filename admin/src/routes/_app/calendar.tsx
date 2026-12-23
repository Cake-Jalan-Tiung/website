import {useState} from 'react';
import {createFileRoute} from '@tanstack/react-router';
import {z} from 'zod';
import {Button} from '@astryxdesign/core/Button';
import {EmptyState} from '@astryxdesign/core/EmptyState';
import {List, ListItem} from '@astryxdesign/core/List';
import {MoreMenu} from '@astryxdesign/core/MoreMenu';
import {HStack} from '@astryxdesign/core/Stack';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {atLeast} from '../../auth/roles';
import {getCalendar, getEvent, removeEvent, saveEvent} from '../../calendar/functions';
import {firstOf, formatRange, lastOf, monthOf} from '../../lib/dates';
import {month} from '../../lib/fields';
import {useAction} from '../../ui/action';
import {ClockTimeInput, DayInput, FormDialog, useValues} from '../../ui/form';
import {Page} from '../../ui/Page';
import {MonthNav, State} from '../../ui/show';

export const Route = createFileRoute('/_app/calendar')({
  validateSearch: z.object({month: month.optional().catch(undefined)}),
  loaderDeps: ({search}) => search,
  loader: async ({deps, context}) => {
    const shown = deps.month ?? monthOf(context.me.today);
    return {shown, entries: await getCalendar({data: {from: firstOf(shown), to: lastOf(shown)}})};
  },
  component: CalendarPage,
});

const KINDS = {holiday: {variant: 'error', label: 'Holiday'}, event: {variant: 'accent', label: 'Event'}, leave: {variant: 'success', label: 'Leave'}} as const;
type EventValues = {id: string | null; title: string; from: string; to: string; time: string; place: string; note: string};

function CalendarPage() {
  const {me} = Route.useRouteContext();
  const {shown, entries} = Route.useLoaderData();
  const [editing, setEditing] = useState<EventValues | null>(null);
  const {run} = useAction();
  const canEdit = atLeast(me.role, 'manager');
  const start = me.today.startsWith(shown) ? me.today : firstOf(shown);
  const edit = async (id: string) => {
    const event = await getEvent({data: {id}});
    if (event) setEditing({id: event.id, title: event.title, from: event.from, to: event.to, time: event.time, place: event.place, note: event.note});
  };
  return (
    <Page title="Calendar" width="reading" actions={canEdit && <Button label="Add an event" variant="primary" onClick={() => setEditing({id: null, title: '', from: start, to: start, time: '', place: '', note: ''})} />}>
      <MonthNav month={shown} href={(next) => `/calendar?month=${next}`} />
      {entries.length === 0 ? (
        <EmptyState title="Nothing this month" description="Public holidays, events and leave show up here." />
      ) : (
        <List hasDividers edge="flush">
          {entries.map((entry) => (
            <ListItem
              key={`${entry.kind}${entry.id}`}
              label={entry.title}
              description={[formatRange(entry.from, entry.to), entry.detail].filter(Boolean).join(' · ')}
              endContent={
                <HStack gap={2} vAlign="center">
                  <State {...KINDS[entry.kind]} />
                  {canEdit && entry.kind === 'event' && (
                    <MoreMenu label={`More for ${entry.title}`} items={[{label: 'Change', onClick: () => void edit(entry.id)}, {label: 'Remove', onClick: () => void run(() => removeEvent({data: {id: entry.id}}), {done: 'Event removed'})}]} />
                  )}
                </HStack>
              }
            />
          ))}
        </List>
      )}
      {editing && <EventDialog initial={editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function EventDialog({initial, onClose}: {initial: EventValues; onClose: () => void}) {
  const {values, set, bind} = useValues(initial);
  return (
    <FormDialog onClose={onClose} title={initial.id ? 'Change the event' : 'Add an event'} subtitle={initial.id ? undefined : 'Everyone on the team is told, here and by email.'} submit={initial.id ? 'Save' : 'Add event'} onSubmit={() => saveEvent({data: values})} done={initial.id ? 'Event saved' : 'Event added'}>
      <TextInput label="What is it" {...bind('title')} hasAutoFocus />
      <DayInput label="Starts" value={values.from} onChange={(day) => { if (!day) return; set('from', day); if (values.to < day) set('to', day); }} />
      <DayInput label="Ends" value={values.to} min={values.from} onChange={(day) => day && set('to', day)} />
      <ClockTimeInput label="Time" isOptional {...bind('time')} />
      <TextInput label="Place" isOptional {...bind('place')} />
      <TextArea label="Note" isOptional rows={3} {...bind('note')} />
    </FormDialog>
  );
}
