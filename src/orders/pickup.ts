// Pick-up times: every slot the shop can honour, read on the shop's own clock.
import type {Storefront} from '../storefront/model';
import {addDays, dateKey, dayLabel, formatMinutes, shopClock, shopInstant, toMinutes, type Span} from '../storefront/hours';

/** `date` groups slots by day; `day` and `time` are what the customer reads. */
export type Slot = {at: string; date: string; day: string; time: string};

/**
 * What narrows the slots beyond the shop's week: the cart's serving window, the minutes a busy
 * kitchen adds to every order, and the days staff have closed (as `dateKey` writes them).
 */
export type Limits = {window?: Span; busyMinutes?: number; closedDays?: readonly string[]};

/** Open slots from now, `leadMinutes` out (more while the kitchen is busy), inside opening hours and the cart's serving window. */
export function pickupSlots(store: Storefront, now: Date, {window, busyMinutes = 0, closedDays = []}: Limits = {}): Slot[] {
  const {leadMinutes, slotMinutes, daysAhead} = store.pickup;
  const earliest = now.getTime() + (leadMinutes + busyMinutes) * 60_000;
  const today = shopClock(store.timeZone, now);
  const slots: Slot[] = [];
  for (let offset = 0; offset <= daysAhead; offset++) {
    const date = addDays(today, offset);
    const open = store.week[(today.dayIndex + offset) % 7]?.open;
    if (!open || closedDays.includes(dateKey(date))) continue;
    const from = Math.max(toMinutes(open[0]), window ? toMinutes(window[0]) : 0);
    const to = Math.min(toMinutes(open[1]), window ? toMinutes(window[1]) : 24 * 60);
    const day = dayLabel(store.timeZone, date, now);
    // One clock read per day; a zone that changes its clock mid-day would need one per slot.
    const midnight = shopInstant(store.timeZone, date, 0).getTime();
    for (let minutes = from; minutes <= to - slotMinutes; minutes += slotMinutes) {
      const at = midnight + minutes * 60_000;
      if (at >= earliest) slots.push({at: new Date(at).toISOString(), date: dateKey(date), day, time: formatMinutes(minutes)});
    }
  }
  return slots;
}

/** Whether `at` is still one of the offered slots; the server checks this again when the order is placed. */
export const isOpenSlot = (store: Storefront, now: Date, at: string, limits?: Limits) =>
  pickupSlots(store, now, limits).some((slot) => slot.at === at);

/** Whether the shop's door is open at `now`, on its own clock. */
export function isOpenAt(store: Storefront, now: Date, closedDays: readonly string[] = []) {
  const clock = shopClock(store.timeZone, now);
  if (closedDays.includes(dateKey(clock))) return false;
  const open = store.week[clock.dayIndex]?.open;
  return open !== null && open !== undefined && clock.minutes >= toMinutes(open[0]) && clock.minutes < toMinutes(open[1]);
}

/**
 * What a customer can count on before they reach checkout: whether the shop is open now and the
 * soonest pick-up for what they want ("Pick-up today from 2:15pm"). Null when nothing can be
 * picked up in the days offered.
 */
export function pickupPromise(store: Storefront, now: Date, limits: Limits = {}): {isOpen: boolean; soonest: string} | null {
  const [first] = pickupSlots(store, now, limits);
  if (!first) return null;
  const day = first.day === 'Today' || first.day === 'Tomorrow' ? first.day.toLowerCase() : first.day;
  return {isOpen: isOpenAt(store, now, limits.closedDays), soonest: `Pick-up ${day} from ${first.time}`};
}
