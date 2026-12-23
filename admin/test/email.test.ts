// The emails, rendered in workerd as they are when one is sent.
import {expect, it} from 'vitest';
import {renderEmail} from '../src/notify/email.server';

const SITE = 'https://admin.example.com';

it('writes a sign-in code large, and says the same in plain text', async () => {
  const {html, text} = await renderEmail({subject: 's', title: 'Your sign-in code', body: 'Enter 482913 to sign in.\n\nIf you didn’t ask for it, ignore this email.', code: '482913'}, SITE);
  expect(html).toMatch(/font-size:40px[^>]*>482913</);
  expect(html).toContain('If you didn’t ask for it, ignore this email.');
  expect(html).not.toContain('Open Sarang');
  expect(text).toBe('Your sign-in code\n\nEnter 482913 to sign in.\n\nIf you didn’t ask for it, ignore this email.\n\nSarang, Cake Jalan Tiung');
});

it('escapes what people typed, links to the page it is about, and loads its mark and font from this site', async () => {
  const {html, text} = await renderEmail({subject: 's', title: '<b>Aina</b> asked for leave', body: 'Annual leave.', action: {label: 'Open Sarang', href: `${SITE}/leave?a=1&b=2`}}, `${SITE}/`);
  expect(html).not.toContain('<b>Aina');
  expect(html).toContain('&lt;b&gt;Aina&lt;/b&gt; asked for leave');
  expect(html).toContain(`href="${SITE}/leave?a=1&amp;b=2"`);
  expect(html).toContain(`src="${SITE}/email/tiung.png"`);
  expect(html).toContain(`url('${SITE}/email/jost.woff2')`);
  expect(text).toContain(`Open Sarang: ${SITE}/leave?a=1&b=2`);
});
