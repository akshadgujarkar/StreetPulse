import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'supabase/tests/seed.test.ts'],
    exclude: ['node_modules', '.next', 'e2e', '**/*.integration.test.ts'],
  },
});
