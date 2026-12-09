import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      main: './src/worker/index.ts',
      miniflare: {
        compatibilityDate: '2026-10-01',
        d1Databases: ['DB'],
        bindings: { GEMINI_API_KEY: 'clave-de-prueba', GEMINI_BASE: 'https://gemini.test/v1beta' },
        serviceBindings: { ASSETS: () => new Response('app', { headers: { 'content-type': 'text/html' } }) },
      },
    }),
  ],
  test: { include: ['test/**/*.test.ts'] },
});
