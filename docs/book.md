# Book page plan (`src/lib/book`)

`planBook(input)` (`src/lib/book/plan.ts`) decides which page every part of a puzzle book
lands on. It is pure (no DOM) and deterministic. The page count planner on
`/kdp-calculators` shows its output, and the book builder's pagination (T14) builds on it:
**the page counts a plan gives are the page counts the builder's PDF has.** T14 must add a
test proving that, for the same input, the exported PDF's page count and the position of
each block equal `planBook()`'s.

## Input

- `sections`: puzzle sections in book order. Each has a puzzle type (`wordsearch`, `sudoku`,
  `maze`), a puzzle count (whole, ≥ 1), puzzles per page (1, 2 or 4) and solutions per page
  (4–9). Mixed books are normal: 50 word searches, 50 sudoku and 20 mazes.
- `frontMatter`: `title`, `copyright`, `belongsTo` ("This book belongs to") and `howToPlay`
  (one page per puzzle type used).
- `startOnRight`: each puzzle section, and the solutions section, starts on a right-hand page.
- `trim` and `paper`: for KDP's page limits and the spine width.

Impossible input (no sections, a count below 1, 3 per page, 10 solutions per page) throws.
KDP limit problems are not errors: they come back as `issues`.

## Order (fixed)

1. Title page: page 1, a right-hand page.
2. Copyright page: page 2, the back of the title page.
3. "This book belongs to" page.
4. How-to-play pages: one per puzzle type, in order of the type's first section.
5. Puzzle sections, in the given order.
6. Solutions, in the same section order. Each section's solutions start on a new page;
   the solutions section has no blanks between its sections.
7. One blank page at the end when the count is odd (KDP prints an even number of pages).

Front matter pages that are off are left out and the rest move up: with no title page, the
copyright page is page 1. Front matter never gets blank pages added.

## Pages

- Puzzles: `ceil(count / perPage)` pages; the last page holds `lastPageItems`
  (`count - (pages - 1) × perPage`), which may be fewer than `perPage`.
- Solutions: the same with `solutionsPerPage`.
- `startOnRight`: before each puzzle section, and before the first solutions page, a blank
  page is added when the next page would be even (left-hand). Each blank records why
  (`reason: 'start-on-right'`, `before`, `section`).
- Odd totals get one blank at the end (`reason: 'even-page-count'`). `pagesBeforeRounding`
  is the count before it, `totalPages` after; `blankPages` counts every blank.

## Limits

`normalizePageCount(pagesBeforeRounding, trim, paper)` from `@lib/kdp` checks the total;
its message (with the limits) becomes the issue: `page-count-too-low`,
`page-count-too-high` or `ink-paper-unavailable`. `spineWidth` is null while there is an
issue. No threshold for "too many" blank pages is invented: KDP rejects books with
"excessive" blank pages but gives no number, so the planner shows the count and says that.
