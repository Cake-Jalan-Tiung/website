import {createFileRoute} from '@tanstack/react-router';
import {env} from 'cloudflare:workers';
import {storefront} from '../site/content';
import {sitemap} from '../storefront/seo';

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () => new Response(sitemap(storefront, new URL(env.SITE_URL).origin), {headers: {'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600'}}),
    },
  },
});
