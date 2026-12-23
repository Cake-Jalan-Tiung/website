// Checkout on one page: the bag, a pick-up time, who collects it, how to pay, then Pay, pinned
// to the foot of the screen. Prices, times and payment methods come from the server for the
// bag as it stands. A returning customer's details and way to pay are remembered.
import {useEffect, useRef, useState, type ReactNode} from 'react';
import {Banner} from '@astryxdesign/core/Banner';
import {Link} from '@astryxdesign/core/Link';
import {TextArea} from '@astryxdesign/core/TextArea';
import {TextInput} from '@astryxdesign/core/TextInput';
import {VisuallyHidden} from '@astryxdesign/core/VisuallyHidden';
import {storefront} from '../site/content';
import {textAt} from '../lib/guards';
import {AddToBag, Cta, Stepper, formatPrice} from '../storefront/bag';
import {photoFor} from '../storefront/photos';
import {Media, StoreHeader} from '../storefront/sections';
import {suggestionsFor} from '../storefront/suggest';
import {useAvailability} from './availability-store';
import {formatMinutes, formatSpan, midSentence, shopClock} from '../storefront/hours';
import {footRef} from '../storefront/foot';
import {Label} from '../system/components';
import {Field} from '../system/Field';
import {count as counted, list} from '../lib/format';
import {Page, Stack} from '../system/layout';
import {Type} from '../system/Type';
import {bag, countOf, payingFor, useBag, useBagReady} from './bag';
import {TEST_DISH, customerProblems, formatRM, orderableDish, type CartLine, type Customer, type CustomerField} from './model';
import {getCheckoutOptions, placeOrder, quoteDelivery, type CheckoutOptions, type DeliveryOffer} from './functions';
import {DeliveryAddress, EMPTY_DRAFT, type Draft} from '../delivery/DeliveryAddress';
import {STALE_FEE, formatDistance, metresBetween, parseDropOff, rideMinutes, type DropOff} from '../delivery/model';
import d from '../delivery/delivery.module.css';
import {settlePaying} from './settle';
import type {PaymentMethod} from '../payments/provider';
import s from './orders.module.css';

const DETAILS_KEY = 'cjt.customer.v1';
const METHOD_KEY = 'cjt.method.v1';
/** The last delivery address and whether the last order was delivered. The pin is kept 30 days, as Google's terms allow. */
const DROP_OFF_KEY = 'cjt.dropoff.v1';
const FULFILMENT_KEY = 'cjt.fulfilment.v1';
const DROP_OFF_DAYS = 30;
const NO_DETAILS: Customer = {name: '', phone: '', email: '', note: ''};
const payHeight = footRef('foot-pay');

/** The details saved from the last order; the note is never kept. */
function readDetails(): Customer {
  let saved: unknown;
  try {
    saved = JSON.parse(window.localStorage.getItem(DETAILS_KEY) ?? 'null');
  } catch {
    return NO_DETAILS;
  }
  return {name: textAt(saved, 'name'), phone: textAt(saved, 'phone'), email: textAt(saved, 'email'), note: ''};
}

const isComplete = (details: Customer) => Object.keys(customerProblems(details)).length === 0;

type Fulfilment = 'pickup' | 'delivery';
/** Where pricing a delivery stands: the fee on Pay comes only from `quoted`. */
type Quote = {kind: 'none'} | {kind: 'quoting'} | {kind: 'quoted'; feeSen: number; distanceM: number; token: string} | {kind: 'refused'; message: string; canRetry: boolean};

/** The address saved from the last delivery, while its pin is young enough to keep. */
function readDropOff(): DropOff | null {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(DROP_OFF_KEY) ?? 'null');
    const savedAt = typeof saved === 'object' && saved !== null && 'savedAt' in saved ? Number(saved.savedAt) : NaN;
    if (!(Date.now() - savedAt < DROP_OFF_DAYS * 86_400_000)) return null;
    return parseDropOff(saved, (message) => new Error(message));
  } catch {
    return null;
  }
}

const toDraft = (dropOff: DropOff | null): Draft => (dropOff ? {...dropOff} : EMPTY_DRAFT);

/** "3:05pm": when a delivery collected at `at` should arrive, on the shop's clock. */
const arrivalTime = (offer: DeliveryOffer, at: string, metres: number) =>
  formatMinutes(shopClock(storefront.timeZone, new Date(Date.parse(at) + rideMinutes({...offer, service: ''}, metres) * 60_000)).minutes);

/** One choice per kind of payment: the card networks become a single Card. */
function paymentChoices(methods: readonly PaymentMethod[]) {
  const seen = new Set<string>();
  return methods.flatMap((method) => {
    const key = method.kind === 'other' ? method.id : method.kind;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{value: method.id, label: method.kind === 'card' ? 'Credit or debit card' : method.name}];
  });
}

type Choice = {value: string; label: string; note?: string};

/** A group of choices drawn as chips or rows: native radios, so the keyboard and screen readers get a real group. */
function Choices({legend, name, options, value, onChange, look}: {
  legend: string;
  name: string;
  options: readonly Choice[];
  value: string | undefined;
  onChange: (value: string) => void;
  look: 'chips' | 'rows';
}) {
  return (
    <fieldset className={look === 'rows' ? s.rows : s.chips}>
      <VisuallyHidden as="legend">{legend}</VisuallyHidden>
      {options.map((option) => (
        <label key={option.value} className={look === 'rows' ? s.choiceRow : s.chip}>
          <input type="radio" name={name} value={option.value} checked={option.value === value} onChange={() => onChange(option.value)} />
          {look === 'rows' ? <span className={s.tick} aria-hidden /> : null}
          <Type role="body">{option.label}</Type>
          {option.note ? <Type role="caption" ink="secondary">{option.note}</Type> : null}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * One optional row under the bag, never a step in the way: a dish from each add-on the bag lacks.
 * The offer is set when checkout opens; adding one takes it out of the row and puts nothing in
 * its place, so the row only ever gets shorter.
 */
function AddOns({lines}: {lines: readonly CartLine[]}) {
  const {ordersPaused, soldOut} = useAvailability();
  const [offered] = useState(() => suggestionsFor(storefront, lines, (id) => photoFor(id) !== undefined));
  const inBag = new Set(lines.map((line) => line.dishId));
  const shown = offered.filter((dish) => !inBag.has(dish.id) && !soldOut[dish.id]);
  // The staff test item sits alone in its cart, so nothing is offered beside it.
  if (ordersPaused || inBag.has(TEST_DISH.id) || shown.length === 0) return null;
  return (
    <section className={s.addOns} aria-labelledby="add-ons">
      <Label ink="secondary" as="h3" id="add-ons">Add to your bag</Label>
      <ul className={s.addOnList} data-fit="scrolls">
        {shown.map((dish) => (
          // Once added the dish leaves this row for the bag above; focus follows it there, to its stepper.
          <li key={dish.id} className={s.addOn} onClick={() => requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-line="${dish.id}"] button:last-of-type`)?.focus())}>
            <span className={s.addOnMedia}>
              <Media id={dish.id} alt="" ratio="1 / 1" sizes="120px" drawing={dish.drawing} />
              <span className={s.addOnCorner}>
                <AddToBag dish={dish} onOpen={() => undefined} />
              </span>
            </span>
            <span className={s.addOnName}>
              <Type role="caption">{dish.name}</Type>
            </span>
            <Type role="caption" className={s.money}>{formatPrice(dish.price)}</Type>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A numbered step: its number and title. */
function Step({n, id, title, aside, children}: {n: number; id: string; title: string; aside?: ReactNode; children: ReactNode}) {
  return (
    <section className={s.step} aria-labelledby={id}>
      <span className={s.stepHead}>
        <Label ink="secondary">{String(n).padStart(2, '0')}</Label>
        <Type role="subhead" as="h2" id={id} className={s.stepTitle}>{title}</Type>
        {aside}
      </span>
      {children}
    </section>
  );
}

function Shell({children}: {children: ReactNode}) {
  return (
    <Page top={<StoreHeader store={storefront} mode="focus" />}>
      <div className={s.checkout}>{children}</div>
    </Page>
  );
}

export function Checkout() {
  const lines = useBag();
  const ready = useBagReady();
  const submitting = useRef(false);
  const [options, setOptions] = useState<CheckoutOptions | null>(null);
  const [loadError, setLoadError] = useState<{message: string; canRetry: boolean} | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [method, setMethod] = useState<string | null>(null);
  const [details, setDetails] = useState<Customer>(NO_DETAILS);
  const [editing, setEditing] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Field problems show once Pay has been tried, then follow the customer's typing.
  const [checked, setChecked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [fulfilment, setFulfilment] = useState<Fulfilment>('pickup');
  const [dropOff, setDropOff] = useState<DropOff | null>(null);
  const [editingAddress, setEditingAddress] = useState(false);
  const [quote, setQuote] = useState<Quote>({kind: 'none'});
  const quoting = useRef(0);

  // If this bag has been paid for already (the payment page never came back here), the customer
  // goes to that order instead of being offered Pay again. Asked on arrival, when a phone
  // restores this page from Back, and when the tab returns to view.
  useEffect(() => {
    const check = () =>
      void settlePaying().then((order) => {
        if (order) window.location.replace(`/order/${order.id}`);
      });
    // Back from the payment page, a phone may restore this page as it was left: Pay pressed.
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      submitting.current = false;
      setPlacing(false);
      check();
    };
    const onVisible = () => document.visibilityState === 'visible' && check();
    check();
    window.addEventListener('pageshow', restore);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pageshow', restore);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    const saved = readDetails();
    setDetails(saved);
    setEditing(!isComplete(saved));
    setMethod(window.localStorage.getItem(METHOD_KEY));
    setDropOff(readDropOff());
    if (window.localStorage.getItem(FULFILMENT_KEY) === 'delivery') setFulfilment('delivery');
  }, []);

  // `lines` is the bag store's own snapshot, so it changes identity only when the bag does.
  useEffect(() => {
    if (lines.length === 0) return;
    let live = true;
    getCheckoutOptions({data: {cart: lines}}).then(
      (result) => {
        if (!live) return;
        if (!result.ok) return setLoadError({message: result.message, canRetry: result.canRetry ?? false});
        setLoadError(null);
        setOptions(result);
      },
      () => live && setLoadError({message: 'Couldn’t reach the shop. Check your connection and try again.', canRetry: true}),
    );
    return () => {
      live = false;
    };
  }, [lines, attempt]);

  const offer = options?.delivery ?? null;
  const delivering = fulfilment === 'delivery' && offer !== null && !offer.paused;

  /** Prices the ride to a confirmed address; only the latest answer counts. */
  const price = (target: DropOff) => {
    const ask = ++quoting.current;
    setQuote({kind: 'quoting'});
    quoteDelivery({data: {place: target.place, address: target.address}}).then(
      (result) => {
        if (ask !== quoting.current) return;
        setQuote(result.ok ? {kind: 'quoted', feeSen: result.feeSen, distanceM: result.distanceM, token: result.token} : {kind: 'refused', message: result.message, canRetry: result.canRetry ?? false});
      },
      () => ask === quoting.current && setQuote({kind: 'refused', message: 'Couldn’t reach the shop to price delivery. Check your connection and try again.', canRetry: true}),
    );
  };

  // A remembered address is priced as soon as delivery is the choice and the shop offers it.
  useEffect(() => {
    if (delivering && dropOff && !editingAddress && quote.kind === 'none') price(dropOff);
    // `price` is stable in effect: it reads only refs and setters.
  }, [delivering, dropOff, editingAddress, quote.kind]);

  if (!ready) {
    return (
      <Shell>
        <Type role="head" as="h1">Checkout</Type>
      </Shell>
    );
  }

  if (lines.length === 0) {
    return (
      <Shell>
        <Stack gap="lg">
          <Stack gap="sm">
            <Type role="head" as="h1">Your bag is empty</Type>
            <Type role="body" as="p">Add something from the menu and it will wait here.</Type>
          </Stack>
          <Cta href={storefront.menu.href} id="see-menu">See the menu</Cta>
        </Stack>
      </Shell>
    );
  }

  const feeSen = delivering && quote.kind === 'quoted' ? quote.feeSen : 0;
  // The ride's length for arrival times: Lalamove's route once priced, the straight line before.
  const rideMetres = delivering && dropOff && offer ? (quote.kind === 'quoted' ? quote.distanceM : metresBetween(offer.from, dropOff.place)) : null;
  const arrival = (at: string) => (offer && rideMetres !== null ? arrivalTime(offer, at, rideMetres) : null);
  const chooseFulfilment = (value: string) => {
    setFulfilment(value === 'delivery' ? 'delivery' : 'pickup');
    setError(null);
    if (value === 'delivery' && !dropOff) setEditingAddress(true);
  };
  const confirmAddress = (confirmed: DropOff) => {
    setDropOff(confirmed);
    setEditingAddress(false);
    setError(null);
    price(confirmed);
  };

  // The chosen time holds while it is still offered; otherwise the earliest is chosen.
  const slots = options?.slots ?? [];
  const activeSlot = slots.find((option) => option.at === slot) ?? slots[0];
  const days = [...new Map(slots.map((option) => [option.date, option.day])).entries()];
  const times = slots.filter((option) => option.date === activeSlot?.date);
  const choices = paymentChoices(options?.methods ?? []);
  const activeMethod = choices.find((choice) => choice.value === method)?.value;
  const limits = options?.window;
  const itemCount = countOf(lines);
  const problems = checked ? customerProblems(details) : {};
  const fieldStatus = (key: CustomerField) => (problems[key] ? {type: 'error' as const, message: problems[key]} : undefined);
  const update = (key: keyof Customer) => (value: string) => {
    setDetails((was) => ({...was, [key]: value}));
    setError(null);
  };
  const choose = (value: string) => {
    setMethod(value);
    setError(null);
  };
  /** Pay sits at the foot of the screen; what stops it may be far above, so take the customer there. */
  const showStep = (id: string, message: string) => {
    setError(message);
    requestAnimationFrame(() => {
      const step = document.getElementById(id)?.closest('section');
      step?.scrollIntoView({block: 'start'});
      // In order of preference: a field that is wrong, then a way to pay, then the first field.
      const field = ['[aria-invalid="true"]', 'input[type=radio]', 'input'].map((selector) => step?.querySelector<HTMLElement>(selector)).find(Boolean);
      field?.focus({preventScroll: true});
    });
  };
  const retry = () => {
    setLoadError(null);
    setAttempt((n) => n + 1);
  };
  /** Taking a line out moves focus to the line that takes its place, or to the menu once the bag is empty. */
  const remove = (dishId: string) => {
    const at = lines.findIndex((line) => line.dishId === dishId);
    const next = lines[at + 1] ?? lines[at - 1];
    bag.set(dishId, 0);
    requestAnimationFrame(() => {
      const target = next ? document.querySelector<HTMLElement>(`[data-line="${next.dishId}"] button:not(:disabled)`) : document.getElementById('see-menu');
      target?.focus();
    });
  };

  async function pay() {
    if (submitting.current || !pricedNow) return;
    if (delivering && (!dropOff || editingAddress)) return showStep('when', 'Confirm your delivery address.');
    if (delivering && quote.kind === 'refused') return showStep('when', quote.message);
    if (delivering && quote.kind !== 'quoted') return showStep('when', 'Delivery is still being priced. Try again in a moment.');
    if (!activeSlot) return showStep('when', delivering ? 'Choose a delivery time.' : 'Choose a pick-up time.');
    const found = Object.values(customerProblems(details));
    if (found.length > 0) {
      setChecked(true);
      setEditing(true);
      return showStep('who', found.length === 1 ? found[0] : 'Check your details: some need a fix.');
    }
    if (!activeMethod) return showStep('how', 'Choose a way to pay.');
    submitting.current = true;
    setError(null);
    setPlacing(true);
    window.localStorage.setItem(DETAILS_KEY, JSON.stringify({...details, note: ''}));
    window.localStorage.setItem(METHOD_KEY, activeMethod);
    window.localStorage.setItem(FULFILMENT_KEY, delivering ? 'delivery' : 'pickup');
    if (delivering && dropOff) window.localStorage.setItem(DROP_OFF_KEY, JSON.stringify({...dropOff, savedAt: Date.now()}));
    const ride = delivering && dropOff && quote.kind === 'quoted' ? {dropOff, token: quote.token} : undefined;
    try {
      const result = await placeOrder({data: {cart: lines, customer: details, pickupAt: activeSlot.at, method: activeMethod, delivery: ride}});
      if (result.ok) {
        payingFor(result.orderId, lines);
        return window.location.assign(result.redirectUrl);
      }
      setError(result.message);
      // An expired or mismatched fee is priced again at once; the customer only presses Pay again.
      if (result.message === STALE_FEE && dropOff) price(dropOff);
      else setEditing(true);
    } catch {
      setError('Couldn’t reach the shop, and nothing was taken. Check your connection and try again.');
    }
    submitting.current = false;
    setPlacing(false);
  }

  const problem = error ?? loadError?.message;
  // Prices follow the bag at once from the unit prices the server gave; Pay waits until the
  // server has priced exactly this bag, so the amount on it is the amount charged.
  const unitSen = new Map(options?.cart.lines.map((line) => [line.dishId, line.unitSen]));
  const shownTotal = lines.every((line) => unitSen.has(line.dishId))
    ? lines.reduce((sum, line) => sum + (unitSen.get(line.dishId) ?? 0) * line.quantity, 0)
    : undefined;
  const pricedNow =
    options !== null && options.cart.lines.length === lines.length && lines.every((line) => options.cart.lines.some((p) => p.dishId === line.dishId && p.quantity === line.quantity));

  return (
    <Shell>
      <Type role="head" as="h1">Checkout</Type>
      <div className={s.layout}>
        <Field as="aside" colour="cream-100" className={s.summary} aria-labelledby="bag">
          <span className={s.stepHead}>
            <Type role="subhead" as="h2" id="bag" className={s.stepTitle}>Your bag</Type>
            <Type role="body" ink="secondary" className={s.money}>{counted(itemCount, 'item', 'items')}</Type>
          </span>
          <ul className={s.lines}>
            {lines.map((line) => {
              const dish = orderableDish(storefront, line.dishId);
              if (!dish) return null;
              const photo = photoFor(dish.id);
              const unit = unitSen.get(line.dishId);
              return (
                <li key={line.dishId} className={s.line} data-line={line.dishId}>
                  {photo ? <img src={photo.src} srcSet={photo.srcSet} sizes="56px" alt="" className={s.thumb} decoding="async" /> : <span className={s.thumb} aria-hidden />}
                  <span className={s.lineText}>
                    <Type role="body">{dish.name}</Type>
                    <Type role="body" className={s.money}>{unit === undefined ? ' ' : formatRM(unit * line.quantity)}</Type>
                  </span>
                  <Stepper name={dish.name} quantity={line.quantity} onChange={(next) => (next === 0 ? remove(dish.id) : bag.set(dish.id, next))} />
                </li>
              );
            })}
          </ul>
          <AddOns lines={lines} />
          {delivering && quote.kind === 'quoted' ? (
            <span className={d.feeRow}>
              <Type role="body">Delivery · {formatDistance(quote.distanceM)}</Type>
              <Type role="body" className={d.money}>{formatRM(quote.feeSen)}</Type>
            </span>
          ) : null}
          <OrderTotal totalSen={shownTotal === undefined ? undefined : shownTotal + feeSen} />
          <Link href={storefront.menu.href}>Add more from the menu</Link>
        </Field>

        <form className={s.form} onSubmit={(event) => { event.preventDefault(); void pay(); }} noValidate>
          <Step n={1} id="when" title={offer ? 'Pick-up or delivery' : 'Pick-up'}>
            {offer && !offer.paused ? (
              <Choices
                legend="How you get it"
                name="fulfilment"
                look="chips"
                options={[{value: 'pickup', label: 'Pick-up'}, {value: 'delivery', label: 'Delivery'}]}
                value={delivering ? 'delivery' : 'pickup'}
                onChange={chooseFulfilment}
              />
            ) : null}
            {offer?.paused ? <Type role="body" ink="secondary">Delivery is paused for now. Pick-up is open.</Type> : null}
            {delivering && offer ? (
              dropOff && !editingAddress ? (
                <Field as="span" colour="cream-100" outlined={false} className={d.chosen}>
                  <span className={s.stepHead}>
                    <Type role="body" className={s.stepTitle}>{dropOff.unit}</Type>
                    <button type="button" className={s.textButton} onClick={() => setEditingAddress(true)}><Label ink="blue">Change</Label></button>
                  </span>
                  <Type role="body" ink="secondary">{dropOff.address}</Type>
                  {dropOff.note ? <Type role="caption" ink="secondary">For the rider: {dropOff.note}</Type> : null}
                  <Type role="caption" ink="secondary" aria-live="polite">
                    {quote.kind === 'quoted' ? `${formatDistance(quote.distanceM)} from the shop · Delivery ${formatRM(quote.feeSen)}` : quote.kind === 'quoting' ? 'Pricing delivery…' : ''}
                  </Type>
                  {quote.kind === 'refused' ? <Banner status="warning" title={quote.message} /> : null}
                  {quote.kind === 'refused' && quote.canRetry ? <button type="button" className={s.textButton} onClick={() => price(dropOff)}><Label ink="blue">Try again</Label></button> : null}
                </Field>
              ) : (
                <DeliveryAddress offer={offer} initial={toDraft(dropOff)} onConfirm={confirmAddress} />
              )
            ) : (
              <Type role="body" ink="secondary">
                At the counter, {storefront.address.slice(0, 2).join(', ')}.
                {limits ? ` ${list(limits.categories)} ${limits.categories.length === 1 ? 'is' : 'are'} served ${formatSpan(limits.span)}, so times stay inside those hours.` : ''}
              </Type>
            )}
            {delivering && limits ? (
              <Type role="body" ink="secondary">{`${list(limits.categories)} ${limits.categories.length === 1 ? 'is' : 'are'} served ${formatSpan(limits.span)}, so times stay inside those hours.`}</Type>
            ) : null}
            {options === null && !loadError ? <Type role="body">Finding times…</Type> : null}
            {options && slots.length === 0 ? (
              <Banner status="warning" title={delivering ? 'No delivery times left' : 'No pick-up times left'} description="Nothing in this bag can be ready before closing in the next few days. Try removing items with limited hours, or come back tomorrow." />
            ) : null}
            {days.length > 1 ? (
              <Choices
                legend="Day"
                name="day"
                look="chips"
                options={days.map(([date, day]) => ({value: date, label: day}))}
                value={activeSlot?.date}
                onChange={(date) => setSlot(slots.find((option) => option.date === date)?.at ?? null)}
              />
            ) : null}
            {times.length > 0 ? (
              <label className={s.select}>
                <Label ink="secondary">{delivering ? (rideMetres !== null ? 'Arrives about' : 'Leaves the shop') : 'Time'}</Label>
                <select value={activeSlot?.at} onChange={(event) => setSlot(event.target.value)}>
                  {times.map((option) => {
                    const time = (delivering && arrival(option.at)) || option.time;
                    return (
                      <option key={option.at} value={option.at}>
                        {option.at === slots[0]?.at ? `${time}, earliest` : time}
                      </option>
                    );
                  })}
                </select>
                <span className={s.chevron} aria-hidden />
              </label>
            ) : null}
          </Step>

          <Step
            n={2}
            id="who"
            title="Your details"
            aside={!editing ? <button type="button" className={s.textButton} onClick={() => setEditing(true)}><Label ink="blue">Edit</Label></button> : null}
          >
            {editing ? (
              <Stack gap="md">
                <TextInput label="Name" description={delivering ? 'The rider asks for this name at your door.' : 'We call this name at the counter.'} value={details.name} onChange={update('name')} autoComplete="name" status={fieldStatus('name')} statusVariant="detached" isRequired />
                <TextInput label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" description={delivering ? 'The rider calls this number if they can’t find you. A Malaysian mobile, like 012-345 6789.' : 'A Malaysian mobile number, for example 012-345 6789.'} value={details.phone} onChange={update('phone')} status={fieldStatus('phone')} statusVariant="detached" isRequired />
                <TextInput label="Email" type="email" inputMode="email" autoComplete="email" hasAutoCorrect={false} description="We email your receipt, and again when your order is ready." value={details.email} onChange={update('email')} status={fieldStatus('email')} statusVariant="detached" isRequired />
              </Stack>
            ) : (
              <Field as="span" colour="cream-100" outlined={false} className={s.who}>
                <Type role="body">{details.name}</Type>
                <Type role="body" ink="secondary">{details.phone} · {details.email}</Type>
              </Field>
            )}
            <TextArea label="Note for the kitchen" value={details.note} onChange={update('note')} isOptional rows={2} maxLength={280} />
          </Step>

          <Step n={3} id="how" title="Payment">
            {options === null && !loadError ? <Type role="body">Loading ways to pay…</Type> : null}
            <Choices legend="Way to pay" name="method" look="rows" options={choices} value={activeMethod} onChange={choose} />
            <Type role="caption" ink="secondary">You pay on our payment partner’s secure page, then come back here to follow your order.</Type>
          </Step>

          <div ref={payHeight} className={s.payBar}>
            {/* Rendered empty first, so a problem that appears in it is announced. */}
            <div role="alert">{problem ? <Banner status="error" title={problem} /> : null}</div>
            {loadError?.canRetry ? (
              <Cta onClick={retry}>Try again</Cta>
            ) : (
              <Cta
                type="submit"
                busy={placing}
                isDisabled={!pricedNow || slots.length === 0 || loadError !== null || (delivering && quote.kind === 'quoting')}
                value={!placing && options && pricedNow && (!delivering || quote.kind === 'quoted') ? formatRM(options.cart.totalSen + feeSen) : undefined}
              >
                {placing ? 'Opening payment…' : options && !pricedNow && loadError === null ? 'Updating total…' : delivering && quote.kind === 'quoting' ? 'Pricing delivery…' : 'Pay'}
              </Cta>
            )}
            {activeSlot ? (
              <Type role="caption" ink="secondary">
                {delivering ? `Delivery ${midSentence(activeSlot.day)}, ${arrival(activeSlot.at) ? `about ${arrival(activeSlot.at)}` : `leaving the shop ${activeSlot.time}`}` : `Pick-up ${midSentence(activeSlot.day)}, ${activeSlot.time}`}
              </Type>
            ) : null}
          </div>
        </form>
      </div>
    </Shell>
  );
}

/** The total row under an order's lines. */
export function OrderTotal({totalSen}: {totalSen: number | undefined}) {
  return (
    <span className={s.total}>
      <Type role="subhead">Total</Type>
      <Type role="subhead" className={s.money}>{totalSen === undefined ? '' : formatRM(totalSen)}</Type>
    </span>
  );
}
