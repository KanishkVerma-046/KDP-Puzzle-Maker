/// <reference types="vitest/config" />
import { getViteConfig } from 'astro/config';

// getViteConfig applies the Astro config (incl. tsconfig path aliases) to tests.
export default getViteConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    // Astro components render in node (Container API). Preact component tests opt in
    // to a DOM with a `// @vitest-environment happy-dom` comment at the top of the file.
    environment: 'node',
    // Some tests take 2 to 3 s of CPU and passed the 5 s default on a busy machine.
    testTimeout: 30_000,
  },
});
