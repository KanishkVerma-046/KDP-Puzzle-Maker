# Book builder engine (`src/lib/book`)

`src/lib/book` is the book builder's engine, pure TypeScript with no DOM:

- `spec.ts`: **BookSpec**, the whole book as versioned JSON, and its validator.
- `plan.ts`: `planBook(input)`, which page every part of the book lands on. The page count
  planner on `/kdp-calculators` shows it too.
- `layout.ts`: `layoutBook(spec)`, the book page by page (boxes, slots, labels, page
  numbers) with every problem as an issue.
- `sections.ts`, `jobs.ts`: what each section means puzzle by puzzle, and `planJobs`, the
  puzzle worker's job.
- `front-matter.ts`, `examples.ts`: the book's own pages (title, copyright, belongs-to,
  how-to-play with worked examples, notes, the solutions heading), laid out from font
  metrics alone.
- `render.ts`: `renderBook(layout, results)`, the interior PDF (runs in the PDF worker).

**The page counts a plan gives are the page counts the builder's PDF has.** A property
test lays out 150 random specs and checks that `layoutBook`'s page count and every page's
kind, type and section equal `planBook`'s blocks; the renderer's tests check the PDF
against the layout (see "Rendering").

## planBook

### Input

- `sections`: puzzle sections in book order. Each has a puzzle type (`wordsearch`, `sudoku`,
  `maze`), a puzzle count (whole, ≥ 1), puzzles per page (1, 2 or 4) and solutions per page
  (1–9). Mixed books are normal: 50 word searches, 50 sudoku and 20 mazes.
- `frontMatter`: `title`, `copyright`, `belongsTo` ("This book belongs to") and `howToPlay`
  (one page per puzzle type used).
- `startOnRight`: each puzzle section, and the solutions section, starts on a right-hand page.
- `solutions` (default true): the solutions section; off, it and its blank are left out.
- `trim` and `paper`: for KDP's page limits and the spine width.

Impossible input (no sections, a count below 1, 3 per page, 10 solutions per page) throws.
KDP limit problems are not errors: they come back as `issues`.

### Order (fixed)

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

### Pages

- Puzzles: `ceil(count / perPage)` pages; the last page holds `lastPageItems`
  (`count - (pages - 1) × perPage`), which may be fewer than `perPage`.
- Solutions: the same with `solutionsPerPage`.
- `startOnRight`: before each puzzle section, and before the first solutions page, a blank
  page is added when the next page would be even (left-hand). Each blank records why
  (`reason: 'start-on-right'`, `before`, `section`).
- Odd totals get one blank at the end (`reason: 'even-page-count'`). `pagesBeforeRounding`
  is the count before it, `totalPages` after; `blankPages` counts every blank.

### Limits

`normalizePageCount(pagesBeforeRounding, trim, paper)` from `@lib/kdp` checks the total;
its message (with the limits) becomes the issue: `page-count-too-low`,
`page-count-too-high` or `ink-paper-unavailable`. `spineWidth` is null while there is an
issue. No threshold for "too many" blank pages is invented: KDP rejects books with
"excessive" blank pages but gives no number, so the planner shows the count and says that.

## BookSpec (`spec.ts`)

One plain object describes a book. The builder's URL and state (T16) and saved presets
(Phase 2, export and import as JSON) are this object. Change its shape only with a new
`specVersion` and a migration.

| Field | Default | Values |
|---|---|---|
| `specVersion` | 1 | the current version |
| `seed` | 2026 | whole number from 0 to 4294967295 |
| `title`, `subtitle`, `author` | "Puzzle Book", "", "" | text (100, 150, 100 characters) |
| `trim` | `8.5x11` | a KDP paperback trim id |
| `paper` | `black-white` | a KDP ink and paper id |
| `bleed` | false | |
| `margins` | `recommended` | `minimum`, `recommended` (docs/kdp-rules.md) |
| `largePrint` | false | Atkinson, every text item at 16 pt or more |
| `largePrintAnswers` | `compact` | large print only: `compact` answer thumbnails may set letters and digits down to 12 pt; `full` keeps 16 pt, so fewer fit a page |
| `pageNumbers` | `{ show: true, position: 'outside' }` | position `outside` or `centre` |
| `frontMatter` | all on | `title`, `copyright`, `belongsTo`, `howToPlay` |
| `numbering` | `global` | `global` ("Puzzle 37") or `per-section` ("Sudoku 12") |
| `solutions` | `{ include: true, perPage: 6 }` | 1 to 9 per page |
| `startOnRight` | true | |
| `frontMatterNumbers` | false | copyright, belongs-to and how-to-play pages show their numbers |
| `copyrightCredit` | false | "Puzzles created with <site> (<host>)" on the copyright page |
| `copyrightText` | "Copyright © {year} {author}. All rights reserved." | up to 600 characters; {year}, {title}, {author}; a line break starts a paragraph |
| `blankPageStyle` | `blank` | `blank` or `notes` |
| `sections` | one word search section | 1 to 6 sections |

Puzzle pages in a book never carry a credit line (the makers' "Made with" line is for
single printables only); the only credit a book can have is `copyrightCredit`.

The section limits (6 sections, 500 puzzles each) are `BOOK_PLAN_LIMITS` in `plan.ts`,
shared with the page count planner, so a planned book can always be built.

Every section has `id`, `type`, `count` (1 to 500), `perPage` (1, 2 or 4) and `title` (its
name, used by per-section numbering; default "Word Search", "Sudoku", "Maze"). Then:

- Word search: `words` (`{ source: 'themes', themes: [ids] }`, used in rotation: puzzle N
  takes theme N mod the count and is titled after it; or `{ source: 'custom', list }`),
  `wordsPerPuzzle` (5 to 40, default 15), `gridSize` (10 to 25, default 15), `difficulty`
  (sets directions and filler from `wordSearchPresets`; default medium), `answerStyle`
  (`line` or `capsule`).
- Sudoku: `difficulty`, one level or a mix of whole percentages adding up to 100
  (`{ easy: 25, medium: 25, hard: 25, expert: 25 }`; 0% levels are dropped), and `order`
  (`as-generated` or `easiest-first`).
- Maze: `audience` (kids, adults), `difficulty` (the preset), `size` (`{ cols, rows }`,
  5 to 100), `algorithm`, `endpoints`. Missing ones come from the level's preset for the
  audience (`mazePresetFor`): its paths, Finish and the middle of its size range. The size
  is never worked out from the page: the box depends on the page count (the gutter), so
  another section's count would change the mazes. The layout says when a size doesn't fit.

### Section ids

`id` is short and URL-safe (1 to 12 of `a–z`, `0–9`, `-`), made when the section is added
(`newSectionId`: "s" and one past the highest "sN", so a removed section's id isn't
reused while a higher one exists) and kept when sections are reordered. Puzzle seeds come
from it, never from the section's position. A spec with no ids (saved before they existed)
gets `s1`, `s2`… by position, the labels it had before, so its puzzles don't change. A bad
or repeated id is an issue and the section gets a fresh one.

`validateBookSpec(json)` returns `{ spec, issues }`, with hand-written checks and no
dependency. Unknown fields are ignored (left out of `spec`) and missing ones get
defaults. Each bad value is an issue `{ path, message }` (`sections[1].count`, in plain
English, naming the section and the allowed values), with the default standing in, so a
spec with issues still lays out. A section of unknown type is left out. A missing
`specVersion` means the current version; a newer one is refused. `SPEC_MIGRATIONS[n]`
turns version n into n + 1 (none yet). A spec round-trips through JSON unchanged.

## Layout (`layoutBook`)

`layoutBook(spec, { wordLists })` returns `{ spec, plan, pageCount, margins, pageSize,
pages, issues }`. The word lists (`{ id: { title, words } }`) give word search titles, fit
checks and list checks. The order of work matters, because KDP's gutter depends on the
page count:

1. Validate the spec (its issues come first).
2. `planBook` gives every block and the final page count, after start-on-right blanks and
   the even rounding. Puzzles per page are fixed by the spec, so the count never depends
   on the margins.
3. The gutter for that final count (`marginsFor`). For example, 151 content pages print as
   152, in the 151–300 band, and the whole book gets that band's gutter (tested). A count
   outside KDP's range (already an issue) uses the nearest band, so the book still lays out.
4. `contentBox()` for each side: right-hand (odd) pages have the gutter on the left; the
   boxes mirror.
5. With page numbers on, a footer band (`pageNumberBand`: 9 pt Geist plus a 9 pt gap; large
   print 16 pt Atkinson plus 12) comes off the bottom of every content box. The rest is the
   page's `body`. Numbers never sit in the margin. On the outside edge (right on right-hand
   pages) or centred. See "Page numbers" below for which pages show one.
6. Slots in the body. A puzzle page takes the whole body for one puzzle, or the sheet grid
   (`sheetGrid`, the multi-up sheets' cells: same gap, mazes in two columns) for 2 or 4,
   with no page heading: each puzzle carries its own label. A solutions page splits the
   body with `thumbnailBoxes`; the first solutions page first takes a "Solutions" heading
   off the top (`layoutSolutionsHeading`, the puzzle heading's size), so its slots are a
   little smaller. Later solutions pages keep their whole body: a heading there would
   shrink their thumbnails too. A section's last page uses the first cells.
7. Every puzzle and solution is fit-checked in its real slot with `fitPuzzleSlot` and
   `fitSolutionSlot`, the layouts the renderer draws. Before generation a word search is checked
   with the longest words it could get, and an easiest-first sudoku with each level of its mix.

Puzzle placement: a one-a-page puzzle keeps its heading at the top of the body with the
puzzle centred below it. On 2- and 4-up pages each puzzle is compact: its label and
puzzle are centred together in its slot (a maze with the room its Start and Finish bands
reserve, so mazes in a row line up whatever their exits). A section's last page with
empty rows centres the rows it uses in the body. Solutions stay top-aligned under their labels.

Each page has `number`, `side`, `kind` (title, copyright, belongs-to, how-to-play with its
`type`, puzzles, solutions, blank), `type` and `section` where they apply, `content`,
`body`, `pageNumber` (text, font, size, x, baseline), `heading` (the solutions heading, or
null) and `slots`. A slot has `section`,
`index` (its position in the section, in book order), `label`, `title` (a word search's
theme) and `box`.

### Page numbers

Every page is counted, so a number shown always equals the physical page number. Which
pages show one:

- Title page and blank pages (start-on-right and the even-count blank, including a
  "notes" blank): never.
- Copyright, belongs-to and how-to-play pages: only with `frontMatterNumbers` (default
  off). Off, the first number appears on the first puzzle page.
- Puzzle and solutions pages: always (when page numbers are on).

### Labels

Global numbering counts puzzles across the book in section order ("Puzzle 37").
Per-section numbering restarts at 1 under the section's title ("Sudoku 12"). Displayed
numbers follow the sections' positions; seeds follow their ids, so moving a section
renumbers its puzzles without changing them. A solution's
label is its puzzle's, exactly. A puzzle's heading is its label, then a word search's
theme ("Puzzle 37: Animals") or a sudoku's or maze's level ("Puzzle 12 · Hard").

### Issues

Each issue is `{ code, severity, message, path?, section? }`; an `error` stops the PDF, a
`note` is for the seller to read. In order:

1. The spec's own (`spec`).
2. planBook's KDP page limits.
3. `validateInterior` on the final page size and margins (its page-count codes are left to
   planBook).
4. Word lists: `word-list-missing`, `word-list-too-short`, `word-list-invalid`,
   `word-too-long`.
5. `unsupported-character`: a title, subtitle, author, copyright text or (per-section
   numbering) section title with a character outside `PDF_CHARSET`, naming the field and
   the character. While there is one, the checks below wait (the text can't be measured).
6. Fit: `puzzles-dont-fit` and `solutions-dont-fit`, one per section, each with a fix: the
   counts per page that fit, else the largest maze or grid that does, else the fit check's
   reason.
7. `front-matter-doesnt-fit`: a front matter page laid out in its body that can't fit at
   its smallest sizes, with the field to change (`title`, `subtitle`, `author`,
   `copyrightText`, `frontMatter.howToPlay`, `frontMatter.belongsTo`).
8. `blank-pages`: a note with the count and the plain KDP note, never a threshold. Notes
   pages are counted here too: they are still filler, never a way round KDP's rule.

## Generation plan (`planJobs`)

`planJobs(layout, { wordLists })` returns `{ ok, bookSeed, items, sections, issues }`, from
the layout's validated spec. There is one worker item per puzzle, in section order,
labelled by its section's id and its place in the section: `s2-p17` is puzzle 17 (from 1)
of the section with id `s2`. Each puzzle's seed is `deriveSeed(bookSeed, label)`, so a
section's count or settings never change another section's puzzles, and neither does
removing, inserting or moving a section: only the displayed numbers shift (tested).

- Word search: the item gets the puzzle's pool (its theme list, or the custom list) and
  `wordCount` (the words per puzzle). The engine chooses that many with the puzzle's own
  seed (`fork('words')`): no repeats, in list order, recorded in `settings.words`. A list
  shorter than the words per puzzle, a missing list, a word longer than the grid or a
  custom list the engine refuses is an issue, and `ok` is false.
- Sudoku: each item's level comes from the mix, spread through the section
  (`sudokuLevels`). Counts per level: the percentage of the count rounded down, then the
  leftovers one each to the largest remainders (ties: the easier level). Order: puzzle i
  takes the level furthest behind its share at that point (target × (i + 1) / count, less
  what it has), ties to the easier level. So 25% each gives easy, medium, hard, expert, easy…
- `bookOrder(plan, results)` gives, per section, the item that fills each position. As
  generated, position i is item i. Easiest first sorts the section by the rating's level,
  then its score, then generation order. Labels and numbers stay with positions, so
  "Puzzle 1" is the easiest sudoku and its solution is labelled the same, while its seed
  label is whichever `<id>-pN` made it.
- Maze: the section's size, algorithm and endpoints.

Measured: a 300-puzzle, three-section book (228 pages) lays out and plans in about 20–30 ms
in Node.

## Rendering (`render.ts`, `front-matter.ts`)

`renderBook(layout, results, { fonts, creationDate? })` returns the interior PDF's bytes.
`results` are the puzzle job's items keyed by label (`resultsByLabel(items)`); the renderer
puts them in book order itself (`bookOrder`, so an easiest-first section is sorted by
rating). It refuses a layout with an error issue, and throws on a missing puzzle or one of
the wrong kind. `drawBook(doc, layout, results, { year })` draws into a document made by
`createBookDocument` (title and author metadata; the book's fonts, embedded and subset
once: Geist Regular, Medium and SemiBold, or Atkinson Hyperlegible Regular and Bold in
large print). The copyright {year} is the creation date's (UTC); `layoutBook` takes a
`year` for its fit check (default this year). Same layout, results and date: same bytes.

Every page is the layout's page: one PDF page each, the trim (or trim plus bleed) in size,
everything drawn inside its content box through PdfPage's guards.

- **Puzzles**: each slot is drawn from its own fit check (`fitPuzzleSlot` with the made
  puzzle's words, level or exit side), by `renderWordSearch`, `renderSudoku` or
  `renderMaze`. The heading is the puzzle's label, so a one-a-page puzzle has the makers'
  heading ("Puzzle 1: Animals").
- **Solutions**: `drawAnswerThumbnail` with `solutionSlotOptions` (the fit check's options,
  `largePrintAnswers` included), under the "Solutions" heading on the first solutions page.
- **Page numbers**: the layout's `pageNumber`, in the footer band.
- **Title page**: title (Geist SemiBold 36 pt, down to 20 pt, up to 5 lines), subtitle
  (Regular 18 to 12 pt, 5 lines) and author (Medium 16 to 11 pt, 3 lines), centred; the
  title block starts a fifth of the way down, the author sits near the foot. Long text
  wraps and shrinks in 0.5 pt steps; text that still can't fit is a
  `front-matter-doesnt-fit` issue. Large print: Atkinson Bold 40 to 24 pt, Regular 24 to
  16 and 22 to 16.
- **Copyright page**: `copyrightText` with its placeholders filled in (an empty value
  leaves no stray space), then the optional credit line, in small type (9 pt; large print
  16 pt) flush left at the foot of the page. The default text is short and neutral. It's a
  starting point for sellers, not legal advice: the seller is responsible for their own
  copyright notice.
- **This book belongs to**: the heading centred a little above the middle and a 1 pt
  writing line (1.25 pt in large print) under it.
- **How to play**: one page per puzzle type used. The copy is CC BY 4.0 in
  `src/content/book/how-to-play.json` (`reviewed: false` until the owner edits it): a
  heading, short paragraphs (11 pt, or 18 pt in large print, in a column at most 5 or 6 in
  wide) and a caption. Below the text, a worked example drawn by the puzzle's own
  renderer and guards from hand-written data (`examples.ts`; page code never runs the
  engines): a 6 × 6 word search with FOX and SUN marked in the first word search section's
  answer style, one sudoku box with its missing 5 in the answer shade, a 4 × 4 maze with
  its path (laid out at the adults' minimum square, so Start and Finish stay small). The
  example is left out when there isn't room (large print word search on 6 × 9 and 5 × 8);
  the text alone not fitting is an issue.
- **Blank pages**: `blankPageStyle: 'blank'` leaves them empty; `'notes'` gives them a
  "Notes" heading and writing lines (0.75 pt, 30% grey, every 24 pt; 36 pt in large print)
  down to the foot of the body. Either way they have no page number and count as blank pages.

### Tests

`render.test.ts` renders seven books (one type; three mixed sections with 2 and 4 per page;
start-on-right off with per-section numbering, numbered front matter and centred numbers;
large print with notes pages and the credit; a large-print word search with compact answers
4 a page; large print with full-size answers 2 a page; no page numbers)
across 8.5 × 11, 8 × 10, 6 × 9 and 5 × 8, and checks: the page count and every MediaBox;
every element inside its content box, with the gutter on the inside edge; page numbers on
exactly the right pages, with their own number, in the footer band; every label on its
puzzle and the same label on its solution; each slot's letters, digits or walls equal its
label's puzzle; only the book's fonts, embedded and subset; line weights, text sizes and
shades (16 pt in large print, 12 pt in compact answer grids); multi-up puzzles centred in
their slots, mazes in a row aligned; `validateInterior`; byte-identical output.
`front-matter.test.ts` covers the front matter layouts on every trim.

Measured (Node, `render.benchmark.test.ts`): the 228-page, 300-puzzle mixed book on
8.5 × 11 (100 word searches, 120 sudoku 4 a page, 80 mazes 2 a page, solutions 6 a page)
is 761 KB; layout and puzzles take ~2.8–3.3 s, the PDF ~3.1–3.4 s (drawing ~2.6–2.9 s,
saving ~0.5 s); peak heap ~160 MB (from ~28 MB), RSS ~340–380 MB (from ~120 MB) in the
Vitest worker.
