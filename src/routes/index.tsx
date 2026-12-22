import {createFileRoute} from '@tanstack/react-router';
import {Site} from '../site/Site';
import {storefront} from '../site/content';
import {originFrom, pageHead, shopData} from '../storefront/seo';

export const Route = createFileRoute('/')({
  head: ({matches}) => {
    const origin = originFrom(matches);
    return pageHead({
      store: storefront,
      origin,
      path: '/',
      title: 'Cake Jalan Tiung — Shah Alam',
      description: `Cakes, pastries, breakfast and coffee in Seksyen 4, Shah Alam. Order ahead online and collect at the counter. ${storefront.hoursLine}.`,
      data: [shopData(storefront, origin)],
    });
  },
  component: Site,
});
