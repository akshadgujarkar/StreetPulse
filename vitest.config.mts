import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vitest/config';

const envLocalPath = path.resolve(import.meta.dirname, '.env.local');
if (fs.existsSync(envLocalPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envLocalPath);
}

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'supabase/**/*.test.ts'],
    exclude: ['node_modules', '.next', 'e2e'],
  },
});
