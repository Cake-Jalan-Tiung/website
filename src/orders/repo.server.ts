// Orders in D1. Every status change is one guarded UPDATE (`WHERE status IN <allowed from>`),
// so a repeated or late event changes nothing instead of moving an order backwards.
import {ARRIVAL_OPENS_MINUTES, KITCHEN_STATUSES, ORDER_STATUSES, SOLD_STATUSES, TEST_DISH, allowedFrom, statusForPayment, type Customer, type OrderStatus, type PricedCart, type PricedLine} from './model';
import type {ConfirmedEvent} from '../payments/provider';
import type {PosSale} from '../pos/sale';
import type {PosBacklog} from '../pos/status';
import {busySubject, type BusyMinutes, type ClosureRow} from './availability';
import {insertDelivery, toDelivery, type DeliveryRecord, type DeliveryRow} from '../delivery/repo.server';
import type {DropOff} from '../delivery/model';

export type OrderRow = {
  id: string;
  status: OrderStatus;
  pickupAt: string;
  customer: Customer;
  totalSen: number;
  purchaseId: string | null;
  createdAt: string;
  paidAt: string | null;
  /** When the sale reached the POS; null until it has. */
  posRecordedAt: string | null;
  /** When the customer said they were at the shop; null until they have. */
  arrivedAt: string | null;
  items: PricedLine[];
  /** Where it goes and how the ride stands; null for an order collected at the counter. */
  delivery: DeliveryRow | null;
};

type OrderRecord = {
  id: string; status: string; pickup_at: string; customer_name: string; phone: string; email: string; note: string;
  total_sen: number; purchase_id: string | null; created_at: string; paid_at: string | null; pos_recorded_at: string | null;
  arrived_at: string | null;
};
type ItemRecord = {order_id: string; dish_id: string; name: string; unit_sen: number; quantity: number};

function toRow(record: OrderRecord, items: ItemRecord[], deliveries: readonly DeliveryRecord[] = []): OrderRow {
  const status = ORDER_STATUSES.find((s) => s === record.status);
  if (!status) throw new Error(`order ${record.id} has unknown status ${record.status}`);
  const delivery = deliveries.find((found) => found.order_id === record.id);
  return {
    id: record.id,
    status,
    pickupAt: record.pickup_at,
    customer: {name: record.customer_name, phone: record.phone, email: record.email, note: record.note},
    totalSen: record.total_sen,
    purchaseId: record.purchase_id,
    createdAt: record.created_at,
    paidAt: record.paid_at,
    posRecordedAt: record.pos_recorded_at,
    arrivedAt: record.arrived_at ?? null,
    items: items.filter((item) => item.order_id === record.id).map((item) => ({dishId: item.dish_id, name: item.name, unitSen: item.unit_sen, quantity: item.quantity})),
    delivery: delivery ? toDelivery(delivery) : null,
  };
}

const placeholders = (values: readonly unknown[]) => values.map(() => '?').join(', ');

/** Sold orders that should be a POS sale and are not yet one. Staff test orders are real payments but not sales. */
const UNRECORDED = `status IN (${placeholders(SOLD_STATUSES)}) AND paid_at IS NOT NULL AND pos_recorded_at IS NULL
  AND id NOT IN (SELECT order_id FROM order_items WHERE dish_id = ?)`;
const UNRECORDED_BINDS = [...SOLD_STATUSES, TEST_DISH.id];
/** Refunded orders whose POS sale still stands. */
const UNCANCELLED = `status = 'refunded' AND pos_recorded_at IS NOT NULL AND pos_cancelled_at IS NULL`;

export function ordersRepo(db: D1Database, shopId: string) {
  const move = async (id: string, to: OrderStatus, now: Date): Promise<boolean> => {
    const from = allowedFrom(to);
    const stamp = now.toISOString();
    const result = await db
      .prepare(
        `UPDATE orders SET status = ?, updated_at = ?, paid_at = CASE WHEN ? = 'paid' THEN ? ELSE paid_at END
         WHERE id = ? AND shop_id = ? AND status IN (${placeholders(from)})`,
      )
      .bind(to, stamp, to, stamp, id, shopId, ...from)
      .run();
    return result.meta.changes > 0;
  };

  return {
    move,

    /** A delivery's fee is charged with the food: `total_sen` is both, and its row holds the fee. */
    async create(input: {id: string; cart: PricedCart; customer: Customer; pickupAt: string; paymentMethod: string; now: Date; delivery?: {dropOff: DropOff; distanceM: number; feeSen: number}}) {
      const now = input.now.toISOString();
      const totalSen = input.cart.totalSen + (input.delivery?.feeSen ?? 0);
      await db.batch([
        db
          .prepare(
            `INSERT INTO orders (id, shop_id, status, pickup_at, customer_name, phone, email, note, total_sen, payment_method, created_at, updated_at)
             VALUES (?, ?, 'awaiting_payment', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(input.id, shopId, input.pickupAt, input.customer.name, input.customer.phone, input.customer.email, input.customer.note, totalSen, input.paymentMethod, now, now),
        ...input.cart.lines.map((line) =>
          db.prepare('INSERT INTO order_items (order_id, dish_id, name, unit_sen, quantity) VALUES (?, ?, ?, ?, ?)').bind(input.id, line.dishId, line.name, line.unitSen, line.quantity),
        ),
        ...(input.delivery ? [insertDelivery(db, input.id, input.delivery, now)] : []),
      ]);
    },

    /** The customer is at the shop. Only once, only while the kitchen has the order, only as `canArrive` allows, and never for a delivery. */
    async arrive(id: string, now: Date): Promise<boolean> {
      // pickup_at is stored as toISOString(), so the strings compare as the instants do.
      const opensBy = new Date(now.getTime() + ARRIVAL_OPENS_MINUTES * 60_000).toISOString();
      const result = await db
        .prepare(
          `UPDATE orders SET arrived_at = ? WHERE id = ? AND shop_id = ? AND arrived_at IS NULL
           AND status IN (${placeholders(KITCHEN_STATUSES)}) AND (status = 'ready' OR pickup_at <= ?)
           AND id NOT IN (SELECT order_id FROM deliveries)`,
        )
        .bind(now.toISOString(), id, shopId, ...KITCHEN_STATUSES, opensBy)
        .run();
      return result.meta.changes > 0;
    },

    async attachPurchase(id: string, purchaseId: string) {
      await db.prepare('UPDATE orders SET purchase_id = ? WHERE id = ? AND shop_id = ?').bind(purchaseId, id, shopId).run();
    },

    async get(id: string): Promise<OrderRow | null> {
      // All reads at once: the items and delivery queries need only the id.
      const [record, items, delivery] = await Promise.all([
        db.prepare('SELECT * FROM orders WHERE id = ? AND shop_id = ?').bind(id, shopId).first<OrderRecord>(),
        db.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(id).all<ItemRecord>(),
        db.prepare('SELECT * FROM deliveries WHERE order_id = ?').bind(id).all<DeliveryRecord>(),
      ]);
      return record ? toRow(record, items.results, delivery.results) : null;
    },

    /** Orders the kitchen is working on, soonest pick-up first, plus those collected since `since`. */
    async kitchen(since: Date): Promise<OrderRow[]> {
      const where = `shop_id = ? AND (status IN (${placeholders(KITCHEN_STATUSES)}) OR (status = 'collected' AND updated_at >= ?))`;
      const binds = [shopId, ...KITCHEN_STATUSES, since.toISOString()];
      const [orders, items, deliveries] = await Promise.all([
        db.prepare(`SELECT * FROM orders WHERE ${where} ORDER BY pickup_at`).bind(...binds).all<OrderRecord>(),
        db.prepare(`SELECT * FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE ${where})`).bind(...binds).all<ItemRecord>(),
        db.prepare(`SELECT * FROM deliveries WHERE order_id IN (SELECT id FROM orders WHERE ${where})`).bind(...binds).all<DeliveryRecord>(),
      ]);
      return orders.results.map((record) => toRow(record, items.results, deliveries.results));
    },

    /**
     * Applies a verified payment event to the order it names. Every copy is applied, not only
     * the first: moves are guarded, so a retry after a failed move still lands and a duplicate
     * changes nothing. Returns false when the event is not for one of this shop's purchases.
     */
    async applyPayment(event: ConfirmedEvent, body: string, now: Date): Promise<boolean> {
      const order = await db.prepare('SELECT purchase_id FROM orders WHERE id = ? AND shop_id = ?').bind(event.orderId, shopId).first<{purchase_id: string | null}>();
      if (!order || order.purchase_id !== event.purchaseId) return false;
      await db
        .prepare('INSERT OR IGNORE INTO payment_events (id, order_id, kind, received_at, body) VALUES (?, ?, ?, ?, ?)')
        .bind(event.eventId, event.orderId, event.state, now.toISOString(), body)
        .run();
      const to = statusForPayment(event.state);
      if (to) await move(event.orderId, to, now);
      return true;
    },

    /** Paid before `paidBefore` and still not accepted by the kitchen, soonest pick-up first. Staff test orders are not waited on. */
    async unaccepted(paidBefore: Date, limit: number): Promise<{id: string; pickupAt: string; paidAt: string}[]> {
      const rows = await db
        .prepare(
          `SELECT id, pickup_at, paid_at FROM orders WHERE shop_id = ? AND status = 'paid' AND paid_at < ?
             AND id NOT IN (SELECT order_id FROM order_items WHERE dish_id = ?) ORDER BY pickup_at LIMIT ?`,
        )
        .bind(shopId, paidBefore.toISOString(), TEST_DISH.id, limit)
        .all<{id: string; pickup_at: string; paid_at: string}>();
      return rows.results.map((row) => ({id: row.id, pickupAt: row.pickup_at, paidAt: row.paid_at}));
    },

    /** Orders that were paid for, by the start of their code, part of the name or part of the phone, newest first. */
    async find(query: string, limit: number): Promise<OrderRow[]> {
      // LIKE's own wildcards in what was typed are matched as themselves.
      const literal = (text: string) => text.replace(/[\\%_]/g, (character) => `\\${character}`);
      const digits = query.replace(/\D/g, '').replace(/^(?:60|0)/, '');
      const match = [`id LIKE ? ESCAPE '\\'`, `customer_name LIKE ? ESCAPE '\\'`];
      const binds = [`${literal(query.toLowerCase())}%`, `%${literal(query)}%`];
      // Four digits are enough to mean a phone; fewer would match almost every order.
      if (digits.length >= 4) {
        match.push('phone LIKE ?');
        binds.push(`%${digits}%`);
      }
      const ids = await db
        .prepare(`SELECT id FROM orders WHERE shop_id = ? AND paid_at IS NOT NULL AND (${match.join(' OR ')}) ORDER BY paid_at DESC LIMIT ?`)
        .bind(shopId, ...binds, limit)
        .all<{id: string}>();
      const found = await Promise.all(ids.results.map((row) => this.get(row.id)));
      return found.filter((order): order is OrderRow => order !== null);
    },

    /**
     * What the scheduled sweep asks the provider about: orders still waiting for payment, then
     * expired or cancelled ones placed since `lateSince` that late money could still reach,
     * oldest first within each.
     */
    async awaitingMoney(lateSince: Date, limit: number): Promise<{id: string; status: OrderStatus; purchaseId: string | null; createdAt: string}[]> {
      const rows = await db
        .prepare(
          `SELECT id, status, purchase_id, created_at FROM orders WHERE shop_id = ? AND (status = 'awaiting_payment'
             OR (status IN ('expired', 'cancelled') AND purchase_id IS NOT NULL AND created_at >= ?))
           ORDER BY status != 'awaiting_payment', created_at LIMIT ?`,
        )
        .bind(shopId, lateSince.toISOString(), limit)
        .all<{id: string; status: string; purchase_id: string | null; created_at: string}>();
      return rows.results.flatMap((row) => {
        const status = ORDER_STATUSES.find((s) => s === row.status);
        return status ? [{id: row.id, status, purchaseId: row.purchase_id, createdAt: row.created_at}] : [];
      });
    },

    /**
     * Sold orders not yet recorded in the POS, newest payment first, so sales StoreHub keeps
     * refusing never hold back the day's new ones. Both reads take the same rows: ties on
     * paid_at are broken by id, or a sale could be sent without its items.
     */
    async posUnrecorded(limit: number): Promise<PosSale[]> {
      const where = `shop_id = ? AND ${UNRECORDED}`;
      const binds = [shopId, ...UNRECORDED_BINDS];
      const [orders, items] = await Promise.all([
        // The courier's fee is not the shop's sale: the POS gets the food, at what was paid for it.
        db.prepare(`SELECT id, paid_at, pickup_at, payment_method, total_sen, (SELECT fee_sen FROM deliveries WHERE order_id = orders.id) AS fee_sen FROM orders WHERE ${where} ORDER BY paid_at DESC, id LIMIT ?`).bind(...binds, limit)
          .all<{id: string; paid_at: string; pickup_at: string; payment_method: string; total_sen: number; fee_sen: number | null}>(),
        db.prepare(`SELECT * FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE ${where} ORDER BY paid_at DESC, id LIMIT ?)`).bind(...binds, limit).all<ItemRecord>(),
      ]);
      return orders.results.map((order) => ({
        orderId: order.id,
        paidAt: order.paid_at,
        pickupAt: order.pickup_at,
        paymentMethod: order.payment_method,
        totalSen: order.total_sen - (order.fee_sen ?? 0),
        deliverySen: order.fee_sen,
        items: items.results.filter((item) => item.order_id === order.id).map((item) => ({dishId: item.dish_id, name: item.name, unitSen: item.unit_sen, quantity: item.quantity})),
      }));
    },

    /** Refunded orders whose POS sale has not been cancelled yet, newest refund first. */
    async posUncancelled(limit: number): Promise<string[]> {
      const rows = await db.prepare(`SELECT id FROM orders WHERE shop_id = ? AND ${UNCANCELLED} ORDER BY updated_at DESC, id LIMIT ?`).bind(shopId, limit).all<{id: string}>();
      return rows.results.map((row) => row.id);
    },

    /** What the POS should have by `stuckBefore` and does not, across every day, for the kitchen board. */
    async posBacklog(stuckBefore: Date): Promise<PosBacklog> {
      const before = stuckBefore.toISOString();
      const [unrecorded, uncancelled] = await Promise.all([
        db.prepare(`SELECT COUNT(*) AS n, MIN(paid_at) AS oldest FROM orders WHERE shop_id = ? AND ${UNRECORDED} AND paid_at < ?`)
          .bind(shopId, ...UNRECORDED_BINDS, before).first<{n: number; oldest: string | null}>(),
        db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE shop_id = ? AND ${UNCANCELLED} AND updated_at < ?`).bind(shopId, before).first<{n: number}>(),
      ]);
      return {unrecorded: unrecorded?.n ?? 0, oldestPaidAt: unrecorded?.oldest ?? null, uncancelled: uncancelled?.n ?? 0};
    },

    async markPos(id: string, step: 'recorded' | 'cancelled', at: Date) {
      const column = step === 'recorded' ? 'pos_recorded_at' : 'pos_cancelled_at';
      await db.prepare(`UPDATE orders SET ${column} = ? WHERE id = ? AND shop_id = ?`).bind(at.toISOString(), id, shopId).run();
    },

    /**
     * Sold orders paid between `paidSince` and `paidBefore` that the provider has not been asked
     * about since `checkedBefore`, never-asked first: the refund sweep's next batch.
     */
    async refundCheckDue(window: {paidSince: Date; paidBefore: Date; checkedBefore: Date}, limit: number): Promise<{id: string; purchaseId: string}[]> {
      const rows = await db
        .prepare(
          `SELECT id, purchase_id FROM orders WHERE shop_id = ? AND status IN (${placeholders(SOLD_STATUSES)}) AND purchase_id IS NOT NULL
             AND paid_at >= ? AND paid_at < ? AND (refund_checked_at IS NULL OR refund_checked_at < ?)
           ORDER BY refund_checked_at IS NOT NULL, refund_checked_at, paid_at LIMIT ?`,
        )
        .bind(shopId, ...SOLD_STATUSES, window.paidSince.toISOString(), window.paidBefore.toISOString(), window.checkedBefore.toISOString(), limit)
        .all<{id: string; purchase_id: string}>();
      return rows.results.map((row) => ({id: row.id, purchaseId: row.purchase_id}));
    },

    async markRefundChecked(id: string, at: Date) {
      await db.prepare('UPDATE orders SET refund_checked_at = ? WHERE id = ? AND shop_id = ?').bind(at.toISOString(), id, shopId).run();
    },
  };
}

export function staffAttempts(db: D1Database) {
  return {
    /** Failures since `since` from one address, or from every address when `ip` is null. */
    async recentFailures(ip: string | null, since: Date) {
      const query = ip === null
        ? db.prepare('SELECT COUNT(*) AS n FROM staff_login_failures WHERE at >= ?').bind(since.toISOString())
        : db.prepare('SELECT COUNT(*) AS n FROM staff_login_failures WHERE ip = ? AND at >= ?').bind(ip, since.toISOString());
      const row = await query.first<{n: number}>();
      return row?.n ?? 0;
    },
    /** Records a failure and forgets those older than `keepSince`, which no lockout reads. */
    async fail(ip: string, now: Date, keepSince: Date) {
      await db.batch([
        db.prepare('INSERT INTO staff_login_failures (ip, at) VALUES (?, ?)').bind(ip, now.toISOString()),
        db.prepare('DELETE FROM staff_login_failures WHERE at < ?').bind(keepSince.toISOString()),
      ]);
    },
  };
}

/** What staff have closed: online ordering, or single dishes. Rows past their `until` are ignored on read. */
export function closuresRepo(db: D1Database, shopId: string) {
  return {
    async all(): Promise<ClosureRow[]> {
      const rows = await db.prepare('SELECT subject, until FROM closures WHERE shop_id = ?').bind(shopId).all<ClosureRow>();
      return rows.results;
    },
    async close(subject: string, until: string | null, now: Date) {
      await db
        .prepare('INSERT INTO closures (shop_id, subject, until, closed_at) VALUES (?, ?, ?, ?) ON CONFLICT (shop_id, subject) DO UPDATE SET until = excluded.until, closed_at = excluded.closed_at')
        .bind(shopId, subject, until, now.toISOString())
        .run();
    },
    async open(subject: string) {
      await db.prepare('DELETE FROM closures WHERE shop_id = ? AND subject = ?').bind(shopId, subject).run();
    },
    /** How busy the kitchen is: one level at a time, so the last one goes as the next is set. Null is not busy. */
    async setBusy(minutes: BusyMinutes | null, until: string | null, now: Date) {
      await db.batch([
        db.prepare("DELETE FROM closures WHERE shop_id = ? AND subject LIKE 'busy:%'").bind(shopId),
        ...(minutes === null ? [] : [db.prepare('INSERT INTO closures (shop_id, subject, until, closed_at) VALUES (?, ?, ?, ?)').bind(shopId, busySubject(minutes), until, now.toISOString())]),
      ]);
    },
  };
}
