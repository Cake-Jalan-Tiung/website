import handler, {createServerEntry} from '@tanstack/react-start/server-entry';
import {runScheduled} from './server/scheduled.server';

const app = createServerEntry({fetch: (request) => handler.fetch(request)});

/** Nothing here belongs in a shared cache, a frame, a search engine or another site's referrer log. */
const HEADERS: Record<string, string> = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex, nofollow',
  'Strict-Transport-Security': 'max-age=31536000',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
};

export default {
  async fetch(request, env) {
    // The zone still answers plain HTTP. Codes and sessions never travel over it.
    if (request.url.startsWith('http:') && env.SITE_URL.startsWith('https:')) return Response.redirect(request.url.replace('http:', 'https:'), 308);
    const response = await app.fetch(request);
    const secured = new Response(response.body, response);
    for (const [name, value] of Object.entries(HEADERS)) secured.headers.set(name, value);
    if (!secured.headers.has('Cache-Control')) secured.headers.set('Cache-Control', 'private, no-store');
    return secured;
  },
  async scheduled(_controller, env) {
    await runScheduled(env);
  },
} satisfies ExportedHandler<Cloudflare.Env>;
