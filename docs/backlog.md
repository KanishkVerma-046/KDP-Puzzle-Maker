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
- **T19** Thanksgiving and Christmas word search pages (`/thanksgiving-word-search`,
  `/christmas-word-search`): preset pages of the word search maker with their own guide
  content, themed word lists and printable PDFs (kids, adults, hard, answer key).
- **Pinterest pins for the printable pages (T19–T22)**: a 1000 × 1500 pin image per
  printable page, made after the build like the Open Graph images
  (`src/integrations/og-images.ts`, `src/lib/og/card.ts`): the page's H1, the printable
  page itself large, the site name. Pinterest otherwise takes the landscape og:image, so
  the tall pin needs its own hook (a `data-pin-media` image or a Save link; decide in T19).
- **T20** Printable sudoku pages (`/printable-sudoku`, lead "sudoku printable"): the main
  page plus easy, medium, hard and blank-grid pages, 4 per page layouts, answer keys.
- **T21** Large print word search page (`/large-print-word-search`, lead "large print word
  search printable"): the seniors angle, built on the large-print mode.
- **T22** Printable mazes for kids (`/printable-mazes`, lead "printable mazes for kids"),
  plus age pages ("for 5 year olds", "for 7 year olds").
- **T23** KDP cover template generator: a downloadable PDF/PNG cover template on the cover
  calculator page ("kdp cover template", about 4,300 searches a month on Wordtracker).
- **T24** Book builder page-by-page preview (moved from T16b).

## Later, in keyword-map order

- KDP royalty calculator (`/kdp-royalty-calculator`; also "kdp pricing calculator").
- Cryptogram maker and solver (`/cryptogram-maker`; the head term passes 10,000).
- Printable word search hub (`/printable-word-search`), linking every themed page.
- Low content books guide (`/guides/low-content-books`).
- Dot-to-dot printables (`/dot-to-dot-printables`).
- Word scramble maker (`/word-scramble-maker`).
- Crossword maker (`/crossword-maker`).
- A downloadable blank interior template on the trim sizes page ("kdp interior template",
  "kdp templates free download").

## Ideas (unscheduled)

- PDF worker size: shrink the PDF chunk, mainly fontkit (~341 KB gzipped).
- Maze sheets: Start/Finish beside the maze instead of above/below, for bigger mazes on
  multi-up sheets.
- Word search with clues: a clue per word (the solver finds the answer, then the word),
  for "word search maker with clues" (380 searches a month). Claimed nowhere until built (T17).
- Word search with a hidden message: the unused letters spell a phrase, read in order,
  for "word search maker with hidden message". Claimed nowhere until built (T17).
