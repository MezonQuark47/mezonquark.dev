import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 4747 },
  preview: { port: 4748 },
  build: { target: 'es2023', chunkSizeWarningLimit: 900 },
});
