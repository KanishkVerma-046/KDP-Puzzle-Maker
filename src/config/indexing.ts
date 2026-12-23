/*
 * The indexing switch (`site.indexable`). Before launch every page is noindex. At launch the
 * site-wide noindex goes, and the pages that pass `noindex` themselves (404, the style guide,
 * /guides while it is thin) keep it.
 *
 * robots.txt is the same in both states: everyone may crawl everything but the error page,
 * AI-training crawlers may crawl nothing, and the Sitemap line names `sitemap.xml` (owner's
 * choice, 2026-11-24). /styleguide and /guides are never disallowed: crawlers must fetch them
 * to see their noindex (decision from T8b).
 */

/** Crawlers for AI assistants and AI search (Anthropic's), allowed like any search engine. Edit freely. */
export const ALLOWED_AI_CRAWLERS: readonly string[] = ['ClaudeBot', 'Claude-User', 'Claude-SearchBot'];

/** AI-training crawlers, blocked from all content. Edit freely. */
export const BLOCKED_AI_TRAINING_CRAWLERS: readonly string[] = [
  'Amazonbot',
  'Applebot-Extended',
  'Bytespider',
  'CCBot',
  'GPTBot',
  'Google-Extended',
  'meta-externalagent',
];

/** The one path hidden from the crawlers we let in: the error page (404.html). */
export const ERROR_PAGE = '/404';

/**
 * `@astrojs/sitemap`'s `filenameBase` (set from here in astro.config.mjs): it writes the page
 * lists as `<base>-0.xml`, `<base>-1.xml`… and the index listing them as `<base>-index.xml`.
 */
export const SITEMAP_FILENAME_BASE = 'sitemap';
/** The index file as the sitemap integration writes it; launchFiles deletes it. */
export const SITEMAP_BUILT_INDEX = `${SITEMAP_FILENAME_BASE}-index.xml`;
/** The page list as the sitemap integration writes it; launchFiles publishes it as SITEMAP_FILE and deletes it. */
export const SITEMAP_BUILT_PAGES = `${SITEMAP_FILENAME_BASE}-0.xml`;
/** The site's only sitemap, listing every page: the one robots.txt, the `<link rel="sitemap">` and Search Console use. */
export const SITEMAP_FILE = `${SITEMAP_FILENAME_BASE}.xml`;

/** Whether a page carries `<meta name="robots" content="noindex">`. */
export const pageNoindex = ({ indexable, page }: { indexable: boolean; page: boolean }): boolean => page || !indexable;

const allowGroup = (agent: string) => `User-agent: ${agent}\nAllow: /\nDisallow: ${ERROR_PAGE}\n`;
const blockGroup = (agent: string) => `User-agent: ${agent}\nDisallow: /\n`;

/** robots.txt: fixed rules and the Sitemap line, whatever the indexing switch says. */
export function robotsTxt({ origin }: { origin: string | URL }): string {
  const sections = [
    `# Default: allow all crawlers; hide the error page only\n${allowGroup('*')}`,
    `# Anthropic crawlers: allowed; hide the error page only\n${ALLOWED_AI_CRAWLERS.map(allowGroup).join('\n')}`,
    `# AI-training crawlers: blocked from all content\n${BLOCKED_AI_TRAINING_CRAWLERS.map(blockGroup).join('\n')}`,
    `Sitemap: ${new URL(`/${SITEMAP_FILE}`, origin).href}\n`,
  ];
  return sections.join('\n');
}

interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; path: string }[];
}

/** A robots.txt's groups (RFC 9309): consecutive User-agent lines, then their Allow and Disallow rules. */
export function robotsGroups(txt: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let open = false;
  for (const raw of txt.split('\n')) {
    const line = raw.replace(/#.*/, '').trim();
    const match = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    const field = match[1]!.toLowerCase();
    const value = match[2]!;
    if (field === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value);
      open = true;
    } else if ((field === 'allow' || field === 'disallow') && groups.length > 0) {
      groups.at(-1)!.rules.push({ allow: field === 'allow', path: value });
      open = false;
    } else {
      open = false;
    }
  }
  return groups;
}

/** Whether a group's rules disallow `path`: the longest matching rule wins, Allow on a tie (RFC 9309). */
function disallows(group: RobotsGroup, path: string): boolean {
  let best: { allow: boolean; length: number } | null = null;
  for (const rule of group.rules) {
    if (rule.path === '' || !path.startsWith(rule.path)) continue;
    const length = rule.path.length;
    if (!best || length > best.length || (length === best.length && rule.allow)) best = { allow: rule.allow, length };
  }
  return best !== null && !best.allow;
}

/**
 * The `paths` a crawler we let in may not fetch: those any group's Disallow covers, but for the
 * groups made only of AI-training crawlers, which are blocked from everything on purpose.
 */
export function hiddenPaths(txt: string, paths: readonly string[]): string[] {
  const groups = robotsGroups(txt).filter((group) => !group.agents.every((agent) => BLOCKED_AI_TRAINING_CRAWLERS.includes(agent)));
  return paths.filter((path) => groups.some((group) => disallows(group, path)));
}
