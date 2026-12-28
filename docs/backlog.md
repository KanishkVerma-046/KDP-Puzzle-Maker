# Backlog

The build order from T16b on, then ideas agreed for later. Order set by the owner on
29 October 2026 from the keyword map (`private/keyword-map.html`): seasonal pages first
(Thanksgiving is 26 November; "christmas word search" passes 10,000 searches a month), and
the site is still noindex. Page targets and lead keywords: `docs/seo-map.md`. Decisions
behind each task: `docs/decisions.md`.

## Scheduled

- **T16b** Builder and home page SEO, live links, Amazon disclaimer, SEO map.
  `/book-builder` goes live with its guide, FAQ and JSON-LD; the home page leads with
  "create low content books for free"; a footer line says the site isn't affiliated with
  Amazon; `docs/seo-map.md` assigns one lead keyword per page; an SEO test runs in CI.
- **T17** On-page SEO pass on every other live page against `docs/seo-map.md`: titles,
  meta descriptions, H1s, first paragraphs, H2s and FAQ questions, internal links.
- **T18** Launch pages and documents: Privacy, Terms, Cookies, About and Contact pages;
  the MIT licence for the puzzle engines; the public-repo audit (report only); the launch
  checklist (`docs/launch.md`). Split from T18b by the owner on 30 October 2026.
- **T18b** Production settings: launch values in `site.ts` (domain, indexing switch,
  analytics token, Search Console value), Cloudflare Web Analytics, icons and manifest,
  an Open Graph image per page, security and cache headers with a CSP, `ads.txt` and
  `security.txt`. The consent tool itself waits for AdSense approval (`docs/launch.md`).
- **T19** (done) Printable sets, the Thanksgiving and Christmas word search pages, holiday
  word lists, book builder presets, and a 1000 × 1500 Pinterest pin per set with a plain
  "Save to Pinterest" link (`docs/decisions.md`, T19).
- **T20** (done) Printable sudoku pages (`/printable-sudoku`, lead "sudoku printable"): the
  hub plus easy, medium, hard (with expert) and blank-grid pages, sudoku sheets and blank
  grids in the printable pack, the `sudoku` book preset (`docs/decisions.md`, T20).
- **T21** (done) Large print word search page (`/large-print-word-search`, lead "large print
  word search printable"): the seniors angle, jumbo print (24 pt letters), four new word lists,
  the `large-print-word-search` book preset (`docs/decisions.md`, T21).
- **T22** Printable mazes for kids (`/printable-mazes`, lead "printable mazes for kids"),
  plus age pages ("for 5 year olds", "for 7 year olds").
- **T20b** (done) 4×4 and 6×6 sudoku for kids (engine: implement the size configs from T4,
  uniqueness and a simple rater; then a `/printable-sudoku/kids` page and options in the
  maker). Keywords: printable sudoku for kids (600), 4x4 sudoku printable (130), 6x6
  sudoku printable (70).
- **T23** (done) KDP cover template generator: PDF, PNG (white, transparent) and SVG templates
  on the cover calculator, the builder's review and the page count planner (`docs/decisions.md`, T23).
  Follow-ups: the post-build bundle check (done: `npm run check:bundle`, in CI); test the
  largest PNG on a real iPhone (owner, `docs/launch.md`); hardcover templates with Phase 2
  hardcovers.
- **T24** (done) Book builder page-by-page preview (moved from T16b): spreads, margins overlay,
  page map, puzzles on demand from the export's job plan (`docs/decisions.md`, T24).

Next: the launch tasks (`docs/launch.md`), then the "Later" list below.

## Later, in keyword-map order

- Cryptogram maker and solver (`/cryptogram-maker`; the head term passes 10,000).
- Printable word search hub (`/printable-word-search`), linking every themed page.
- Low content books guide (`/guides/low-content-books`).
- Dot-to-dot printables (`/dot-to-dot-printables`).
- Word scramble sections in the book builder (R23 built the engine, maker and page drawing).
- Number fill-in sections in the book builder (R25 built the engine, maker and page drawing).
- Crossword sections in the book builder (R30 built the engine, maker and page drawing).
- A downloadable blank interior template on the trim sizes page ("kdp interior template",
  "kdp templates free download").

## Ideas (unscheduled)

- PDF worker size: shrink the PDF chunk, mainly fontkit (~341 KB gzipped).
- Printables build cache: content-addressed cache for generated PDFs, previews and pins, keyed by
  set settings + engine outputVersion + renderer version. Build it once a full build passes about
  60 s (T21 build time: `docs/decisions.md`, T21).
- Maze sheets: Start/Finish beside the maze instead of above/below, for bigger mazes on
  multi-up sheets.
- Word search with clues: a clue per word (the solver finds the answer, then the word),
  for "word search maker with clues" (380 searches a month). Claimed nowhere until built (T17).
- Word search with a hidden message: the unused letters spell a phrase, read in order,
  for "word search maker with hidden message". Claimed nowhere until built (T17).
