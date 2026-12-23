// What staff control from the kitchen screen: pausing online orders or delivery, telling customers
// the kitchen is busy, closing a day ahead of time, and marking dishes sold out.
import {useState} from 'react';
import {AlertDialog} from '@astryxdesign/core/AlertDialog';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import type {ISODateString} from '@astryxdesign/core/Calendar';
import {DateInput} from '@astryxdesign/core/DateInput';
import {List, ListItem} from '@astryxdesign/core/List';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Switch} from '@astryxdesign/core/Switch';
import {plainDateToISO} from '@astryxdesign/core/utils';
import {storefront} from '../site/content';
import {addDays, dayLabel, shopClock} from '../storefront/hours';
import {Columns, Row, Stack} from '../system/layout';
import {Type} from '../system/Type';
import {BUSY_CHOICES, CLOSE_DAYS_AHEAD, parseBusy, parseDay, type Availability, type CloseFor, type Closure} from './availability';
import {showAvailability, useAvailability} from './availability-store';
import {setAvailability, setBusy, setClosedDay} from './functions';
import s from './orders.module.css';

type Outcome = {ok: true; availability: Availability} | {ok: false; message: string};

type PauseCopy = {pauseToday: string; pauseUntil: string; confirm: string; resume: string; pausedToday: string; pausedUntil: string; meaning: string};

/** What staff can pause: all online ordering, or delivery alone while pick-up goes on. */
const PAUSES = {
  orders: {
    pauseToday: 'Pause for today',
    pauseUntil: 'Pause until I resume',
    confirm: 'Pause online orders until you resume?',
    resume: 'Resume online orders',
    pausedToday: 'Paused for the rest of today',
    pausedUntil: 'Paused until you resume',
    meaning: 'Customers can see the menu but cannot order. Orders already paid stay on the board.',
  },
  delivery: {
    pauseToday: 'Pause delivery for today',
    pauseUntil: 'Pause delivery until I resume',
    confirm: 'Pause delivery until you resume?',
    resume: 'Resume delivery',
    pausedToday: 'Delivery paused for the rest of today',
    pausedUntil: 'Delivery paused until you resume',
    meaning: 'Customers can still order for pick-up. Deliveries already paid still get their rider.',
  },
} as const satisfies Record<string, PauseCopy>;

/** Pausing for today ends by itself. Pausing until resumed does not, and a forgotten one costs days of orders, so it asks first. */
function Pause({copy, paused, change}: {copy: PauseCopy; paused: Closure | null; change: (closeFor: CloseFor | 'open') => Promise<void>}) {
  const [asking, setAsking] = useState(false);
  const [pausing, setPausing] = useState(false);
  const pauseUntilResumed = async () => {
    setPausing(true);
    await change('until-reopened');
    setPausing(false);
    setAsking(false);
  };
  return paused ? (
    <Stack gap="sm">
      <Banner status="warning" title={paused.until ? copy.pausedToday : copy.pausedUntil} description={copy.meaning} />
      <Button variant="primary" label={copy.resume} clickAction={() => change('open')} />
    </Stack>
  ) : (
    <Row gap="sm">
      <Button variant="secondary" label={copy.pauseToday} clickAction={() => change('today')} />
      <Button variant="secondary" label={copy.pauseUntil} onClick={() => setAsking(true)} />
      <AlertDialog
        isOpen={asking}
        onOpenChange={setAsking}
        title={copy.confirm}
        description={`${copy.meaning} It stays paused, tomorrow too, until someone resumes it here.`}
        actionLabel="Pause"
        actionVariant="primary"
        onAction={() => void pauseUntilResumed()}
        isActionLoading={pausing}
      />
    </Row>
  );
}

/** More time before every pick-up, for the rest of the day: gentler than pausing, and it ends by itself. */
function Busy({minutes, change}: {minutes: number; change: (minutes: number) => void}) {
  return (
    <Stack gap="sm">
      <Type role="subhead" as="h3">Kitchen is busy</Type>
      <Type role="body" ink="secondary">
        {minutes > 0
          ? `New orders are offered pick-up from ${storefront.pickup.leadMinutes + minutes} minutes ahead, until the end of today. Orders already placed keep their time.`
          : `New orders are offered pick-up from ${storefront.pickup.leadMinutes} minutes ahead. Add more when the kitchen needs it.`}
      </Type>
      <Row>
        <SegmentedControl label="Extra minutes before pick-up" value={String(minutes)} onChange={(value) => change(Number(value))}>
          <SegmentedControlItem value="0" label="Normal" />
          {BUSY_CHOICES.map((choice) => (
            <SegmentedControlItem key={choice} value={String(choice)} label={`+${choice} min`} />
          ))}
        </SegmentedControl>
      </Row>
    </Stack>
  );
}

const readDay = (day: string) => {
  const date = parseDay(day);
  return date ? dayLabel(storefront.timeZone, date) : day;
};

/** Days off besides the weekly one: no pick-up times are offered on them. */
function ClosedDays({days, change}: {days: readonly string[]; change: (day: string, closed: boolean) => Promise<void>}) {
  const [day, setDay] = useState<ISODateString | undefined>(undefined);
  const today = shopClock(storefront.timeZone);
  return (
    <Stack gap="sm">
      <Type role="subhead" as="h3">Closed days</Type>
      <Type role="body" ink="secondary">For public holidays and days off. Customers can still order for other days. Orders already placed for a day stay on the board.</Type>
      {days.length > 0 ? (
        <List hasDividers edge="flush">
          {days.map((closed) => (
            <ListItem
              key={closed}
              label={readDay(closed)}
              endContent={<Button variant="ghost" label="Open again" aria-label={`Open again on ${readDay(closed)}`} clickAction={() => change(closed, false)} />}
            />
          ))}
        </List>
      ) : null}
      <Row gap="sm" align="end">
        <DateInput label="Day to close" value={day} onChange={setDay} min={plainDateToISO(today)} max={plainDateToISO(addDays(today, CLOSE_DAYS_AHEAD))} weekStartsOn="mon" />
        <Button
          variant="secondary"
          label="Close this day"
          isDisabled={!day}
          clickAction={async () => {
            if (!day) return;
            await change(day, true);
            setDay(undefined);
          }}
        />
      </Row>
    </Stack>
  );
}

export function StaffAvailability() {
  const availability = useAvailability();
  const [error, setError] = useState<string | null>(null);
  /** Shows what the server now has, or why it did not take the change. */
  const settle = async (asked: Promise<Outcome>) => {
    const result = await asked.catch((): Outcome => ({ok: false, message: 'That didn’t go through. Check the wifi and try again.'}));
    if (result.ok) showAvailability(result.availability);
    setError(result.ok ? null : result.message);
  };
  const change = (data: {what?: 'delivery'; dishId?: string; closeFor: CloseFor | 'open'}) => settle(setAvailability({data}));
  return (
    <section className={s.column} aria-labelledby="availability">
      <Stack gap="lg">
        <div role="alert">{error ? <Banner status="error" title={error} /> : null}</div>
        <Columns count={2} gap="xl" align="start">
          <Stack gap="lg">
            <Stack gap="sm">
              <Type role="subhead" as="h2" id="availability">Online ordering</Type>
              <Pause copy={PAUSES.orders} paused={availability.ordersPaused} change={(closeFor) => change({closeFor})} />
            </Stack>
            {availability.delivers ? (
              <Stack gap="sm">
                <Type role="subhead" as="h3">Delivery</Type>
                <Pause copy={PAUSES.delivery} paused={availability.deliveryPaused} change={(closeFor) => change({what: 'delivery', closeFor})} />
              </Stack>
            ) : null}
          </Stack>
          <Stack gap="lg">
            <Busy minutes={availability.busyMinutes} change={(minutes) => void settle(setBusy({data: {minutes: parseBusy(minutes)}}))} />
            <ClosedDays days={availability.closedDays} change={(day, closed) => settle(setClosedDay({data: {day, closed}}))} />
          </Stack>
        </Columns>
        <Stack gap="sm">
          <Type role="subhead" as="h3">Sold out today</Type>
          <Type role="body" ink="secondary">A dish switched on here cannot be ordered online until tomorrow.</Type>
        </Stack>
        <Columns count={3} gap="md" align="start">
          {storefront.categories.map((category) => (
            <Stack key={category.id} gap="sm">
              <Type role="label" as="h4">{category.name}</Type>
              {category.dishes.map((dish) => (
                <Switch
                  key={dish.id}
                  label={dish.name}
                  value={availability.soldOut[dish.id] !== undefined}
                  changeAction={(checked) => change({dishId: dish.id, closeFor: checked ? 'today' : 'open'})}
                />
              ))}
            </Stack>
          ))}
        </Columns>
      </Stack>
    </section>
  );
}
