// A dish up close: tap a dish anywhere on the storefront and it rises from the foot of the
// screen with its photo, its whole description, a quantity and one button that puts it in the
// bag. One sheet per page, opened by dish id, so every row and card can open it.
import {useEffect, useRef, useSyncExternalStore} from 'react';
import {useRouter} from '@tanstack/react-router';
import {BottomSheet} from '@astryxdesign/core/BottomSheet';
import {DishOrder, DishWords, ShareDish} from './dish';
import {modified} from './link';
import {dishIndex, dishPath, type Dish, type Storefront} from './model';
import {photoFor} from './photos';
import s from './storefront.module.css';

/** The open dish and which opening this is, so every opening starts from the bag as it stands. */
let open: {id: string | null; seq: number} = {id: null, seq: 0};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const setOpen = (id: string | null) => {
  open = {id, seq: id === null ? open.seq : open.seq + 1};
  listeners.forEach((listener) => listener());
};

export const openDish = (id: string) => setOpen(id);

/**
 * The dish's name as the link to its page; its hit area covers its whole card, row or cell. A
 * plain tap opens the sheet over the page the customer is on; a new tab, a copied link and a
 * search engine get the page itself.
 */
export function OpenDish({dish}: {dish: Dish}) {
  return (
    <a
      href={dishPath(dish)}
      className={s.open}
      aria-haspopup="dialog"
      onClick={(event) => {
        if (modified(event)) return;
        event.preventDefault();
        openDish(dish.id);
      }}
    >
      {dish.name}
    </a>
  );
}

/** The sheet, once per page. It shows nothing until a dish is opened. */
export function DishSheet({store}: {store: Storefront}) {
  const {id, seq} = useSyncExternalStore(subscribe, () => open, () => open);
  // The open dish is shared by every page; leaving one, by a link or Back, closes it before the next renders.
  const router = useRouter();
  useEffect(() => router.subscribe('onBeforeNavigate', () => open.id !== null && setOpen(null)), [router]);
  // The last dish stays rendered while the sheet slides away.
  const shown = useRef<Dish | null>(null);
  const dish = id ? (dishIndex(store).get(id) ?? null) : null;
  if (dish) shown.current = dish;
  return (
    <BottomSheet isOpen={dish !== null} onOpenChange={(open) => !open && setOpen(null)} label={shown.current?.name ?? 'Dish'} height="hug" padding={0}>
      {shown.current ? <DishDetail key={seq} dish={shown.current} store={store} /> : null}
    </BottomSheet>
  );
}

function DishDetail({dish, store}: {dish: Dish; store: Storefront}) {
  const photo = photoFor(dish.id);
  return (
    <article className={s.sheet}>
      {photo ? <img src={photo.src} srcSet={photo.srcSet} sizes="100vw" alt="" className={s.sheetPhoto} decoding="async" /> : null}
      <div className={s.sheetBody}>
        <DishWords dish={dish} store={store} as="h2" />
        <ShareDish dish={dish} store={store} />
      </div>
      <div className={s.sheetFoot}>
        <DishOrder dish={dish} onDone={() => setOpen(null)} />
      </div>
    </article>
  );
}
