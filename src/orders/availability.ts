// What can be ordered right now, as staff set it from the kitchen screen: online ordering can be
// paused, and a dish can be sold out. Both end on their own (at the start of the next shop day)
// unless staff choose "until I turn it back on". A day can be closed ahead (a public holiday), and
// a busy kitchen can ask for more time before every pick-up for the rest of the day.
import {addDays, dateKey, shopClock, shopInstant, type ShopDate} from '../storefront/hours';
import {list} from '../lib/format';
import type {Storefront} from '../storefront/model';
import {CartError, TEST_DISH, orderableDish, type CartLine} from './model';

/** `until` is when it opens again by itself; null means only staff open it. */
export type Closure = {until: string | null};
/** `delivers` is whether this deploy has a courier at all; `deliveryPaused` is staff stopping delivery while pick-up goes on. */
export type Availability = {
  ordersPaused: Closure | null;
  deliveryPaused: Closure | null;
  soldOut: Record<string, Closure>;
  delivers: boolean;
  /** Minutes a busy kitchen adds before the soonest pick-up; 0 when it is not. */
  busyMinutes: number;
  /** Days the shop is shut besides its week ("2026-12-25"), soonest first. */
  closedDays: readonly string[];
};

export const OPEN: Availability = {ordersPaused: null, deliveryPaused: null, soldOut: {}, delivers: false, busyMinutes: 0, closedDays: []};

/** How long staff close something for. */
export type CloseFor = 'today' | 'until-reopened';
export const parseCloseFor = (text: string): CloseFor | null => (text === 'today' || text === 'until-reopened' ? text : null);

/** The extra minutes staff can ask for while the kitchen is busy. */
export const BUSY_CHOICES = [15, 30, 45, 60] as const;
export type BusyMinutes = (typeof BUSY_CHOICES)[number];
export const parseBusy = (value: unknown): BusyMinutes | null => BUSY_CHOICES.find((minutes) => minutes === value) ?? null;

/** How far ahead staff can close a day. */
export const CLOSE_DAYS_AHEAD = 180;

/** "2026-12-25" as a calendar day, or null for anything that is not one. */
export function parseDay(text: string): ShopDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const date = {year: Number(match[1]), month: Number(match[2]), day: Number(match[3])};
  // 30 February rolls over to March, so it does not come back as it was written.
  return dateKey(addDays(date, 0)) === text ? date : null;
}

/** When a closed day's row lapses: once the day is over on the shop's clock. Null for a day staff cannot close: past, or too far off. */
export function closedDayEnds(store: Storefront, day: string, now: Date): string | null {
  const date = parseDay(day);
  const today = shopClock(store.timeZone, now);
  if (!date || day < dateKey(today) || day > dateKey(addDays(today, CLOSE_DAYS_AHEAD))) return null;
  return shopInstant(store.timeZone, addDays(date, 1), 0).toISOString();
}

/** A closure row as stored: `orders`, `delivery`, `dish:<id>`, `day:<date>`, or `busy:<minutes>`. */
export type ClosureRow = {subject: string; until: string | null};
export const ORDERS_SUBJECT = 'orders';
export const DELIVERY_SUBJECT = 'delivery';
export const dishSubject = (dishId: string) => `dish:${dishId}`;
export const daySubject = (day: string) => `day:${day}`;
export const busySubject = (minutes: BusyMinutes) => `busy:${minutes}`;

/** The rows still in force at `now`, as the site reads them. */
export function availabilityFrom(rows: readonly ClosureRow[], now: Date, delivers = false): Availability {
  const live = rows.filter((row) => row.until === null || Date.parse(row.until) > now.getTime());
  const soldOut: Record<string, Closure> = {};
  let ordersPaused: Closure | null = null;
  let deliveryPaused: Closure | null = null;
  let busyMinutes = 0;
  const closedDays: string[] = [];
  for (const row of live) {
    if (row.subject === ORDERS_SUBJECT) ordersPaused = {until: row.until};
    else if (row.subject === DELIVERY_SUBJECT) deliveryPaused = {until: row.until};
    else if (row.subject.startsWith('dish:')) soldOut[row.subject.slice('dish:'.length)] = {until: row.until};
    else if (row.subject.startsWith('day:')) closedDays.push(row.subject.slice('day:'.length));
    // One level is in force at a time; should two rows ever stand, the kitchen gets the longer.
    else if (row.subject.startsWith('busy:')) busyMinutes = Math.max(busyMinutes, parseBusy(Number(row.subject.slice('busy:'.length))) ?? 0);
  }
  return {ordersPaused, deliveryPaused, soldOut, delivers, busyMinutes, closedDays: closedDays.sort()};
}

/** When a closure made at `now` for `closeFor` ends: the start of the shop's next day, or never. */
export function closureEnds(store: Storefront, closeFor: CloseFor, now: Date): string | null {
  if (closeFor === 'until-reopened') return null;
  return shopInstant(store.timeZone, addDays(shopClock(store.timeZone, now), 1), 0).toISOString();
}

/**
 * Refuses a cart the shop cannot take right now. The staff test order goes through a pause,
 * so a real payment can still be tried while the shop is closed to customers.
 */
export function assertAvailable(store: Storefront, cart: readonly CartLine[], availability: Availability) {
  const isTest = cart.some((line) => line.dishId === TEST_DISH.id);
  if (availability.ordersPaused && !isTest) {
    throw new CartError('Online orders are paused. You can still order at the counter.');
  }
  const soldOut = cart.flatMap((line) => {
    const dish = orderableDish(store, line.dishId);
    return dish && availability.soldOut[dish.id] ? [dish] : [];
  });
  if (soldOut.length > 0) {
    const names = list(soldOut.map((dish) => dish.name));
    throw new CartError(`${names} ${soldOut.length === 1 ? 'is' : 'are'} sold out. Remove ${soldOut.length === 1 ? 'it' : 'them'} to carry on.`);
  }
}
