import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allNavLinks, isLive } from '@config/nav';

// public/_redirects (Cloudflare Pages): a page that moved keeps its old URL working with a 301.
// Each old path must have no page of its own any more, and each target must be a live page,
// with the #anchor it names present in that page's copy.
const rules = readFileSync('public/_redirects', 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => line.split(/\s+/));

describe('_redirects', () => {
  it('has the /cookies merge into the privacy policy', () => {
    expect(rules).toContainEqual(['/cookies', '/privacy#cookies', '301']);
  });

  it.each(rules)('%s → %s is a permanent redirect from a retired page to a live one', (from, to, status) => {
    expect(status).toBe('301');
    expect(existsSync(`src/pages${from}.astro`)).toBe(false);
    expect(allNavLinks.some((link) => link.href === from)).toBe(false);
    const [path, anchor] = to!.split('#');
    expect(allNavLinks.some((link) => link.href === path && isLive(link))).toBe(true);
    if (anchor) {
      const copy = readFileSync(`src/content/info${path}.mdx`, 'utf8');
      expect(copy).toContain(`\\{#${anchor}}`);
    }
  });
});
