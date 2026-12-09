import { cloudflare } from '@cloudflare/vite-plugin';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte(), cloudflare()],
  build: { target: 'es2022', cssMinify: 'lightningcss', assetsInlineLimit: 0 },
});
