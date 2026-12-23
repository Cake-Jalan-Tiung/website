import {expect, it} from 'vitest';

const files: Record<string, string> = import.meta.glob('../src/**/*.{ts,tsx}', {query: '?raw', import: 'default', eager: true});

/** It answers only whether this browser is signed in, which the sign-in page has to ask. */
const PUBLIC = ['../src/routes/sign-in.tsx'];

it('lets no server function run for someone who isn’t signed in', () => {
  let count = 0;
  for (const [path, source] of Object.entries(files)) {
    if (PUBLIC.includes(path)) {
      expect(source.match(/createServerFn\(/g), path).toHaveLength(1);
      continue;
    }
    for (const [, rest] of source.matchAll(/createServerFn\(([^;]*?)handler\(/g)) {
      count++;
      expect(rest, `${path} has a server function without signedIn`).toContain('.middleware([signedIn])');
    }
  }
  expect(count).toBeGreaterThan(45);
});

it('serves every file through the same check', () => {
  const routes = Object.entries(files).filter(([path]) => path.includes('/routes/files/'));
  expect(routes.length).toBeGreaterThan(2);
  for (const [path, source] of routes) expect(source, path).toContain('fileResponse(request');
});
