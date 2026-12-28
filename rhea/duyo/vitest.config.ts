import { join } from 'node:path';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '#kit': join(import.meta.dirname, 'kit') }, dedupe: ['react', 'react-dom'] },
  test: {
    environment: 'jsdom',
    include: ['apps/**/*.test.{ts,tsx}', 'kit/**/*.test.{ts,tsx}'],
    setupFiles: ['kit/test/setup.ts'],
    css: false,
  },
});
