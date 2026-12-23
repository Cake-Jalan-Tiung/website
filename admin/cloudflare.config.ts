import {bindings, defineConfig, triggers} from 'cf/config';
import * as entrypoint from './src/server.ts' with {type: 'cf-worker'};

/** Made up, for the database on your own machine. `pnpm db:migrate:local` names it too. */
const LOCAL_DB = '00000000-0000-4000-8000-000000000001';

// Its own Worker, database and bucket: nothing the public shop runs can reach a salary or an IC number.
export default defineConfig(({mode}) => ({
  accountId: '9c006d850453ab5c068f5688d138521b',
  worker: {
    name: 'cakejalantiung-admin',
    entrypoint,
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat'],
    env: {
      DB: bindings.d1({name: 'cakejalantiung-admin', id: mode === 'development' ? LOCAL_DB : 'ad6a4040-5f5a-42be-a388-6aae304085ef'}),
      // Medical certificates and other papers staff attach. Private: read only through /files/$id.
      FILES: bindings.r2({name: 'cakejalantiung-admin-files'}),
      EMAIL: bindings.sendEmail({allowedSenderAddresses: ['team@hello.cakejalantiung.app']}),
      SITE_URL: bindings.text(mode === 'development' ? 'http://localhost:5189' : 'https://admin.cakejalantiung.app'),
      // Signs sessions and sign-in codes: `openssl rand -hex 32`.
      AUTH_SECRET: bindings.secret(),
      // The first person in: signing in with this address makes them an owner. Everyone else is invited.
      OWNER_EMAIL: bindings.secret(),
    },
    // Beside the database, in Hong Kong: a request asks it several things, and each trip from Singapore costs time.
    placement: {region: 'aws:ap-east-1'},
    domains: ['admin.cakejalantiung.app'],
    // One address only: passkeys and sessions belong to it.
    workersDev: false,
    observability: {enabled: true, redactQueryString: true},
    // Hourly: emails still owed, and shifts someone forgot to end (src/server/scheduled.server.ts).
    triggers: [triggers.scheduled({schedule: '0 * * * *'})],
  },
}));
