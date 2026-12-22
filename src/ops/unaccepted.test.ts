import {describe, expect, it} from 'vitest';
import {storefront} from '../site/content';
import type {Alert} from './alert.server';
import {ACCEPT_WITHIN_MINUTES, warnUnaccepted} from './unaccepted';

const waiting = {id: '0f9a2c51-7d3e-4b8a-9e61-3c5d7a2b8e40', pickupAt: '2026-11-25T06:30:00.000Z', paidAt: '2026-11-25T05:50:00.000Z'};

async function run(now: string, closedDays: string[] = []) {
  const alerts: Alert[] = [];
  const asked: Date[] = [];
  await warnUnaccepted({
    orders: {unaccepted: async (paidBefore) => (asked.push(paidBefore), [waiting])},
    store: storefront,
    closedDays,
    alert: async (alert) => void alerts.push(alert),
    now: new Date(now),
  });
  return {alerts, asked};
}

describe('warnUnaccepted', () => {
  it('names the order, its pick-up and the phone to call, and gives the kitchen its ten minutes', async () => {
    // Wednesday 2:05pm in Shah Alam.
    const {alerts, asked} = await run('2026-11-25T06:05:00Z');
    expect(asked[0].getTime()).toBe(Date.parse('2026-11-25T06:05:00Z') - ACCEPT_WITHIN_MINUTES * 60_000);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].key).toBe(`unaccepted:${waiting.id}`);
    expect(alerts[0].body).toContain('for pick-up Today, 2:30pm');
    expect(alerts[0].body).toContain(storefront.phone.display);
  });

  it('stays quiet at night, just after opening, on the weekly day off and on a closed day', async () => {
    for (const now of ['2026-11-25T14:00:00Z', '2026-11-25T00:05:00Z', '2026-11-26T04:00:00Z']) expect((await run(now)).alerts).toEqual([]);
    expect((await run('2026-11-25T06:05:00Z', ['2026-11-25'])).alerts).toEqual([]);
  });
});
