import {describe, expect, it} from 'vitest';
import {storefront} from '../site/content';
import {OPEN, assertAvailable, availabilityFrom, busySubject, closedDayEnds, closureEnds, daySubject, dishSubject, parseBusy, parseDay} from './availability';
import {CartError, TEST_DISH} from './model';

// 10pm on Monday 23 November in Shah Alam (UTC+8).
const now = new Date('2026-11-23T14:00:00Z');

describe('availabilityFrom', () => {
  it('reads a pause and sold-out dishes, and drops closures that have ended', () => {
    const availability = availabilityFrom(
      [
        {subject: 'orders', until: null},
        {subject: dishSubject('croissant'), until: '2026-11-23T16:00:00Z'},
        {subject: dishSubject('shio-pan'), until: '2026-11-23T13:00:00Z'},
      ],
      now,
    );
    expect(availability).toEqual({ordersPaused: {until: null}, deliveryPaused: null, soldOut: {croissant: {until: '2026-11-23T16:00:00Z'}}, delivers: false, busyMinutes: 0, closedDays: []});
  });

  it('reads a delivery pause apart from an orders pause, and says whether the deploy delivers', () => {
    const availability = availabilityFrom([{subject: 'delivery', until: '2026-11-23T16:00:00Z'}], now, true);
    expect(availability).toMatchObject({ordersPaused: null, deliveryPaused: {until: '2026-11-23T16:00:00Z'}, delivers: true});
  });
});

describe('closed days and a busy kitchen', () => {
  it('reads the days closed ahead, soonest first, and how busy the kitchen is', () => {
    const rows = [
      {subject: daySubject('2026-12-25'), until: '2026-12-25T16:00:00Z'},
      {subject: daySubject('2026-11-24'), until: '2026-11-24T16:00:00Z'},
      {subject: busySubject(30), until: '2026-11-23T16:00:00Z'},
    ];
    expect(availabilityFrom(rows, now)).toMatchObject({closedDays: ['2026-11-24', '2026-12-25'], busyMinutes: 30});
    // Both lapse on their own.
    expect(availabilityFrom(rows, new Date('2026-11-24T16:00:00Z'))).toMatchObject({closedDays: ['2026-12-25'], busyMinutes: 0});
  });

  it('keeps a day closed until it is over on the shop clock', () => {
    expect(closedDayEnds(storefront, '2026-12-25', now)).toBe('2026-12-25T16:00:00.000Z');
    expect(closedDayEnds(storefront, '2026-11-23', now)).toBe('2026-11-23T16:00:00.000Z');
  });

  it('refuses a day that is past, too far off or not a day', () => {
    for (const day of ['2026-11-22', '2027-11-23', '2026-02-30', '25/12/2026', '']) expect(closedDayEnds(storefront, day, now)).toBeNull();
    expect(parseDay('2028-02-29')).toEqual({year: 2028, month: 2, day: 29});
  });

  it('takes only the extra minutes on offer', () => {
    expect([15, 20, '15', undefined].map(parseBusy)).toEqual([15, null, null, null]);
  });
});

describe('closureEnds', () => {
  it('ends "today" at the start of the next shop day, not the next UTC day', () => {
    expect(closureEnds(storefront, 'today', now)).toBe('2026-11-23T16:00:00.000Z');
  });

  it('keeps "until reopened" open-ended', () => {
    expect(closureEnds(storefront, 'until-reopened', now)).toBeNull();
  });
});

describe('assertAvailable', () => {
  const croissant = [{dishId: 'croissant', quantity: 1}];

  it('lets an order through when nothing is closed', () => {
    expect(() => assertAvailable(storefront, croissant, OPEN)).not.toThrow();
  });

  it('refuses every order while online ordering is paused', () => {
    expect(() => assertAvailable(storefront, croissant, {...OPEN, ordersPaused: {until: null}})).toThrow(CartError);
  });

  it('names the sold-out dish', () => {
    expect(() => assertAvailable(storefront, croissant, {...OPEN, soldOut: {croissant: {until: null}}})).toThrow(/Croissant is sold out/);
  });

  it('still lets staff place a test order while paused', () => {
    expect(() => assertAvailable(storefront, [{dishId: TEST_DISH.id, quantity: 1}], {...OPEN, ordersPaused: {until: null}})).not.toThrow();
  });
});
