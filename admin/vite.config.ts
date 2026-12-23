import {defineConfig} from 'vite';
import {cloudflare} from '@cloudflare/vite-plugin';
import {tanstackStart} from '@tanstack/react-start/plugin/vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  server: {port: 5189, strictPort: true},
  plugins: [cloudflare({viteEnvironment: {name: 'ssr'}}), tanstackStart(), react({compiler: {logDiagnostics: true}})],
});
