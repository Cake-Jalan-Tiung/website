// How the kitchen's board is laid out, apart from how it is drawn: which orders are for today and
// which for a later day, and how many of each dish today still needs.
import type {PricedLine} from './model';
import {dateKey, dayLabel, shopClock} from '../storefront/hours';

type Due = {pickupAt: string; arrivedAt: string | null};

/** A run of tickets under one heading; `day` is null for today's (and anything late from before), which needs none. */
export type DayGroup<T> = {key: string; day: string | null; orders: T[]};

/**
 * A column's tickets by the day they are for, today first, so tomorrow's cakes never sit among
 * today's. A customer at the counter goes to the top of their day; the rest keep pick-up order.
 */
export function byDay<T extends Due>(orders: readonly T[], timeZone: string, now: Date): DayGroup<T>[] {
  const today = dateKey(shopClock(timeZone, now));
  const groups = new Map<string, DayGroup<T>>([['today', {key: 'today', day: null, orders: []}]]);
  for (const order of [...orders].sort((a, b) => Number(b.arrivedAt !== null) - Number(a.arrivedAt !== null) || Date.parse(a.pickupAt) - Date.parse(b.pickupAt))) {
    const date = shopClock(timeZone, new Date(order.pickupAt));
    const later = dateKey(date) > today;
    const key = later ? dateKey(date) : 'today';
    const group = groups.get(key) ?? {key, day: dayLabel(timeZone, date, now), orders: []};
    group.orders.push(order);
    groups.set(key, group);
  }
  // Sorted keys put dates in order; "today" goes first by name.
  return [...groups.values()].filter((group) => group.orders.length > 0).sort((a, b) => (a.day === null ? -1 : b.day === null ? 1 : a.key.localeCompare(b.key)));
}

/** How many of each dish these orders need between them, most first. */
export function toMake(orders: readonly {items: readonly PricedLine[]}[]): {dishId: string; name: string; quantity: number}[] {
  const totals = new Map<string, {dishId: string; name: string; quantity: number}>();
  for (const {dishId, name, quantity} of orders.flatMap((order) => order.items)) {
    totals.set(dishId, {dishId, name, quantity: quantity + (totals.get(dishId)?.quantity ?? 0)});
  }
  return [...totals.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
}
