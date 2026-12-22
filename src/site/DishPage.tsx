import {Page} from '../system/layout';
import {Label} from '../system/components';
import {DishStrip, Media, Sections, StoreFooter, StoreHeader, StoreSection} from '../storefront/sections';
import {BagBar, PausedNotice} from '../storefront/bag';
import {DishOrder, DishWords, ShareDish} from '../storefront/dish';
import {StoreLink} from '../storefront/link';
import {categoryOf, type Dish} from '../storefront/model';
import {PickupPromise} from '../storefront/promise';
import {DishSheet} from '../storefront/sheet';
import {storefront} from './content';
import s from '../storefront/storefront.module.css';

/** How many of the same category's dishes the page offers next. */
const NEXT = 4;

/** One dish at its own address: what a shared link opens and a search engine finds. It can be ordered here without going through the menu. */
export function DishPage({dish}: {dish: Dish}) {
  const category = categoryOf(storefront, dish.id);
  const at = category?.dishes.findIndex((other) => other.id === dish.id) ?? 0;
  // The dishes after this one, round to the start, so each page leads on to different ones.
  const next = category ? [...category.dishes.slice(at + 1), ...category.dishes.slice(0, at)].slice(0, NEXT) : [];
  return (
    <Page top={<StoreHeader store={storefront} onMenu />} bottom={<StoreFooter store={storefront} />}>
      <Sections>
        <article className={s.dish}>
          <span className={s.dishMedia}>
            <Media id={dish.id} alt={dish.name} ratio="1 / 1" sizes="(max-width: 899px) 100vw, 50vw" eager drawing={dish.drawing} />
          </span>
          <div className={s.dishText}>
            <StoreLink href={category ? `${storefront.menu.href}#${category.id}` : storefront.menu.href} className={s.crumb}>
              <Label ink="blue">← {category?.name ?? 'Menu'}</Label>
            </StoreLink>
            <DishWords dish={dish} store={storefront} as="h1" />
            <PausedNotice />
            <div className={s.dishOrder}>
              <DishOrder dish={dish} />
            </div>
            <PickupPromise store={storefront} lines={[{dishId: dish.id, quantity: 1}]} />
            <ShareDish dish={dish} store={storefront} />
          </div>
        </article>
        {category && next.length > 0 ? (
          <StoreSection id="more" title={`More ${category.name.toLowerCase()}`} action={{label: 'See the full menu', href: storefront.menu.href}}>
            <DishStrip dishes={next} />
          </StoreSection>
        ) : null}
      </Sections>
      <BagBar store={storefront} />
      <DishSheet store={storefront} />
    </Page>
  );
}
