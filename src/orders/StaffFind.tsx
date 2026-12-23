// Finding an order of any day, for the customer who calls or comes back: the board only holds
// what the kitchen is making and what was collected today.
import {useState} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Button} from '@astryxdesign/core/Button';
import {Link} from '@astryxdesign/core/Link';
import {List, ListItem} from '@astryxdesign/core/List';
import {TextInput} from '@astryxdesign/core/TextInput';
import {storefront} from '../site/content';
import {formatShopTime} from '../storefront/hours';
import {count, list} from '../lib/format';
import {Row, Stack} from '../system/layout';
import {Type} from '../system/Type';
import {findOrders, type StaffOrder} from './functions';
import {journey} from './journey';
import {formatRM} from './model';
import s from './orders.module.css';
import st from './staff.module.css';

function Found({order}: {order: StaffOrder}) {
  return (
    <ListItem
      label={
        <>
          <strong className={s.code}>{order.code}</strong> · {order.name} · {journey(order).title}
        </>
      }
      description={
        <Stack gap="none">
          <Type role="body">{list(order.items.map((item) => `${item.quantity} × ${item.name}`))}</Type>
          {order.note ? <Type role="body" className={st.wraps}>Note: {order.note}</Type> : null}
          <Row gap="sm" align="baseline">
            <Type role="caption" ink="secondary">
              {order.delivery ? 'Left the shop' : 'Pick-up'} {formatShopTime(storefront.timeZone, order.pickupAt)} · {formatRM(order.totalSen)}
            </Type>
            <Link href={`tel:${order.phone}`}>{order.phone}</Link>
            <Link href={`/order/${order.id}`} target="_blank">Customer’s page</Link>
          </Row>
        </Stack>
      }
    />
  );
}

export function FindOrder() {
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<{asked: string; orders: StaffOrder[]} | {problem: string} | null>(null);
  const find = async () => {
    setBusy(true);
    const result = await findOrders({data: {query}}).catch(() => ({ok: false as const, message: 'Couldn’t reach the site. Check the wifi and try again.'}));
    setAnswer(result.ok ? {asked: query.trim(), orders: result.orders} : {problem: result.message});
    setBusy(false);
  };
  return (
    <section className={s.column} aria-labelledby="find">
      <Type role="subhead" as="h2" id="find">Find an order</Type>
      <form className={st.find} onSubmit={(event) => { event.preventDefault(); void find(); }}>
        <TextInput label="Order code, name or phone" value={query} onChange={setQuery} autoComplete="off" hasClear />
        <Button type="submit" variant="secondary" label="Find" isLoading={busy} />
      </form>
      <Stack gap="sm">
        <p role="status" className={s.said}>
          {answer && 'orders' in answer ? (
            <Type role="caption" ink="secondary">
              {answer.orders.length === 0 ? `No paid order matches “${answer.asked}”.` : `${count(answer.orders.length, 'order', 'orders')} for “${answer.asked}”, newest first.`}
            </Type>
          ) : null}
        </p>
        {answer && 'problem' in answer ? <Banner status="error" title={answer.problem} /> : null}
        {answer && 'orders' in answer && answer.orders.length > 0 ? (
          <List hasDividers edge="flush">
            {answer.orders.map((order) => (
              <Found key={order.id} order={order} />
            ))}
          </List>
        ) : null}
      </Stack>
    </section>
  );
}
