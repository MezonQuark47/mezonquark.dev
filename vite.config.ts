import { readFile } from 'node:fs/promises';
import { defineConfig, type Plugin } from 'vite';
import { renderParts } from './src/page/render.ts';

/** Writes the text of the page into index.html, so it is there before any script runs. */
const page = (): Plugin => ({
  name: 'page',
  transformIndexHtml: {
    order: 'pre',
    async handler(html) {
      const parts: Record<string, string> = renderParts(await readFile(new URL('./src/gl/field.ts', import.meta.url), 'utf8'));
      return html.replace(/<!--(\w+)-->/g, (_, name) => parts[name] ?? '');
    },
  },
});

export default defineConfig({
  plugins: [page()],
  build: {
    target: 'es2023',
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
  },
  server: { port: 4747, strictPort: true },
});
