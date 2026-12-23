import {applyD1Migrations, reset, type D1Migration} from 'cloudflare:test';
import {env} from 'cloudflare:workers';
import {beforeEach, inject} from 'vitest';

declare module 'vitest' {
  interface ProvidedContext {
    migrations: D1Migration[];
  }
}

// Every test starts with an empty shop, migrated the way production is.
beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, inject('migrations'));
});
