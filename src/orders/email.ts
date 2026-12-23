// The emails a customer gets about an order, and when each is due. A receipt once it is paid.
// Then, for pick-up, a note once it is ready, which brings them back to the order's page to say
// "I'm here"; for a delivery, a note once the rider has it, which points to the order page and its map link on that
// page. This file decides what each says, once, for both its plain text and its page; the page is
// drawn in OrderEmail.tsx. Pure: the sender, the claims and the retries live in notify.server.ts.
import {formatShopDateTime} from '../storefront/hours';
import type {Storefront} from '../storefront/model';
import {DELIVERY_COPY, arrivesAt, formatDistance, type DeliveryState} from '../delivery/model';
import {SOLD_STATUSES, customerCopy, formatRM, orderCode, type OrderStatus, type PricedLine} from './model';

/** Where a delivery goes, on its street address alone (never the unit or the rider's note), and what the ride cost. */
export type EmailDelivery = {address: string; feeSen: number; distanceM: number; state: DeliveryState; shareLink: string | null};

/** What an email needs to know about its order. */
export type EmailOrder = {
  id: string;
  status: OrderStatus;
  pickupAt: string;
  paidAt: string | null;
  customer: {name: string; note: string};
  items: readonly PricedLine[];
  /** Food and ride together: what was charged. */
  totalSen: number;
  arrivedAt: string | null;
  /** Null for an order collected at the counter. */
  delivery: EmailDelivery | null;
};

/** When a delivery should reach the door: its collection time plus the ride. A deploy without a ride estimate says the collection time. */
export const deliveryArrival = (store: Storefront, pickupAt: string, delivery: EmailDelivery) =>
  store.deliveryArea ? arrivesAt(store.deliveryArea, pickupAt, delivery.distanceM) : pickupAt;

export type Attachment = {filename: string; type: string; content: Uint8Array};
export type OrderEmail = {subject: string; text: string; html: string; attachments?: readonly Attachment[]};

type Page = {
  /** `when` is the pick-up time or the arrival, as "pick-up Fri 27 Nov, 2:15pm"; null when the email gives no time. */
  subject: (code: string, when: string | null) => string;
  heading: string;
  lead: (firstName: string) => string;
  action: string;
  after: (order: EmailOrder) => string;
  /** Whether to list what was bought, and when a delivery should arrive: the receipt does, the later notes only name the code. */
  receipt: boolean;
  /** The singing Burung Tiung beside the heading, on the notes that say the order is coming. */
  bird: boolean;
};

/**
 * Every email, in one table: when it is due and what it says. Due is read from the order as it is
 * now, so a retry never sends a "ready" for an order already collected, or a receipt for one refunded.
 */
export const ORDER_EMAILS = {
  paid: {
    isDue: (order: EmailOrder) => SOLD_STATUSES.some((status) => status === order.status),
    page: {
      subject: (code, when) => `Receipt for order ${code}${when ? ` · ${when}` : ''}`,
      heading: customerCopy('paid').title,
      lead: (firstName) => `Thank you, ${firstName}. The kitchen has it.`,
      action: 'Follow your order',
      after: (order) => (order.delivery ? 'We’ll email you again when it’s on the way.' : 'We’ll email you again when it’s ready.'),
      receipt: true,
      bird: false,
    },
  },
  ready: {
    // A delivery's customer never comes to the counter, and someone already at it needs no email to come.
    isDue: (order: EmailOrder) => order.delivery === null && order.status === 'ready' && order.arrivedAt === null,
    page: {
      subject: (code) => `Order ${code} is ready to collect`,
      heading: customerCopy('ready').title,
      lead: (firstName) => `${firstName}, it’s waiting for you at the counter.`,
      action: 'Open your order',
      after: () => 'When you arrive, tap I’m here on your order page or show this code.',
      receipt: false,
      bird: true,
    },
  },
  on_the_way: {
    // While the rider has it: a ride over before the 5-minute job looks needs no email.
    isDue: (order: EmailOrder) => order.delivery?.state === 'on_the_way',
    page: {
      subject: (code) => `Order ${code} is on the way`,
      heading: DELIVERY_COPY.onTheWay.title,
      lead: (firstName) => `${firstName}, your rider has collected it from the shop.`,
      action: 'Follow your rider',
      after: () => 'Your order page follows it to your door, with a link to the rider’s live map.',
      receipt: false,
      bird: true,
    },
  },
} as const satisfies Record<string, {isDue: (order: EmailOrder) => boolean; page: Page}>;

export type OrderEmailKind = keyof typeof ORDER_EMAILS;
export const ORDER_EMAIL_KINDS = Object.keys(ORDER_EMAILS).filter((key): key is OrderEmailKind => key in ORDER_EMAILS);

/** An email's words, worked out once so the plain text and the page cannot disagree. */
export type EmailContent = {
  origin: string;
  store: Storefront;
  heading: string;
  lead: string;
  /** What a mail app shows beside the subject before the email is opened. */
  preview: string;
  code: string;
  /** Where the order is handed over. `time` is null once a rider has it: the live map on the order page knows better. */
  handover: {label: string; time: string | null; address: string; mapHref: string | null};
  action: {label: string; href: string};
  after: string;
  bird: boolean;
  receipt: {
    items: readonly {dishId: string; name: string; quantity: number; unit: string; amount: string}[];
    delivery: {label: string; amount: string} | null;
    total: string;
    paid: string | null;
    note: string | null;
  } | null;
};

function emailContent(kind: OrderEmailKind, order: EmailOrder, store: Storefront, origin: string, receiptAttached: boolean) {
  const page: Page = ORDER_EMAILS[kind].page;
  const code = orderCode(order.id);
  const pickup = formatShopDateTime(store.timeZone, order.pickupAt);
  const lead = page.lead(order.customer.name.trim().split(/\s+/)[0] || 'there');
  // A delivery's arrival is an estimate from its collection time, so only the receipt gives it.
  const arrival = order.delivery && page.receipt ? formatShopDateTime(store.timeZone, deliveryArrival(store, order.pickupAt, order.delivery)) : null;
  const when = order.delivery ? arrival && `arrives about ${arrival}` : `pick-up ${pickup}`;
  const content: EmailContent = {
    origin,
    store,
    heading: page.heading,
    lead,
    preview: `${lead} Order ${code}${when ? `, ${when}` : ''}.`,
    code,
    handover: order.delivery
      ? {label: arrival ? 'Arrives about' : 'Delivery', time: arrival, address: order.delivery.address, mapHref: null}
      : {label: 'Pick-up', time: pickup, address: store.address.join(', '), mapHref: store.mapHref},
    action: {label: page.action, href: `${origin}/order/${order.id}`},
    after: page.after(order),
    bird: page.bird,
    receipt: page.receipt
      ? {
          items: order.items.map((line) => ({
            dishId: line.dishId,
            name: line.name,
            quantity: line.quantity,
            unit: formatRM(line.unitSen),
            amount: formatRM(line.unitSen * line.quantity),
          })),
          // The ride is charged with the food but is no dish: a row of its own, so the rows still make the total.
          delivery: order.delivery && {label: `Delivery · ${formatDistance(order.delivery.distanceM)}`, amount: formatRM(order.delivery.feeSen)},
          total: formatRM(order.totalSen),
          // The paid time is what an expense claim asks for.
          paid: order.paidAt ? `Paid ${formatShopDateTime(store.timeZone, order.paidAt)}${receiptAttached ? ' · PDF attached' : ''}` : null,
          // The note is what a cake order most needs checked (the words on the cake).
          note: order.customer.note.trim() || null,
        }
      : null,
  };
  return {content, subject: page.subject(code, when)};
}

function emailText({store, heading, lead, code, handover, action, after, receipt}: EmailContent) {
  const plain = (amount: string) => amount.replace('\u00a0', ' ');
  return [
    store.name,
    '',
    heading,
    lead,
    '',
    `Order code: ${code}`,
    '',
    ...(handover.mapHref
      ? [`${handover.label}: ${handover.time}`, handover.address, `Map: ${handover.mapHref}`]
      : [...(handover.time ? [`${handover.label} ${handover.time}`] : []), `Delivery to ${handover.address}`]),
    ...(receipt
      ? [
          '',
          'Your order',
          ...receipt.items.map((item) => `${item.quantity} × ${item.name}  ${plain(item.amount)}`),
          ...(receipt.delivery ? [`${receipt.delivery.label}  ${plain(receipt.delivery.amount)}`] : []),
          `Total  ${plain(receipt.total)}`,
          ...(receipt.paid ? [receipt.paid] : []),
          ...(receipt.note ? ['', `Your note: ${receipt.note}`] : []),
        ]
      : []),
    '',
    `${action.label}: ${action.href}`,
    '',
    after,
    `Questions? Call ${store.phone.display}.`,
    '',
    store.signOff,
    ...(store.legalName ? [store.legalName] : []),
  ].join('\n');
}

/**
 * The email of this kind for this order. Customer and dish names go into the body only, escaped by
 * React; the subject holds nothing they typed. The page and React Email load only here, so no page
 * request pays for them.
 */
export async function orderEmail(kind: OrderEmailKind, order: EmailOrder, store: Storefront, origin: string, receiptAttached = false): Promise<OrderEmail> {
  const {content, subject} = emailContent(kind, order, store, origin, receiptAttached);
  const {orderEmailHtml} = await import('./OrderEmail');
  return {subject, text: emailText(content), html: await orderEmailHtml(content)};
}
