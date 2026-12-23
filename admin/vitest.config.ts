import {cloudflareTest, readD1Migrations} from '@cloudflare/vitest-plugin';
import {defineConfig} from 'vitest/config';

const migrations = await readD1Migrations('./migrations');

// Two sets: rules that are plain arithmetic run in Node; everything that touches the database runs in
// workerd against a real D1, migrated the way production is.
export default defineConfig({
  test: {
    projects: [
      {test: {name: 'rules', include: ['src/**/*.test.ts']}},
      {
        plugins: [
          cloudflareTest({
            miniflare: {
              compatibilityDate: '2026-12-01',
              compatibilityFlags: ['nodejs_compat'],
              d1Databases: ['DB'],
              r2Buckets: ['FILES'],
            },
          }),
        ],
        test: {name: 'workerd', include: ['test/**/*.test.ts'], setupFiles: ['./test/setup.ts'], provide: {migrations}},
      },
    ],
  },
});
