import {createFileRoute} from '@tanstack/react-router';
import {APP_NAME} from '../app';

/** What a phone needs to put the app on its home screen. There is no service worker on purpose: pay is never kept on a phone. */
const manifest = {
  id: '/', name: APP_NAME, short_name: APP_NAME, lang: 'en', start_url: '/', scope: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#ffffff',
  icons: [
    {src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
    {src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
    {src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
  ],
};

export const Route = createFileRoute('/manifest.webmanifest')({
  server: {handlers: {GET: () => new Response(JSON.stringify(manifest), {headers: {'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600'}})}},
});
