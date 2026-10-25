/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

// getViteConfig applies the Astro config (incl. tsconfig path aliases) to tests.
export default getViteConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
