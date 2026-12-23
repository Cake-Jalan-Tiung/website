// The customer's order after paying: a field in the colour of where it is, its code as big as
// the page allows, the steps behind it, then when and where to collect and what is in it. It
// follows the order by itself until it is finished.
import {useEffect, useRef, useState} from 'react';
import {useRouter} from '@tanstack/react-router';
import {Button} from '@astryxdesign/core/Button';
import {Link} from '@astryxdesign/core/Link';
import {storefront} from '../site/content';
import {Cta} from '../storefront/bag';
import {StoreHeader} from '../storefront/sections';
import {Field} from '../system/Field';
import {Label} from '../system/components';
import type {Ground} from '../system/model';
import {Page, Stack} from '../system/layout';
import {Type} from '../system/Type';
import {bag, settleBag} from './bag';
import {useAvailability} from './availability-store';
import {OrderTotal} from './Checkout';
import {arriveForOrder, getOrder, type PublicOrder} from './functions';
import {arrivalOpensAt, canArrive, formatRM, isDormant, type OrderStatus} from './model';
import {journey} from './journey';
import {formatDistance} from '../delivery/model';
import {formatShopTime, midSentence} from '../storefront/hours';
import {orderAgainLines, rememberOrder} from './recent';
import {useNow} from '../storefront/now';
import {install, useInstallWay} from '../storefront/install';
import {InstallSteps} from '../storefront/install-offer';
import s from './orders.module.css';

const POLL_MS = 4000;
/** Expired and cancelled orders are checked only now and then, for a late payment. */
const DORMANT_POLL_MS = 60_000;
/** Without an answer for this long, the page stops saying it updates by itself. */
const LOST_AFTER_MS = 20_000;
/** How far past its pick-up time an order may run before the page says so. */
const OVERDUE_AFTER_MS = 5 * 60_000;

/**
 * Ready is the moment the customer is waiting for, so it is the one status on cobalt; the kitchen
 * steps before it are its pale wash. Cream-400 is avoided: it reads as the warning banner's colour.
 */
const GROUND: Record<OrderStatus, Exclude<Ground, 'paper'>> = {
  awaiting_payment: 'cream-100',
  paid: 'blue-50',
  accepted: 'blue-50',
  ready: 'blue',
  collected: 'cream-100',
  expired: 'chalk',
  cancelled: 'chalk',
  refunded: 'chalk',
};

/** A delivery's ground: on its way is the moment the customer waits for, so it is the one on cobalt; ready is only a step towards it. */
const deliveryGround = (status: OrderStatus, reached: number): Exclude<Ground, 'paper'> =>
  reached === 2 ? 'blue' : reached === 3 ? 'cream-100' : status === 'ready' ? 'blue-50' : GROUND[status];

export function OrderStatusPage({initial}: {initial: PublicOrder}) {
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const trip = journey(order);
  const finished = trip.finished;

  const [lost, setLost] = useState(false);
  useEffect(() => {
    if (finished) return;
    let heardAt = Date.now();
    const ask = () => {
      // A page nobody is looking at asks nothing; it asks the moment it is looked at again.
      if (document.visibilityState !== 'visible') return;
      getOrder({data: {id: order.id}}).then(
        (next) => {
          heardAt = Date.now();
          setLost(false);
          // A poll sent before I'm here can land after it; what the customer has said stays said.
          if (next) setOrder((was) => ({...next, arrivedAt: next.arrivedAt ?? was.arrivedAt}));
        },
        () => setLost(Date.now() - heardAt >= LOST_AFTER_MS),
      );
    };
    const onReturn = () => {
      if (document.visibilityState !== 'visible') return;
      // The time away was the page's own silence, not a lost connection.
      heardAt = Date.now();
      ask();
    };
    const timer = window.setInterval(ask, isDormant(order.status) ? DORMANT_POLL_MS : POLL_MS);
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('online', ask);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('online', ask);
    };
  }, [order.id, order.status, finished]);

  const reached = trip.reached;
  const inKitchen = reached >= 0;
  // Once the money is in, the bag that paid for it has done its job, and the order is one to come back to.
  useEffect(() => {
    if (!inKitchen) return;
    rememberOrder(order, settleBag(order.id) !== null);
    // The order's id, code, pick-up and items never change, so its first paid sighting is the one that counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inKitchen, order.id]);
  const availability = useAvailability();
  const again = orderAgainLines(order.items, availability);

  const copy = trip;
  // The tab's title says where the order is, so a glance at the tabs answers "is it ready?".
  useEffect(() => {
    document.title = `${copy.title} · ${order.code} — ${storefront.name}`;
  }, [copy.title, order.code]);
  // Ready, or on its way, is the moment the customer waits for: a phone that can buzz, buzzes once.
  const moment = order.delivery ? order.delivery.state === 'on_the_way' : order.status === 'ready';
  const was = useRef(moment);
  useEffect(() => {
    if (moment && !was.current) navigator.vibrate?.([120, 80, 120]);
    was.current = moment;
  }, [moment]);

  const ground = order.delivery ? deliveryGround(order.status, reached) : GROUND[order.status];
  const delivery = order.delivery;
  // Past its time and not marked ready: the page says so, rather than "Being prepared" to someone standing at the counter.
  const now = useNow();
  const overdue = !delivery && now !== null && (order.status === 'paid' || order.status === 'accepted') && now.getTime() - Date.parse(order.pickupAt) > OVERDUE_AFTER_MS;
  const retry = isDormant(order.status);

  return (
    <Page top={<StoreHeader store={storefront} mode="focus" />}>
      <Field colour={ground} outlined={false} className={s.ticket} data-ground={ground}>
        <div className={s.ticketInner}>
          <Stack gap="xs">
            <Label ink="secondary">Order · {order.firstName}</Label>
            <Type role="display" as="p" className={s.bigCode}>{order.code}</Type>
          </Stack>
          <Stack gap="xs">
            <Type role="head" as="h1" aria-live="polite">{copy.title}</Type>
            <Type role="body" as="p">
              {overdue ? (
                <>
                  Your pick-up time has passed and the kitchen hasn’t marked it ready yet. Ask at the counter, or call <Link href={storefront.phone.href}>{storefront.phone.display}</Link>.
                </>
              ) : (
                copy.line
              )}
            </Type>
            {inKitchen && !finished ? (
              <span className={s.live} data-lost={lost ? '' : undefined} role="status">
                <Type role="caption" ink="secondary">{lost ? 'Not updating: no connection. It carries on by itself once you’re back online.' : 'Updates by itself'}</Type>
              </span>
            ) : null}
          </Stack>
          {inKitchen ? (
            <ol className={s.progress} aria-label="Progress">
              {trip.steps.map((label, index) => (
                <li key={label} data-done={index <= reached ? '' : undefined} aria-current={index === reached ? 'step' : undefined}>
                  <Type role="caption">{label}</Type>
                </li>
              ))}
            </ol>
          ) : null}
          {inKitchen && !finished && !delivery ? <Arrival order={order} onArrived={setOrder} /> : null}
          {delivery?.trackUrl ? (
            <Link href={delivery.trackUrl} isExternalLink>
              Follow the ride on the map
            </Link>
          ) : null}
          {finished && order.status === 'collected' && again.length > 0 ? (
            <Cta
              onClick={() => {
                bag.include(again);
                void router.navigate({href: '/checkout'});
              }}
            >
              Order the same again
            </Cta>
          ) : null}
          {retry ? <Cta href="/checkout">Pay again</Cta> : null}
          {order.status === 'awaiting_payment' ? <Link href="/checkout">Left the payment page? Pay again from checkout</Link> : null}
        </div>
      </Field>

      <div className={s.details}>
        {delivery ? (
          <section className={s.block} aria-labelledby="delivery">
            <Label ink="secondary" as="h2" id="delivery">{retry ? 'Delivery, once paid' : 'Delivery'}</Label>
            <Type role="subhead" as="p">
              {delivery.state === 'delivered' ? 'Delivered' : formatShopTime(storefront.timeZone, delivery.arrivesAt).replace(', ', ', about ')}
            </Type>
            <Type role="body">{delivery.address}</Type>
            {delivery.rider ? <Type role="body">Your rider: {delivery.rider}</Type> : null}
            <Type role="caption" ink="secondary">
              Leaves the shop {midSentence(formatShopTime(storefront.timeZone, order.pickupAt))}. Questions? Call <Link href={storefront.phone.href}>{storefront.phone.display}</Link> and give the code {order.code}.
            </Type>
          </section>
        ) : (
          <section className={s.block} aria-labelledby="pickup">
            <Label ink="secondary" as="h2" id="pickup">{retry ? 'Pick-up, once paid' : 'Pick-up'}</Label>
            <Type role="subhead" as="p">{formatShopTime(storefront.timeZone, order.pickupAt)}</Type>
            <Type role="body">{storefront.address.join(', ')}</Type>
            <Link href={storefront.mapHref} isExternalLink>Open in Google Maps</Link>
            <Type role="caption" ink="secondary">
              Questions? Call <Link href={storefront.phone.href}>{storefront.phone.display}</Link> and give the code {order.code}.
            </Type>
          </section>
        )}

        {inKitchen || finished ? <InstallCard /> : null}

        <section className={s.block} aria-labelledby="items">
          <Label ink="secondary" as="h2" id="items">Your order</Label>
          <ul className={s.items}>
            {order.items.map((item) => (
              <li key={item.dishId} className={s.itemLine}>
                <Type role="body">{item.quantity} × {item.name}</Type>
                <Type role="body" className={s.money}>{formatRM(item.unitSen * item.quantity)}</Type>
              </li>
            ))}
            {delivery ? (
              <li className={s.itemLine}>
                <Type role="body">Delivery · {formatDistance(delivery.distanceM)}</Type>
                <Type role="body" className={s.money}>{formatRM(delivery.feeSen)}</Type>
              </li>
            ) : null}
          </ul>
          <OrderTotal totalSen={order.totalSen} />
        </section>
      </div>
    </Page>
  );
}

const INSTALL_DISMISSED_KEY = 'cjt.install.dismissed';

/**
 * Offers the app once the order is paid, when a customer has a reason to come back: the order
 * itself, then the next one. Not now puts it away on this device; the footer still offers it.
 */
function InstallCard() {
  const way = useInstallWay();
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => setDismissed(window.localStorage.getItem(INSTALL_DISMISSED_KEY) !== null), []);
  if (dismissed || (way !== 'prompt' && way !== 'ios')) return null;
  const dismiss = () => {
    window.localStorage.setItem(INSTALL_DISMISSED_KEY, new Date().toISOString());
    setDismissed(true);
  };
  return (
    <section className={s.block} aria-labelledby="install">
      <Label ink="secondary" as="h2" id="install">On your phone</Label>
      <Type role="subhead" as="p">Add {storefront.shortName ?? storefront.name} to your home screen</Type>
      <Type role="body">Come back to this order from there, and order again next time. The menu opens even without a signal.</Type>
      {way === 'prompt' ? (
        <Cta onClick={() => void install()}>Install the app</Cta>
      ) : (
        <Type role="body">
          <InstallSteps />
        </Type>
      )}
      <span className={s.textStart}>
        <Button variant="ghost" label="Not now" onClick={dismiss} />
      </span>
    </section>
  );
}

/**
 * "I'm here": one tap at the shop and the counter's board marks the order and rings, so it is
 * handed over without a queue. Once said, it stays said.
 */
function Arrival({order, onArrived}: {order: PublicOrder; onArrived: (order: PublicOrder) => void}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const said = useRef<HTMLParagraphElement>(null);
  const now = useNow();
  if (!now) return null;
  const open = canArrive(order.status, order.pickupAt, now);
  // "today, 7:50am": the day as part of a sentence.
  const opensAt = formatShopTime(storefront.timeZone, arrivalOpensAt(order.pickupAt).toISOString(), now).replace(/^(Today|Tomorrow)/, (day) => day.toLowerCase());
  const arrive = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const next = await arriveForOrder({data: {id: order.id}});
      if (next?.arrivedAt) {
        onArrived(next);
        // The button goes once it has been said, so focus moves to what replaced it.
        requestAnimationFrame(() => said.current?.focus());
      } else setFailed(true);
    } catch {
      setFailed(true);
    }
    setBusy(false);
  };
  return (
    <Stack gap="xs">
      {!order.arrivedAt && open ? <Cta busy={busy} onClick={arrive}>I’m here</Cta> : null}
      {/* Rendered before the tap, so its words are announced when they arrive. */}
      <p role="status" ref={said} tabIndex={-1} className={s.said}>
        {order.arrivedAt ? (
          <Type role="body" className={s.arrived}>
            The counter knows you’re here. {order.status === 'ready' ? 'Your order is waiting.' : 'We’ll call your name as soon as it’s ready.'}
          </Type>
        ) : null}
      </p>
      {order.arrivedAt ? null : (
        <Type role="caption" ink="secondary">
          {failed ? 'That didn’t go through. Try again, or give your code at the counter.' : open ? 'Tap when you reach the shop, and the counter will know.' : `I’m here opens ${opensAt}, or as soon as your order is ready. Tap it at the shop and the counter will know.`}
        </Type>
      )}
    </Stack>
  );
}
