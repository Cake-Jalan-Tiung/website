import {describe, expect, it} from 'vitest';
import {secured} from './secure';

describe('secured', () => {
  it('keeps the answer and adds the headers', async () => {
    const answer = secured(new Response('Menu', {status: 404, headers: {'Content-Type': 'text/html'}}));
    expect(answer.status).toBe(404);
    expect(await answer.text()).toBe('Menu');
    expect(answer.headers.get('Content-Type')).toBe('text/html');
    expect(answer.headers.get('X-Frame-Options')).toBe('DENY');
  });

  it('works on a redirect, whose own headers cannot be written, and keeps what a route set', () => {
    const redirect = secured(Response.redirect('https://shop.example/menu', 301));
    expect(redirect.headers.get('Location')).toBe('https://shop.example/menu');
    expect(redirect.headers.get('Strict-Transport-Security')).toContain('max-age');
    expect(secured(new Response(null, {headers: {'Referrer-Policy': 'no-referrer'}})).headers.get('Referrer-Policy')).toBe('no-referrer');
  });
});
