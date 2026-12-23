// The kitchen's screen, for a tablet at the counter: new orders ring until accepted, every ticket
// has one action, and the board follows itself (use-board.ts). Signed in with the shop's staff PIN.
import {Fragment, useEffect, useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Card} from '@astryxdesign/core/Card';
import {Link} from '@astryxdesign/core/Link';
import {TextInput} from '@astryxdesign/core/TextInput';
import {formatDistance} from '../delivery/model';
import {storefront} from '../site/content';
import {Label} from '../system/components';
import {Field} from '../system/Field';
import {Columns, Row, Stack} from '../system/layout';
import {Type} from '../system/Type';
import {formatMinutes, formatShopTime, shopClock} from '../storefront/hours';
import {Sections} from '../storefront/sections';
import {advanceOrder, bookRider, staffLogin, staffLogout, type StaffBoardData, type StaffDelivery, type StaffOrder} from './functions';
import type {PosBacklog, PosState} from '../pos/status';
import {byDay, toMake} from './board';
import {isNewOrder, useBoard} from './use-board';
import {FindOrder} from './StaffFind';
import {StaffAvailability} from './StaffAvailability';
import {KITCHEN_COLUMNS, TEST_DISH, kitchenNext, formatRM} from './model';
import {bag} from './bag';
import s from './orders.module.css';
import st from './staff.module.css';

/** Within this many minutes a ticket counts down; further out it shows the time. */
const COUNTDOWN_MINUTES = 90;
/** A tap that never reached the server: the ticket has not moved, and says so. */
const UNREACHED = {ok: false as const, message: 'That didn’t go through. Check the wifi and tap again.'};

/** What the counter needs to know about each sale in StoreHub: mostly that it is there, so it is not rung up again. */
const POS_LINE: Record<PosState, string> = {
  recorded: 'In StoreHub',
  sending: 'Going into StoreHub',
  stuck: 'Not in StoreHub yet',
  'not-a-sale': 'Test order, not sent to StoreHub',
};

const sales = (n: number) => (n === 1 ? '1 web sale' : `${n} web sales`);

/** Shown only when StoreHub is missing something, so the counter neither worries nor rings sales up twice. */
function PosWarnings({backlog}: {backlog: PosBacklog}) {
  const tell = 'The site keeps trying every 5 minutes. If this lasts, tell whoever looks after the website.';
  const oldest = backlog.oldestPaidAt ? `Oldest paid ${formatShopTime(storefront.timeZone, backlog.oldestPaidAt)}. ` : '';
  return (
    <>
      {backlog.unrecorded > 0 ? (
        <Banner
          status="warning"
          title={`${sales(backlog.unrecorded)} not in StoreHub yet`}
          description={`${oldest}Don’t ring web orders up at the counter: they go into StoreHub by themselves once it accepts them. ${tell}`}
        />
      ) : null}
      {backlog.uncancelled > 0 ? (
        <Banner
          status="warning"
          title={`${sales(backlog.uncancelled)} refunded but still counted in StoreHub`}
          description={`StoreHub’s sales totals include the refunded money until the site cancels the sale. ${tell}`}
        />
      ) : null}
    </>
  );
}

function minutesUntil(iso: string, now: number) {
  return Math.round((Date.parse(iso) - now) / 60_000);
}

/** Books a rider now. Keyed by the delivery's state, so a failure's message goes once the state moves on. */
function BookRider({orderId, onMoved}: {orderId: string; onMoved: () => void}) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Row>
        <Button
          variant="secondary"
          label="Book rider now"
          clickAction={async () => {
            const result = await bookRider({data: {id: orderId}}).catch(() => UNREACHED);
            setError(result.ok ? null : result.message);
            onMoved();
          }}
        />
      </Row>
      {error ? <Banner status="error" title={error} /> : null}
    </>
  );
}

/** What a delivery ticket adds: the door it goes to, and where its rider stands. */
function DeliveryDetails({orderId, delivery, onMoved}: {orderId: string; delivery: StaffDelivery; onMoved: () => void}) {
  const {rider} = delivery;
  return (
    <>
      <Stack as="address" gap="none">
        <Type role="body" className={st.wraps}>{[delivery.unit, delivery.address].filter(Boolean).join(', ')}</Type>
        {delivery.note ? <Type role="body" ink="secondary" className={st.wraps}>Rider note: {delivery.note}</Type> : null}
      </Stack>
      <Stack gap="xs">
        {delivery.problem ? (
          <Banner status="warning" title={delivery.line} description={delivery.problem} />
        ) : (
          <Type role="body">
            <strong className={st.medium}>{delivery.line}</strong>
          </Type>
        )}
        {rider ? (
          <Row gap="xs" align="baseline">
            <Type role="body">{[rider.name, rider.plate].filter(Boolean).join(' · ')}</Type>
            {rider.phone ? <Link href={`tel:${rider.phone}`}>{rider.phone}</Link> : null}
          </Row>
        ) : null}
        {delivery.trackUrl ? (
          <Link href={delivery.trackUrl} isExternalLink>
            Open Lalamove map
          </Link>
        ) : null}
        {delivery.canBook ? <BookRider key={delivery.state} orderId={orderId} onMoved={onMoved} /> : null}
      </Stack>
    </>
  );
}

function Ticket({order, isNew, onMoved}: {order: StaffOrder; isNew: boolean; onMoved: () => void}) {
  const [error, setError] = useState<string | null>(null);
  const next = kitchenNext(order.status);
  const minutes = minutesUntil(order.pickupAt, Date.now());
  const {delivery} = order;
  return (
    <Card
      role="article"
      padding={6}
      className={s.staffTicket}
      data-new={isNew ? '' : undefined}
      data-here={order.arrivedAt ? '' : undefined}
      aria-label={`${delivery ? 'Delivery' : 'Order'} ${order.code} for ${order.name}`}
    >
      {delivery ? (
        <Field colour="ink" as="span" className={st.deliveryBar}>
          <Type role="body">
            <strong className={st.medium}>Delivery</strong>
          </Type>
          <Type role="body">{formatDistance(delivery.distanceM)}</Type>
        </Field>
      ) : null}
      <span className={s.ticketHead}>
        <Type role="subhead" as="h3">
          <span className={s.code}>{order.code}</span> · {order.name}
        </Type>
        <Type role="body" className={minutes < 0 ? s.late : undefined}>
          {minutes < 0 ? `Late ${-minutes} min` : minutes <= COUNTDOWN_MINUTES ? `In ${minutes} min` : formatMinutes(shopClock(storefront.timeZone, new Date(order.pickupAt)).minutes)}
        </Type>
      </span>
      {order.arrivedAt ? (
        <span className={s.here}>
          <Type role="body">Customer is here · since {formatMinutes(shopClock(storefront.timeZone, new Date(order.arrivedAt)).minutes)}</Type>
        </span>
      ) : null}
      <ul className={s.items}>
        {order.items.map((item) => (
          <li key={item.dishId}>
            <Type role="body">
              <strong>{item.quantity} ×</strong> {item.name}
            </Type>
          </li>
        ))}
      </ul>
      {order.note ? (
        <span className={s.note}>
          <Type role="body">Note: {order.note}</Type>
        </span>
      ) : null}
      {delivery ? <DeliveryDetails orderId={order.id} delivery={delivery} onMoved={onMoved} /> : null}
      <Row justify="between" align="center" gap="sm">
        <Stack gap="none">
          <Type role="caption" ink="secondary">
            <Link href={`tel:${order.phone}`}>{order.phone}</Link> · {formatRM(order.totalSen)} paid
          </Type>
          {order.pos ? (
            <Type role="caption" ink="secondary" className={order.pos === 'stuck' ? s.late : undefined}>{POS_LINE[order.pos]}</Type>
          ) : null}
        </Stack>
        {next ? (
          <Button
            variant={isNewOrder(order) ? 'primary' : 'secondary'}
            size="lg"
            label={delivery && next.to === 'collected' ? 'Handed to rider' : next.label}
            clickAction={async () => {
              const result = await advanceOrder({data: {id: order.id}}).catch(() => UNREACHED);
              setError(result.ok ? null : result.message);
              onMoved();
            }}
          />
        ) : null}
      </Row>
      {error ? <Banner status="error" title={error} /> : null}
    </Card>
  );
}

function SignIn({onSignedIn}: {onSignedIn: () => void}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const result = await staffLogin({data: {pin}});
      if (result.ok) onSignedIn();
      else setError(result.message);
    } catch {
      setError('Couldn’t reach the site. Check the wifi and try again.');
    }
    setBusy(false);
  };
  return (
    <form className={s.pin} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <Type role="display" as="h1">Kitchen</Type>
      <TextInput label="Staff PIN" type="password" value={pin} onChange={setPin} hasAutoFocus status={error ? {type: 'error', message: error} : undefined} />
      <Button type="submit" variant="primary" size="lg" label="Sign in" isLoading={busy} />
    </form>
  );
}

/** What today still needs, dish by dish, so the kitchen can bake and brew in one go. Worth its room only once orders overlap. */
function ToMake({orders}: {orders: readonly StaffOrder[]}) {
  if (orders.length < 2) return null;
  return (
    <section className={st.toMake} aria-labelledby="to-make">
      <Type role="label" as="h2" id="to-make">To make today</Type>
      <ul className={st.toMakeList}>
        {toMake(orders).map((dish) => (
          <li key={dish.dishId}>
            <Type role="body">
              <strong className={st.medium}>{dish.quantity} ×</strong> {dish.name}
            </Type>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StaffBoard({initial}: {initial: StaffBoardData | null}) {
  const {board, lostSince, refresh, signOut, soundOn, turnOnSound, isFresh} = useBoard(initial);
  const orders = board?.orders ?? [];
  const now = new Date();

  const waiting = orders.filter(isNewOrder).length;
  const here = orders.filter((o) => o.arrivedAt && o.status !== 'collected').length;
  const lost = lostSince !== null;
  useEffect(() => {
    const parts = [lost ? 'not connected' : '', waiting > 0 ? `${waiting} new` : '', here > 0 ? `${here} here` : ''].filter(Boolean);
    document.title = parts.length > 0 ? `(${parts.join(', ')}) Kitchen — ${storefront.name}` : `Kitchen — ${storefront.name}`;
  }, [waiting, here, lost]);

  if (board === null) {
    return (
      <Sections>
        <div className={st.board}>
          <SignIn onSignedIn={() => void refresh({opening: true})} />
        </div>
      </Sections>
    );
  }

  const collected = orders.filter((o) => o.status === 'collected').length;
  const unmade = orders.filter((o) => o.status === 'paid' || o.status === 'accepted');
  const unmadeToday = byDay(unmade, storefront.timeZone, now).find((group) => group.day === null)?.orders ?? [];

  return (
    <Sections>
      <div className={st.board}>
        <Stack gap="lg">
          <Row justify="between" align="center" gap="md">
            <Type role="head" as="h1">Kitchen</Type>
            <Row gap="sm" align="center">
              {soundOn ? <Type role="caption" ink="secondary">Sound on</Type> : <Button variant="primary" label="Turn on sound" onClick={turnOnSound} />}
              <Button
                variant="secondary"
                label={`Test order (${formatRM(Math.round(TEST_DISH.price * 100))})`}
                onClick={() => { bag.clear(); bag.set(TEST_DISH.id, 1); window.location.assign('/checkout'); }}
              />
              <Button variant="ghost" label="Sign out" clickAction={async () => { await staffLogout(); signOut(); }} />
            </Row>
          </Row>
          {/* Rendered empty first, so losing the connection is announced. */}
          <div role="alert">
            {lostSince ? (
              <Banner
                status="error"
                title={`Not connected since ${formatMinutes(shopClock(storefront.timeZone, lostSince).minutes)}. New orders are not showing.`}
                description="Check the tablet’s wifi. The board keeps trying, and catches up by itself once it is back."
              />
            ) : null}
          </div>
          {!soundOn ? <Banner status="info" title="Tap Turn on sound so new orders ring. Browsers keep pages silent until someone taps." /> : null}
          {board.pos ? <PosWarnings backlog={board.pos} /> : null}
          <ToMake orders={unmadeToday} />
          <Columns count={3} gap="md" align="start">
            {KITCHEN_COLUMNS.map((column) => {
              const tickets = orders.filter((o) => o.status === column.status);
              return (
                <section key={column.status} className={s.column} aria-labelledby={`column-${column.status}`}>
                  <Type role="subhead" as="h2" id={`column-${column.status}`}>
                    {column.title} ({tickets.length})
                  </Type>
                  {tickets.length === 0 ? <Type role="body" ink="secondary">Nothing here.</Type> : null}
                  {byDay(tickets, storefront.timeZone, now).map((group) => (
                    <Fragment key={group.key}>
                      {group.day ? (
                        <span className={st.day}>
                          <Label>{group.day} ({group.orders.length})</Label>
                        </span>
                      ) : null}
                      {group.orders.map((order) => (
                        <Ticket key={order.id} order={order} isNew={isFresh(order)} onMoved={() => void refresh()} />
                      ))}
                    </Fragment>
                  ))}
                </section>
              );
            })}
          </Columns>
          <Type role="caption" ink="secondary">
            {collected} collected today.{board.pos ? ' Paid web orders go into StoreHub as sales by themselves. Don’t ring them up at the counter.' : ''}
          </Type>
          <FindOrder />
          <StaffAvailability />
        </Stack>
      </div>
    </Sections>
  );
}
