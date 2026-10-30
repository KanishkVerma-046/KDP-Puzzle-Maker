import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BROWSER_STORAGE, STORAGE_KEYS } from '@config/storage';

// The Privacy and Cookies pages list BROWSER_STORAGE, so every use of browser storage in the
// site's code must go through STORAGE_KEYS (inline scripts, which can't import, use the
// literal key). Reads files from disk, like the curly quotes test.
const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .map((path) => join('src', path))
  .filter((path) => /\.(tsx?|astro)$/.test(path) && !/\.test\.tsx?$/.test(path))
  .map((path) => ({ path, text: readFileSync(path, 'utf8') }));

describe('browser storage', () => {
  it('lists every key once', () => {
    expect(BROWSER_STORAGE.map((item) => item.key).sort()).toEqual(Object.values(STORAGE_KEYS).sort());
  });

  it('is only used through the listed keys', () => {
    const users = sources.filter(({ text }) => /\blocalStorage\.\w+Item\(/.test(text));
    expect(users.length).toBeGreaterThan(0);
    for (const { path, text } of users) {
      const keyed = text.includes('STORAGE_KEYS.') || Object.values(STORAGE_KEYS).some((key) => text.includes(`localStorage.getItem('${key}')`));
      expect(keyed, `${path} uses localStorage without a key from src/config/storage.ts`).toBe(true);
    }
  });

  it('uses no other kind of browser storage', () => {
    for (const { path, text } of sources) {
      expect(text, path).not.toMatch(/\b(?:sessionStorage|indexedDB|document\.cookie)\b/);
    }
  });
});
