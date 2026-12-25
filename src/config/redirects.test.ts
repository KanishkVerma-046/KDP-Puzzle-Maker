import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allNavLinks, isLive } from '@config/nav';
import { printableSets } from '@lib/printables/catalog';

// public/_redirects (Cloudflare Pages): a page that moved keeps its old URL working with a 301.
// Each old path must have no page of its own any more, and each target must be a live page,
// with the #anchor it names present in that page's copy.
const allRules = readFileSync('public/_redirects', 'utf8')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => line.split(/\s+/));
const isFile = (rule: string[]) => rule[0]!.startsWith('/printables/');
const rules = allRules.filter((rule) => !isFile(rule));
const fileRules = allRules.filter(isFile);

/** A printable file's set id and what it is: "/printables/<id>-letter.pdf". */
const printableFile = (url: string) => /^\/printables\/(.+?)(\.svg|-pin\.png|-letter\.pdf|-a4\.pdf)$/.exec(url)?.slice(1) ?? [];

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

  // A printable set that was replaced: each of its four files leads to the same file of the new set.
  it.each(fileRules)('%s → %s moves a file of a retired set to its replacement', (from, to, status) => {
    const [oldId, oldKind] = printableFile(from!);
    const [newId, newKind] = printableFile(to!);
    const ids = printableSets().map((set) => set.id);
    expect(status).toBe('301');
    expect(newKind).toBe(oldKind);
    expect(ids).not.toContain(oldId);
    expect(ids).toContain(newId);
  });

  it('redirects all four files of every replaced set', () => {
    const replaced = new Set(fileRules.map(([from]) => printableFile(from!)[0]));
    expect(replaced.size).toBe(7);
    expect(fileRules).toHaveLength(replaced.size * 4);
  });
});
