import { defineConfig } from 'vitest/config';

// The Pages workflow sets BASE_PATH from the repository name; a relative base keeps local
// previews working from any folder.
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  build: { target: 'es2022' },
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000 },
});
