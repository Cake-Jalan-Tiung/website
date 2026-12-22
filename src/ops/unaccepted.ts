// A paid order nobody has accepted: the kitchen's tablet is off, asleep or offline, and the
// customer is on their way. The board can't say so itself, so the 5-minute job does, by email,
// once per order every few hours.
import type {Alert} from './alert.server';
import {orderCode} from '../orders/model';
import {isOpenAt} from '../orders/pickup';
import type {Storefront} from '../storefront/model';
import {formatShopTime} from '../storefront/hours';

/** How long the kitchen has to accept an order, and to catch up on the night's orders once the doors open. */
export const ACCEPT_WITHIN_MINUTES = 10;
const PER_RUN = 20;

export type UnacceptedDeps = {
  orders: {unaccepted(paidBefore: Date, limit: number): Promise<{id: string; pickupAt: string; paidAt: string}[]>};
  store: Storefront;
  closedDays: readonly string[];
  alert: (alert: Alert) => Promise<void>;
  now: Date;
};

export async function warnUnaccepted({orders, store, closedDays, alert, now}: UnacceptedDeps): Promise<void> {
  const graceAgo = new Date(now.getTime() - ACCEPT_WITHIN_MINUTES * 60_000);
  // Nobody is asked to accept an order at night: only once the shop is open and has been for as long as the kitchen gets.
  if (!isOpenAt(store, now, closedDays) || !isOpenAt(store, graceAgo, closedDays)) return;
  for (const order of await orders.unaccepted(graceAgo, PER_RUN)) {
    const code = orderCode(order.id);
    await alert({
      key: `unaccepted:${order.id}`,
      subject: `Order ${code} is paid and nobody has accepted it`,
      body: `Order ${code} was paid ${formatShopTime(store.timeZone, order.paidAt, now)} for pick-up ${formatShopTime(store.timeZone, order.pickupAt, now)}, and it is still under New on /staff.\n\nCall the shop on ${store.phone.display}: the kitchen's tablet may be off, asleep or offline.`,
    });
  }
}
