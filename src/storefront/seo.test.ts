import {describe, expect, it} from 'vitest';
import {storefront} from '../site/content';
import {allDishes, dishIndex} from './model';
import {dishData, menuData, pageHead, robots, shopData, sitemap} from './seo';

const origin = 'https://shop.example';

describe('shopData', () => {
  it('lists the days the shop is open and leaves out the one it is not', () => {
    const {openingHoursSpecification: hours} = shopData(storefront, origin);
    expect(hours).toHaveLength(6);
    expect(hours.map((day) => day.dayOfWeek)).not.toContain('Thursday');
    expect(hours[0]).toMatchObject({dayOfWeek: 'Monday', opens: '08:00', closes: '18:00'});
  });

  it('writes the address the storefront shows', () => {
    const shown = storefront.address.join(' ');
    for (const part of Object.values(storefront.postal)) if (part !== 'MY') for (const piece of part.split(', ').slice(-1)) expect(shown).toContain(piece);
  });

  it('claims no rating of its own', () => {
    expect(JSON.stringify(shopData(storefront, origin))).not.toContain('ggregateRating');
  });
});

describe('menuData', () => {
  it('prices every dish in ringgit', () => {
    const items = menuData(storefront, origin).hasMenuSection.flatMap((section) => section.hasMenuItem);
    expect(items).toHaveLength(allDishes(storefront).length);
    expect(items.find((item) => item.name === 'Croissant')?.offers).toEqual({'@type': 'Offer', price: '9.00', priceCurrency: 'MYR', url: `${origin}/menu/croissant`});
  });
});

describe('dishData', () => {
  it('leaves the photo out for a dish that has none', () => {
    const [withPhoto, without] = ['croissant', 'flat-white'].map((id) => {
      const dish = dishIndex(storefront).get(id);
      if (!dish) throw new Error(id);
      return dishData(storefront, dish, origin)[0];
    });
    expect(withPhoto).toHaveProperty('image');
    expect(without).not.toHaveProperty('image');
  });
});

describe('pageHead', () => {
  it('gives every address in full, as an app reading a shared link needs', () => {
    const {meta, links} = pageHead({store: storefront, origin, path: '/menu', title: 'Menu', description: 'All of it.'});
    expect(links).toEqual([{rel: 'canonical', href: `${origin}/menu`}]);
    expect(meta).toContainEqual({property: 'og:image', content: `${origin}/share-card.png`});
    expect(meta).toContainEqual({property: 'og:url', content: `${origin}/menu`});
  });
});

describe('sitemap and robots', () => {
  it('names the home page, the menu and every dish, and nothing private', () => {
    const xml = sitemap(storefront, origin);
    expect(xml.match(/<loc>/g)).toHaveLength(2 + allDishes(storefront).length);
    expect(xml).not.toMatch(/staff|checkout|order/);
    expect(robots(origin)).toContain(`Sitemap: ${origin}/sitemap.xml`);
  });
});
