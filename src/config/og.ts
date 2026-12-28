/*
 * Open Graph images (1200 × 630 PNG), one per page in the sitemap, made after the build by
 * src/integrations/og-images.ts from the built pages themselves: each image shows the page's
 * H1, a drawing the site already renders as SVG, and the site name. Imported by
 * astro.config.mjs (through the integration), so relative imports only.
 */

export const OG_SIZE = { width: 1200, height: 630 } as const;

/** Images stay small enough for every social network's fetcher. */
export const OG_MAX_BYTES = 150 * 1024;

/** Where a page's image is served: /og/index.png for the home page, /og/<slug>.png otherwise. */
export const ogImagePath = (path: string): string => `/og/${path === '/' ? 'index' : path.replace(/^\//, '')}.png`;

/** The image pages outside the sitemap (404, the style guide) point to: the home page's. */
export const OG_DEFAULT_PATH = '/';

/**
 * A drawing, taken from a built page: the first <svg> on `page` whose opening tag contains
 * `match`, or a built SVG file (`file`, such as a printable's preview). The build fails if it
 * isn't there, so a renamed class can't drop a drawing quietly.
 */
export type OgSvgSource = { page: string; match: string } | { file: string };

/** One drawing, or a fan of printed pages. Pages not listed get the brand mark. */
export type OgDrawing = { kind: 'single'; source: OgSvgSource; paper: boolean } | { kind: 'fan'; sources: OgSvgSource[] };

// The printable-page previews carry PAPER_SVG's `grayscale` class; the first is the puzzle page.
const wordSearchPage: OgSvgSource = { page: '/word-search-maker', match: 'grayscale' };
const sudokuPage: OgSvgSource = { page: '/sudoku-generator', match: 'grayscale' };
const mazePage: OgSvgSource = { page: '/maze-generator', match: 'grayscale' };
const scramblePage: OgSvgSource = { page: '/word-scramble-maker', match: 'grayscale' };
const fillinPage: OgSvgSource = { page: '/number-fill-in-maker', match: 'grayscale' };
const crosswordPage: OgSvgSource = { page: '/crossword-maker', match: 'grayscale' };
const nonogramPage: OgSvgSource = { page: '/nonogram-maker', match: 'grayscale' };
const coverDiagram: OgSvgSource = { page: '/kdp-cover-calculator', match: 'cover-diagram-compact-title' };
const spreadDiagram: OgSvgSource = { page: '/kdp-trim-sizes', match: 'margin-diagram-compact-title' };

export const OG_DRAWINGS: Partial<Record<string, OgDrawing>> = {
  '/': { kind: 'single', source: { page: '/', match: 'viewBox="0 0 340 440"' }, paper: true },
  '/word-search-maker': { kind: 'single', source: wordSearchPage, paper: true },
  '/sudoku-generator': { kind: 'single', source: sudokuPage, paper: true },
  '/maze-generator': { kind: 'single', source: mazePage, paper: true },
  '/word-scramble-maker': { kind: 'single', source: scramblePage, paper: true },
  '/number-fill-in-maker': { kind: 'single', source: fillinPage, paper: true },
  '/crossword-maker': { kind: 'single', source: crosswordPage, paper: true },
  '/nonogram-maker': { kind: 'single', source: nonogramPage, paper: true },
  '/book-builder': { kind: 'fan', sources: [sudokuPage, mazePage, wordSearchPage] },
  '/kdp-cover-calculator': { kind: 'single', source: coverDiagram, paper: false },
  '/kdp-spine-calculator': { kind: 'single', source: coverDiagram, paper: false },
  '/kdp-royalty-calculator': { kind: 'single', source: coverDiagram, paper: false },
  '/kdp-trim-sizes': { kind: 'single', source: spreadDiagram, paper: false },
  '/kdp-calculators': { kind: 'single', source: spreadDiagram, paper: false },
  '/guides/how-to-make-a-puzzle-book': { kind: 'fan', sources: [sudokuPage, mazePage, wordSearchPage] },
  '/guides/low-content-books': { kind: 'single', source: spreadDiagram, paper: false },
  '/guides/how-to-make-a-word-search-book': { kind: 'single', source: wordSearchPage, paper: true },
  '/guides/how-to-make-a-sudoku-book': { kind: 'single', source: sudokuPage, paper: true },
  '/guides/kdp-royalties-for-puzzle-books': { kind: 'single', source: coverDiagram, paper: false },
  '/guides/large-print-puzzle-books': { kind: 'single', source: { file: '/printables/large-print-word-search-jumbo.svg' }, paper: true },
  '/guides/puzzle-book-covers': { kind: 'single', source: coverDiagram, paper: false },
  '/guides/puzzle-book-page-count': { kind: 'single', source: spreadDiagram, paper: false },
  '/guides/how-to-make-a-maze-book-for-kids': { kind: 'single', source: mazePage, paper: true },
  // Printable pages: their first set's preview, the puzzle page as it prints (T19).
  '/valentines-word-search': { kind: 'single', source: { file: '/printables/valentines-word-search-kids.svg' }, paper: true },
  '/st-patricks-word-search': { kind: 'single', source: { file: '/printables/st-patricks-word-search-kids.svg' }, paper: true },
  '/easter-word-search': { kind: 'single', source: { file: '/printables/easter-word-search-kids.svg' }, paper: true },
  '/christmas-word-search': { kind: 'single', source: { file: '/printables/christmas-word-search-kids-v2.svg' }, paper: true },
  '/thanksgiving-word-search': { kind: 'single', source: { file: '/printables/thanksgiving-word-search-kids.svg' }, paper: true },
  // The jumbo puzzle rather than the first set: its big letters still read at a social card's size.
  '/large-print-word-search': { kind: 'single', source: { file: '/printables/large-print-word-search-jumbo.svg' }, paper: true },
  '/printable-sudoku': { kind: 'single', source: { file: '/printables/sudoku-sampler.svg' }, paper: true },
  '/printable-sudoku/easy': { kind: 'single', source: { file: '/printables/easy-sudoku-4-per-page.svg' }, paper: true },
  '/printable-sudoku/medium': { kind: 'single', source: { file: '/printables/medium-sudoku-4-per-page.svg' }, paper: true },
  '/printable-sudoku/hard': { kind: 'single', source: { file: '/printables/hard-sudoku-4-per-page.svg' }, paper: true },
  '/printable-sudoku/blank': { kind: 'single', source: { file: '/printables/blank-sudoku-4-per-page.svg' }, paper: true },
  // Mazes (T22): one maze to a page reads best at a social card's size.
  '/printable-mazes': { kind: 'single', source: { file: '/printables/mazes-5-year-olds-1-per-page.svg' }, paper: true },
  '/printable-mazes/5-year-olds': { kind: 'single', source: { file: '/printables/mazes-5-year-olds-1-per-page.svg' }, paper: true },
  '/printable-mazes/7-year-olds': { kind: 'single', source: { file: '/printables/mazes-7-year-olds-1-per-page.svg' }, paper: true },
  '/printable-mazes/adults': { kind: 'single', source: { file: '/printables/mazes-adults-hard-1-per-page.svg' }, paper: true },
};
