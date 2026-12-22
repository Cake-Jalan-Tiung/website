import {createFileRoute, notFound} from '@tanstack/react-router';
import {DishPage} from '../site/DishPage';
import {storefront} from '../site/content';
import {formatPrice} from '../storefront/bag';
import {dishIndex, dishPath} from '../storefront/model';
import {photoFor} from '../storefront/photos';
import {dishData, originFrom, pageHead} from '../storefront/seo';

const dishOf = (id: string) => dishIndex(storefront).get(id);

export const Route = createFileRoute('/menu_/$dish')({
  beforeLoad: ({params}) => {
    if (!dishOf(params.dish)) throw notFound();
  },
  head: ({params, matches}) => {
    const dish = dishOf(params.dish);
    if (!dish) return {meta: [{title: `Page not found — ${storefront.name}`}, {name: 'robots', content: 'noindex'}]};
    const origin = originFrom(matches);
    const photo = photoFor(dish.id);
    return pageHead({
      store: storefront,
      origin,
      path: dishPath(dish),
      title: `${dish.name} — ${storefront.name}`,
      description: `${formatPrice(dish.price)}. ${dish.description ? `${dish.description.replace(/\.$/, '')}. ` : ''}Order for pick-up in Seksyen 4, Shah Alam.`,
      picture: photo ? {url: `${origin}${photo.original}`} : undefined,
      data: dishData(storefront, dish, origin),
    });
  },
  component: function Page() {
    const dish = dishOf(Route.useParams().dish);
    return dish ? <DishPage key={dish.id} dish={dish} /> : null;
  },
});
