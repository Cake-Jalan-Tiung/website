// What a page says about itself to an app that previews its link (WhatsApp, Instagram, iMessage)
// and to a search engine: a title, a line, a picture, its one address, and the shop and its menu
// as schema.org data. Every value comes from the storefront; nothing here is written twice.
import {isRecord} from '../lib/guards';
import {WEEKDAYS} from './hours';
import {categoryOf, dishPath, type Dish, type Storefront} from './model';
import {photoFor} from './photos';

/** The picture a link to the shop shows: the lockup on the shop's cream, drawn by `pnpm export` (see docs/design-system.md). */
export const SHARE_CARD = {path: '/share-card.png', width: 1200, height: 630} as const;

type Picture = {url: string; width?: number; height?: number};
type PageFacts = {store: Storefront; origin: string; path: string; title: string; description: string; picture?: Picture; data?: readonly object[]};

/** The head of a page worth finding or sharing. Pages for one customer or for staff say `noindex` instead. */
export function pageHead({store, origin, path, title, description, picture, data = []}: PageFacts) {
  const url = `${origin}${path}`;
  const image: Picture = picture ?? {url: `${origin}${SHARE_CARD.path}`, width: SHARE_CARD.width, height: SHARE_CARD.height};
  return {
    meta: [
      {title},
      {name: 'description', content: description},
      {property: 'og:type', content: 'website'},
      {property: 'og:site_name', content: store.name},
      {property: 'og:title', content: title},
      {property: 'og:description', content: description},
      {property: 'og:url', content: url},
      {property: 'og:image', content: image.url},
      ...(image.width && image.height ? [{property: 'og:image:width', content: String(image.width)}, {property: 'og:image:height', content: String(image.height)}] : []),
      {name: 'twitter:card', content: picture ? 'summary' : 'summary_large_image'},
    ],
    links: [{rel: 'canonical', href: url}],
    // `<` is written as JSON's own escape, so no text in it can close the script.
    scripts: data.map((entry) => ({type: 'application/ld+json', children: JSON.stringify(entry).replaceAll('<', '\\u003c')})),
  };
}

/** The site's own address, as the root route loaded it, for a page's `head`. */
export function originFrom(matches: readonly {routeId: string; loaderData?: unknown}[]): string {
  const site = matches.find((match) => match.routeId === '__root__')?.loaderData;
  return isRecord(site) && typeof site.origin === 'string' ? site.origin : '';
}

const shopId = (origin: string) => `${origin}/#shop`;
const DAY_NAMES: Record<(typeof WEEKDAYS)[number], string> = {Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday'};

/** The shop: where it is, when it is open, how to reach it. The Google rating is left out: it is Google's to show, and claiming it here is against its rules. */
export function shopData(store: Storefront, origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Bakery',
    '@id': shopId(origin),
    name: store.name,
    ...(store.legalName ? {legalName: store.legalName} : {}),
    url: `${origin}/`,
    image: `${origin}${SHARE_CARD.path}`,
    telephone: store.phone.href.replace('tel:', ''),
    address: {'@type': 'PostalAddress', ...store.postal},
    hasMap: store.mapHref,
    menu: `${origin}${store.menu.href}`,
    openingHoursSpecification: store.week.flatMap(({open}, index) =>
      open ? [{'@type': 'OpeningHoursSpecification', dayOfWeek: DAY_NAMES[WEEKDAYS[index]], opens: open[0], closes: open[1]}] : [],
    ),
  };
}

const offer = (dish: Dish, origin: string) => ({'@type': 'Offer', price: dish.price.toFixed(2), priceCurrency: 'MYR', url: `${origin}${dishPath(dish)}`});
const described = (dish: Dish) => (dish.description ? {description: dish.description} : {});

export function menuData(store: Storefront, origin: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Menu',
    name: `${store.name} menu`,
    url: `${origin}${store.menu.href}`,
    inLanguage: 'en',
    hasMenuSection: store.categories.map((category) => ({
      '@type': 'MenuSection',
      name: category.name,
      hasMenuItem: category.dishes.map((dish) => ({'@type': 'MenuItem', name: dish.name, ...described(dish), offers: offer(dish, origin)})),
    })),
  };
}

export function dishData(store: Storefront, dish: Dish, origin: string) {
  const photo = photoFor(dish.id);
  const category = categoryOf(store, dish.id);
  const crumbs = [
    {name: 'Menu', item: `${origin}${store.menu.href}`},
    ...(category ? [{name: category.name, item: `${origin}${store.menu.href}#${category.id}`}] : []),
    {name: dish.name, item: `${origin}${dishPath(dish)}`},
  ];
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: dish.name,
      ...described(dish),
      ...(photo ? {image: `${origin}${photo.original}`} : {}),
      ...(category ? {category: category.name} : {}),
      brand: {'@type': 'Brand', name: store.name},
      offers: {...offer(dish, origin), seller: {'@id': shopId(origin)}},
    },
    {'@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: crumbs.map((crumb, index) => ({'@type': 'ListItem', position: index + 1, ...crumb}))},
  ];
}

/** Every page a search engine should know. */
export function sitemap(store: Storefront, origin: string): string {
  const paths = ['/', store.menu.href, ...store.categories.flatMap((category) => category.dishes.map(dishPath))];
  const urls = paths.map((path) => `  <url><loc>${origin}${path}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** Private pages are not listed here, as that would point at them; each says `noindex` itself. */
export const robots = (origin: string) => `User-agent: *\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`;
