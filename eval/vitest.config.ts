import { defineConfig } from 'vitest/config';
import path from 'node:path';

// Separate config so `npm test` never runs the paid model evaluation.
export default defineConfig({
  test: { environment: 'node', include: ['eval/**/*.eval.ts'], testTimeout: 30 * 60_000 },
  resolve: { alias: { '@': path.resolve(__dirname, '../src') } },
});
