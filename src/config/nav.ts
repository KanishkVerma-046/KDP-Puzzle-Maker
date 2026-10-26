/**
 * Site navigation: one list used by the header, the mobile menu, the footer
 * and the 404 page. Some routes don't exist yet (they arrive in T9–T17).
 */
export interface NavLink {
  label: string;
  href: string;
  /** One line for related-tool lists. */
  description?: string;
}

export const puzzleMakers: NavLink[] = [
  { label: 'Word search', href: '/word-search-maker' },
  { label: 'Sudoku', href: '/sudoku-generator' },
  { label: 'Maze', href: '/maze-generator' },
];

export const bookBuilder: NavLink = {
  label: 'Book builder',
  href: '/book-builder',
  description: 'A full puzzle book interior as one print-ready PDF.',
};

export const kdpCalculatorsHub: NavLink = {
  label: 'KDP calculators',
  href: '/kdp-calculators',
  description: 'Spine, cover, margin and page count calculators for KDP paperbacks.',
};

/** The guides index (T9d): every guide in the guides collection. */
export const guidesIndex: NavLink = { label: 'Guides', href: '/guides' };

export const mainNav: NavLink[] = [
  bookBuilder,
  kdpCalculatorsHub,
  guidesIndex,
];

export const footerNav: NavLink[] = [
  { label: 'About', href: '/about' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
  { label: 'Contact', href: '/contact' },
];

/** The trim sizes guide (T9c); the margin and gutter calculator sits in its #margins section. */
export const trimSizesGuide: NavLink = {
  label: 'KDP trim sizes guide',
  href: '/kdp-trim-sizes',
  description: 'Every KDP paperback trim size with its page limits, margins and gutter.',
};

/**
 * KDP calculators (T9, T9b, T9c, T9d). Slugs from docs/keyword-map.html. Keep the order:
 * pages destructure the spine and cover calculators from the front. The page count
 * planner has no page of its own; it sits in the hub.
 */
export const kdpCalculators: NavLink[] = [
  {
    label: 'Spine width calculator',
    href: '/kdp-spine-calculator',
    description: 'Spine width from your page count and paper, with the spine text rule.',
  },
  {
    label: 'Cover size calculator',
    href: '/kdp-cover-calculator',
    description: 'Full cover size with bleed, spine and safe zones for any trim size.',
  },
  {
    label: 'Margin calculator',
    href: `${trimSizesGuide.href}#margins`,
    description: 'Inside and outside margins for your trim size and page count.',
  },
  {
    label: 'Page count planner',
    href: `${kdpCalculatorsHub.href}#page-count-planner`,
    description: 'Total pages from your puzzle sections, front matter and solutions.',
  },
];

/**
 * Every link above, for looking one up by its href (a guide's `related` frontmatter).
 * Throws on an unknown href, so a typo fails the build.
 */
export function navLink(href: string): NavLink {
  const all = [...puzzleMakers, bookBuilder, kdpCalculatorsHub, ...mainNav, ...footerNav, trimSizesGuide, ...kdpCalculators];
  const link = all.find((l) => l.href === href);
  if (!link) throw new Error(`No nav link for "${href}". Add it to src/config/nav.ts first.`);
  return link;
}
