// A dish in words, the controls that put it in the bag, and its Share button: what the sheet and
// the dish's own page both show, each in its own frame.
import {useEffect, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {bag, useBagQuantity} from '../orders/bag';
import {useAvailability} from '../orders/availability-store';
import {Label} from '../system/components';
import {Type} from '../system/Type';
import {Cta, formatPrice, Stepper} from './bag';
import {formatSpan} from './hours';
import {categoryOf, dishPath, type Dish, type Storefront} from './model';
import {PAUSED} from './promise';
import s from './storefront.module.css';

/** Name, price, description and when it is served. The page's heading is an h1 at the page's size; the sheet's is an h2. */
export function DishWords({dish, store, as}: {dish: Dish; store: Storefront; as: 'h1' | 'h2'}) {
  const served = categoryOf(store, dish.id)?.servedBetween;
  return (
    <>
      {store.bestSellers.includes(dish.id) ? <Label>Best seller</Label> : null}
      <Type role={as === 'h1' ? 'head' : 'subhead'} as={as} className={as === 'h1' ? undefined : s.sheetName}>
        {dish.name}
      </Type>
      <Type role={as === 'h1' ? 'subhead' : 'body'} className={s.sheetPrice}>
        {formatPrice(dish.price)}
      </Type>
      {dish.description ? (
        <Type role="body" as="p" ink="secondary">
          {dish.description}
        </Type>
      ) : null}
      {served ? (
        <Type role="body" as="p">
          Served {formatSpan(served)}.
        </Type>
      ) : null}
    </>
  );
}

/** A quantity and one button that puts it in the bag; `onDone` runs once the bag has it. */
export function DishOrder({dish, onDone}: {dish: Dish; onDone?: () => void}) {
  const inBag = useBagQuantity(dish.id);
  const {ordersPaused, soldOut} = useAvailability();
  // The quantity is the customer's own once they touch it, until they confirm it; before that it follows the bag.
  const [chosen, setChosen] = useState<number | null>(null);
  const quantity = chosen ?? Math.max(1, inBag);
  const closed = soldOut[dish.id];
  const unavailable = closed ? (closed.until ? 'Sold out today' : 'Sold out') : ordersPaused ? PAUSED : null;
  const put = (next: number) => {
    bag.set(dish.id, next);
    setChosen(null);
    onDone?.();
  };
  if (unavailable) {
    return (
      <>
        <Type role="body" className={s.sheetNote}>{unavailable}</Type>
        {/* Already in the bag: it can still be taken out, so checkout is not left to refuse it. */}
        {inBag > 0 ? <Cta onClick={() => put(0)}>Remove from bag</Cta> : null}
      </>
    );
  }
  return (
    <>
      <Stepper name={dish.name} quantity={quantity} onChange={setChosen} min={inBag > 0 ? 0 : 1} staged />
      {inBag > 0 && quantity === 0 ? (
        <Cta onClick={() => put(0)}>Remove from bag</Cta>
      ) : (
        <Cta onClick={() => put(quantity)} value={formatPrice((Math.round(dish.price * 100) * quantity) / 100)}>
          {inBag > 0 ? 'Update' : 'Add'}
        </Cta>
      )}
    </>
  );
}

const SAID_FOR_MS = 2500;

/** Sends the dish's page through the phone's own share menu, or copies its link where there is none. */
export function ShareDish({dish, store}: {dish: Dish; store: Storefront}) {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = window.setTimeout(() => setSaid(null), SAID_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [said]);
  const share = async () => {
    const url = new URL(dishPath(dish), window.location.origin).href;
    if (typeof navigator.share === 'function') {
      // Closing the share menu without choosing rejects too, and needs no words.
      await navigator.share({title: `${dish.name} — ${store.name}`, url}).catch(() => undefined);
      return;
    }
    const copied = await navigator.clipboard.writeText(url).then(() => true, () => false);
    setSaid(copied ? 'Link copied' : 'Couldn’t copy the link');
  };
  return (
    <span className={s.share}>
      <Button variant="ghost" label="Share" onClick={() => void share()} />
      <span role="status">{said ? <Type role="caption">{said}</Type> : null}</span>
    </span>
  );
}
