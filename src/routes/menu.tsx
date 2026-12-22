import {createFileRoute} from '@tanstack/react-router';
import {Menu} from '../site/Menu';
import {storefront} from '../site/content';
import {list} from '../lib/format';
import {menuData, originFrom, pageHead} from '../storefront/seo';

export const Route = createFileRoute('/menu')({
  head: ({matches}) => {
    const origin = originFrom(matches);
    return pageHead({
      store: storefront,
      origin,
      path: '/menu',
      title: 'Menu — Cake Jalan Tiung, Shah Alam',
      description: `${list(storefront.categories.map((category) => category.name))}, with prices. Order now and collect at the counter in Seksyen 4, Shah Alam.`,
      data: [menuData(storefront, origin)],
    });
  },
  component: Menu,
});
