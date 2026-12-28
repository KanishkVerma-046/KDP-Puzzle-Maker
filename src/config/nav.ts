/**
 * Site navigation: one list used by the header, the mobile menu, the footer
 * and the 404 page. Routes not built yet are `planned` (they arrive in T10–T17).
 * This file has no imports: `scripts/check-links.mjs` loads it with Node directly.
 */
export interface NavLink {
  label: string;
  href: string;
  /**
   * `live` pages exist. `planned` ones don't yet: the header, footer and 404 page leave
   * them out, related-tool cards show them as "Coming soon", and the link checker only
   * warns about links to them (guide copy may link ahead). Flip to `live` when the page ships.
   */
  status: 'live' | 'planned';
  /** One line for related-tool lists. */
  description?: string;
}

export const isLive = (link: NavLink): boolean => link.status === 'live';

export const puzzleMakers: NavLink[] = [
  { label: 'Word search', href: '/word-search-maker', status: 'live', description: 'Your words or a theme, easy to hard or large print, as a printable PDF.' },
  { label: 'Sudoku', href: '/sudoku-generator', status: 'live', description: 'Sudoku from easy to expert, rated by the techniques they need, 1 to 6 per page.' },
  { label: 'Maze', href: '/maze-generator', status: 'live', description: 'Mazes for kids and adults, easy to hard, 1 to 6 per page, with the solution.' },
  { label: 'Word scramble', href: '/word-scramble-maker', status: 'live', description: 'Your words or a theme, scrambled, with hints if you like and an answer key.' },
  { label: 'Number fill-in', href: '/number-fill-in-maker', status: 'live', description: 'A crossword-style grid and numbers to fit in, one solution each, with an answer key.' },
  { label: 'Crossword', href: '/crossword-maker', status: 'live', description: 'Your own words and clues in a numbered grid, with Across and Down lists and an answer key.' },
  { label: 'Nonogram', href: '/nonogram-maker', status: 'live', description: 'Picture logic puzzles with numbered rows and columns, one solution each, with an answer key.' },
];

/**
 * Ready-made printables (T19–T22): pages of free puzzle PDFs to download, from the printable
 * sets in src/content/printables. Holiday pages first, then sudoku, large print (T21) and
 * mazes (T22).
 */
export const printablePages: NavLink[] = [
  {
    label: 'Valentine word search',
    href: '/valentines-word-search',
    status: 'live',
    description: 'Free Valentine’s Day word search PDFs for kids and adults, with answer keys.',
  },
  {
    label: 'St. Patrick’s Day word search',
    href: '/st-patricks-word-search',
    status: 'live',
    description: 'Free St. Patrick’s Day word search PDFs for kids and adults, with answer keys.',
  },
  {
    label: 'Easter word search',
    href: '/easter-word-search',
    status: 'live',
    description: 'Free Easter word search PDFs, from egg hunt words to Holy Week, with answer keys.',
  },
  {
    label: 'Christmas word search',
    href: '/christmas-word-search',
    status: 'live',
    description: 'Free Christmas word search PDFs for kids and adults, easy to hard, with answer keys.',
  },
  {
    label: 'Thanksgiving word search',
    href: '/thanksgiving-word-search',
    status: 'live',
    description: 'Free Thanksgiving word search PDFs for kids and adults, with answer keys.',
  },
  {
    label: 'Printable sudoku',
    href: '/printable-sudoku',
    status: 'live',
    description: 'Free sudoku PDFs from easy to expert, 1 to 6 per page, every one with its answers.',
  },
  {
    label: 'Large print word search',
    href: '/large-print-word-search',
    status: 'live',
    description: 'Word searches with big, clear letters at 16 pt or more, for easier reading.',
  },
  {
    label: 'Printable mazes',
    href: '/printable-mazes',
    status: 'live',
    description: 'Free maze PDFs for kids and adults, from small and winding to large and hard, with answers.',
  },
];

/**
 * The printable sudoku hub's pages (T20; kids T20b), below /printable-sudoku. Linked from the hub, each
 * other and their copy; the footer lists only the hub.
 */
export const sudokuPrintablePages: NavLink[] = [
  {
    label: 'Easy sudoku printables',
    href: '/printable-sudoku/easy',
    status: 'live',
    description: 'Easy sudoku for beginners and kids, 1 to 6 per page, with answers.',
  },
  {
    label: 'Medium printable sudoku',
    href: '/printable-sudoku/medium',
    status: 'live',
    description: 'Medium sudoku for regular solvers, 1 to 6 per page, with answers.',
  },
  {
    label: 'Hard sudoku printables',
    href: '/printable-sudoku/hard',
    status: 'live',
    description: 'Hard and expert sudoku, 1 to 6 per page, with every answer sheet.',
  },
  {
    label: 'Printable sudoku for kids',
    href: '/printable-sudoku/kids',
    status: 'live',
    description: '4 × 4 and 6 × 6 sudoku for kids, easy and medium, four or six per page, with answers.',
  },
  {
    label: 'Blank sudoku grids',
    href: '/printable-sudoku/blank',
    status: 'live',
    description: 'Empty 9 × 9 grids, 1, 2, 4 or 6 per page, to copy, teach or write your own.',
  },
];

/**
 * The printable mazes hub's pages (T22), below /printable-mazes: two ages and adults. Linked
 * from the hub, their neighbours and their copy; the footer lists only the hub.
 */
export const mazePrintablePages: NavLink[] = [
  {
    label: 'Mazes for 5 year olds',
    href: '/printable-mazes/5-year-olds',
    status: 'live',
    description: 'Small, winding mazes with big squares, one or two to a page, with answers.',
  },
  {
    label: 'Mazes for 7 year olds',
    href: '/printable-mazes/7-year-olds',
    status: 'live',
    description: 'Bigger mazes with branches and dead ends, one or two to a page, with answers.',
  },
  {
    label: 'Mazes for adults',
    href: '/printable-mazes/adults',
    status: 'live',
    description: 'Medium and hard mazes, 1, 4 or 6 to a page, with every solution.',
  },
];

export const bookBuilder: NavLink = {
  label: 'Book builder',
  href: '/book-builder',
  status: 'live',
  description: 'A full puzzle book interior as one print-ready PDF.',
};

export const kdpCalculatorsHub: NavLink = {
  label: 'KDP calculators',
  href: '/kdp-calculators',
  status: 'live',
  description: 'Spine, cover, margin and page count calculators for KDP paperbacks.',
};

/**
 * The guides under /guides (R05). Their pages list them by date; these entries let guides and
 * tools link to each other (`related`).
 */
export const guidePages: NavLink[] = [
  {
    label: 'Making a puzzle book for KDP',
    href: '/guides/how-to-make-a-puzzle-book',
    status: 'live',
    description: 'From choosing the puzzles to the interior, cover, previewer and price.',
  },
  {
    label: 'Low content books',
    href: '/guides/low-content-books',
    status: 'live',
    description: 'What KDP counts as low content, the ISBN and distribution limits, and where puzzle books stand.',
  },
  {
    label: 'Making a word search book',
    href: '/guides/how-to-make-a-word-search-book',
    status: 'live',
    description: 'Page size, grids, difficulty, large print, answers and price, with worked costs.',
  },
  {
    label: 'How to make a sudoku book',
    href: '/guides/how-to-make-a-sudoku-book',
    status: 'live',
    description: 'Grid sizes, what the levels mean, puzzles per page, answers, pages and printing cost.',
  },
  {
    label: 'KDP royalties for puzzle books',
    href: '/guides/kdp-royalties-for-puzzle-books',
    status: 'live',
    description: 'How price, page count and trim move the royalty, and how to work back from the one you want.',
  },
  {
    label: 'Large print puzzle books',
    href: '/guides/large-print-puzzle-books',
    status: 'live',
    description: 'What large print means here, what fits each trim, compact answers, jumbo and cost.',
  },
  {
    label: 'Puzzle book covers',
    href: '/guides/puzzle-book-covers',
    status: 'live',
    description: 'Front, spine and barcode, how much room a thin spine leaves, and what to check before upload.',
  },
  {
    label: 'Planning the page count',
    href: '/guides/puzzle-book-page-count',
    status: 'live',
    description: 'Puzzles, answers and blank pages, KDP’s limits, gutter steps and printing cost.',
  },
  {
    label: 'Making a maze book for kids',
    href: '/guides/how-to-make-a-maze-book-for-kids',
    status: 'live',
    description: 'Grid sizes by level, what fits each trim, puzzles per page, answers and paper.',
  },
];

/** The guides index (T9d): every guide in the guides collection. */
export const guidesIndex: NavLink = { label: 'Guides', href: '/guides', status: 'live' };

export const mainNav: NavLink[] = [
  bookBuilder,
  kdpCalculatorsHub,
  guidesIndex,
];

/**
 * The site's own pages (src/content/info), the footer's Company and Legal groups. /cookies
 * was merged into /privacy#cookies (a 301 in public/_redirects).
 */
export const companyNav: NavLink[] = [
  { label: 'About', href: '/about', status: 'live' },
  { label: 'Contact', href: '/contact', status: 'live' },
];

export const legalNav: NavLink[] = [
  { label: 'Privacy', href: '/privacy', status: 'live' },
  { label: 'Terms', href: '/terms', status: 'live' },
  { label: 'Disclaimer', href: '/disclaimer', status: 'live' },
];

/** The trim sizes guide (T9c); the margin and gutter calculator sits in its #margins section. */
export const trimSizesGuide: NavLink = {
  label: 'KDP trim sizes guide',
  href: '/kdp-trim-sizes',
  status: 'live',
  description: 'Every KDP paperback trim size with its page limits, margins and gutter.',
};

/**
 * KDP calculators (T9, T9b, T9c, T9d). Slugs from private/keyword-map.html. Keep the order:
 * pages destructure the spine and cover calculators from the front. The page count
 * planner has no page of its own; it sits in the hub.
 */
export const kdpCalculators: NavLink[] = [
  {
    label: 'Spine width calculator',
    href: '/kdp-spine-calculator',
    status: 'live',
    description: 'Spine width from your page count and paper, with the spine text rule.',
  },
  {
    label: 'Cover size calculator',
    href: '/kdp-cover-calculator',
    status: 'live',
    description: 'Full cover size with bleed, spine and safe zones for any trim size.',
  },
  {
    label: 'Margin calculator',
    href: `${trimSizesGuide.href}#margins`,
    status: 'live',
    description: 'Inside and outside margins for your trim size and page count.',
  },
  {
    label: 'Page count planner',
    href: `${kdpCalculatorsHub.href}#page-count-planner`,
    status: 'live',
    description: 'Total pages from your puzzle sections, front matter and solutions.',
  },
  {
    label: 'Royalty calculator',
    href: '/kdp-royalty-calculator',
    status: 'live',
    description: 'Printing cost, royalty and list price limits for a paperback, by marketplace.',
  },
];

/** Every link above (some twice). */
export const allNavLinks: NavLink[] = [
  ...puzzleMakers,
  ...printablePages,
  ...sudokuPrintablePages,
  ...mazePrintablePages,
  ...guidePages,
  bookBuilder,
  kdpCalculatorsHub,
  ...mainNav,
  ...companyNav,
  ...legalNav,
  trimSizesGuide,
  ...kdpCalculators,
];

/**
 * Looks a link up by its href (a guide's `related` frontmatter).
 * Throws on an unknown href, so a typo fails the build.
 */
export function navLink(href: string): NavLink {
  const link = allNavLinks.find((l) => l.href === href);
  if (!link) throw new Error(`No nav link for "${href}". Add it to src/config/nav.ts first.`);
  return link;
}
