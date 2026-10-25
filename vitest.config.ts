/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

// getViteConfig applies the Astro config (incl. tsconfig path aliases) to tests.
export default getViteConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // The persistent module cache keys on a file's own content, so import.meta.glob
    // results (e.g. the Math.random guard) go stale when other files change.
    fsModuleCache: false,
  },
});
