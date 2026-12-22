import {createFileRoute} from '@tanstack/react-router';
import {env} from 'cloudflare:workers';
import {robots} from '../storefront/seo';

export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: () => new Response(robots(new URL(env.SITE_URL).origin), {headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600'}}),
    },
  },
});
