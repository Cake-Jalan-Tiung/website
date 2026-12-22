import {describe, expect, it} from 'vitest';
import {byDay, toMake} from './board';

const zone = 'Asia/Kuala_Lumpur';
// 2:05pm on Wednesday 25 November in Shah Alam.
const now = new Date('2026-11-25T06:05:00Z');
const order = (id: string, pickupAt: string, arrivedAt: string | null = null) => ({id, pickupAt, arrivedAt});

describe('byDay', () => {
  it('keeps later days apart from today, in order, with yesterday’s leftovers among today’s', () => {
    const groups = byDay(
      [order('saturday', '2026-11-28T01:00:00Z'), order('friday', '2026-11-27T01:00:00Z'), order('today', '2026-11-25T07:00:00Z'), order('yesterday', '2026-11-24T07:00:00Z')],
      zone,
      now,
    );
    expect(groups.map((group) => [group.day, group.orders.map((o) => o.id)])).toEqual([
      [null, ['yesterday', 'today']],
      ['Fri 27 Nov', ['friday']],
      ['Sat 28 Nov', ['saturday']],
    ]);
  });

  it('reads the day on the shop clock: 7am in Shah Alam is still the day before in UTC', () => {
    expect(byDay([order('early', '2026-11-25T23:00:00Z')], zone, now)[0].day).toBe('Tomorrow');
  });

  it('puts a customer at the counter first', () => {
    const [today] = byDay([order('sooner', '2026-11-25T06:10:00Z'), order('here', '2026-11-25T07:00:00Z', '2026-11-25T06:00:00Z')], zone, now);
    expect(today.orders.map((o) => o.id)).toEqual(['here', 'sooner']);
  });
});

describe('toMake', () => {
  it('adds a dish up across orders, most first', () => {
    const line = (dishId: string, quantity: number) => ({dishId, name: dishId, unitSen: 900, quantity});
    expect(toMake([{items: [line('croissant', 2), line('latte', 1)]}, {items: [line('latte', 4)]}]).map((d) => [d.dishId, d.quantity])).toEqual([['latte', 5], ['croissant', 2]]);
  });
});
