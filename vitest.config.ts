import {configDefaults, defineConfig} from 'vitest/config';
import react from '@vitejs/plugin-react';

// Tests run in Node, not the Workers runtime, so they skip the Cloudflare and TanStack Start plugins.
// admin/ is its own package, with its own tests. pnpm's local store links to it.
export default defineConfig({plugins: [react()], test: {exclude: [...configDefaults.exclude, 'admin/**', '.pnpm-store/**']}});
