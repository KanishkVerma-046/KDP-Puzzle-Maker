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
- `page-drawing.ts`: `drawBookPage`, one layout page as drawing calls on any surface, and
  `bookPageList`, that page as a display list (no pdf-lib: the preview uses it too).
- `render.ts`: `renderBook(layout, results)`, the interior PDF (runs in the PDF worker).
- `preflight.ts`: `preflightBook(layout)`, the report for the UI (pages, margins, spine,
  cover, issues, the KDP upload checklist).
- `limits.ts`: `bookLimits(layout)`, what the builder may offer (counts per page, grid and
  maze sizes, solutions per page) by the layout's own fit checks (see "Builder limits").
- `export.ts`: what the page needs around an export (file name, theme ids, progress).
  The export itself is `src/lib/workers/book-export.ts`, in the PDF worker (see "Export").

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
5. Puzzle sections, in the given order (each after its title page, when `dividers` is on).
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
issue. KDP allows 4 blank pages in a row at the start or middle and 10 at the end (`BLANK_PAGES` in
`src/lib/kdp`), so the planner shows the count and states those limits.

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
| `solutions` | `{ include: true, perPage: 4 }` | 1 to 9 per page (auto-fit lowers 4 to the most that fit) |
| `startOnRight` | true | |
| `frontMatterNumbers` | false | copyright, belongs-to and how-to-play pages show their numbers |
| `copyrightCredit` | false | "Puzzles created with <site> (<host>)" on the copyright page |
| `copyrightText` | "Copyright © {year} {author}. All rights reserved." | up to 600 characters; {year}, {title}, {author}; a line break starts a paragraph |
| `blankPageStyle` | `blank` | `blank` or `notes` |
| `dividerPages` | absent | `true`: a title page before each section (see "Section title pages") |
| `pageStyle` | absent | `line`, `double`, `corners` or `rounded` (see "Page styles") |
| `sections` | one word search section | 1 to 6 sections |

Puzzle pages in a book never carry a credit line (the makers' "Made with" line is for
single printables only); the only credit a book can have is `copyrightCredit`.

The section limits (6 sections, 500 puzzles each) are `BOOK_PLAN_LIMITS` in `plan.ts`,
shared with the page count planner, so a planned book can always be built.

Every section has `id`, `variant` (default 0; see "Section variants"), `type`, `count` (1 to
500), `perPage` (1, 2 or 4) and `title` (its name, used by per-section numbering; default
"Word Search", "Sudoku", "Maze"). Then:

- Word search: `words` (`{ source: 'themes', themes: [ids] }`, used in rotation: puzzle N
  takes theme N mod the count and is titled after it; or `{ source: 'custom', list }`),
  `wordsPerPuzzle` (5 to 40, default 15), `gridSize` (10 to 25, default 15), `difficulty`
  (sets directions and filler from `wordSearchPresets`; default medium), `answerStyle`
  (`line` or `capsule`), and optionally `messages` (hidden messages, R16; absent for none; up to
  500 lines of 100 characters, blank lines dropped). Puzzle N takes message N mod the count. Each
  must fit `messageRoom` (grid cells less the longest `wordsPerPuzzle` words of any list of the
  section), else a `message-too-long` issue at `sections[i].messages`; so every puzzle has room
  for it. A blocked word the message makes is `message-invalid` (`blockedMessageProblem`); a
  listed word inside it, either way, is a `message-clash` note (`messageClashes`). The page takes the blanks under the word bank (the message on solution thumbnails); limits
  and auto-fit ignore messages, so no setting is changed to make room: the fit issue says so.
- Sudoku: `size` (9, 6 or 4; default 9, T20b), `difficulty`, one level or a mix of whole
  percentages adding up to 100 (`{ easy: 25, medium: 25, hard: 25, expert: 25 }`; 0% levels
  are dropped), and `order` (`as-generated` or `easiest-first`). 6 × 6 and 4 × 4 take easy
  and medium only (a blocking issue by the difficulty otherwise); a 4 × 4 section holds up
  to 288 puzzles (`BOOK_LIMITS.fourByFourPuzzles`, one per different grid; an issue by the
  count beyond it, and the builder's count field stops there). Switching a section's size
  keeps what the size offers (`sudokuDifficultyForSize`: hard becomes medium, a mix with
  both easy and medium becomes half each).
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

### Section variants

"New puzzles for this section" adds 1 to the section's `variant`. Above 0 it joins the job
labels (`s2-v1-p17`), so the section's seeds change and nothing else does; at 0 the label
is `s2-p17`, as before variants existed, so no saved book changes (tested in jobs.test.ts,
and in the browser: 71 of 96 pages byte-identical, the rest the rerolled section's).

### Settings file

`serializeSpec(spec)` writes the validated spec as indented JSON (`specVersion` first);
`parseSpec(text)` reads one back through the migrations. Unlike `validateBookSpec`, any bad
value refuses the file with every issue in plain words: loading defaults in their place
would make a different book from the one saved. Not JSON, no `specVersion` or `sections`,
over 1 MB or a newer version: refused with one sentence. The builder's download
(`<pdf name>-settings.json`) and "Load settings" use these; it's also the plan's saved presets.

### Presets (`presets.ts`, T19)

Ready-made books the builder opens from a link, `/book-builder?preset=<id>`. Only the ids in
the typed registry are accepted (`isBookPresetId`); anything else is ignored. Each is an
ordinary spec (validated, a fresh copy each call), and a test lays each out with no blocking
issues from word lists that exist.

| Id | Book | Sections |
|---|---|---|
| `christmas` | "Christmas Word Search", seed 1225 | 60 word searches, 15 × 15, 15 words, medium, themes christmas and winter-holidays |
| `thanksgiving` | "Thanksgiving Word Search", seed 1126 | 40 word searches, 15 × 15, 15 words, medium, theme thanksgiving |
| `valentines` (R01) | "Valentine’s Day Word Search", seed 214 | 40 word searches, 15 × 15, 15 words, medium, theme valentines |
| `st-patricks` (R02) | "St. Patrick’s Day Word Search", seed 317 | 40 word searches, 15 × 15, 15 words, medium, theme st-patricks |
| `easter` (R03) | "Easter Word Search", seed 328 | 40 word searches, 15 × 15, 15 words, medium, theme easter |
| `sudoku` (T20) | "Sudoku Puzzle Book", seed 2120, 8.5 × 11 | 120 sudoku, 34/33/33 easy/medium/hard, easiest first, 2 per page |
| `kids-sudoku` (T20b) | "Sudoku for Kids", seed 2123, 8.5 × 11 | 60 4 × 4 four a page, then 60 6 × 6 two a page, each 50/50 easy/medium, easiest first |
| `large-print-word-search` (T21) | "Large Print Word Search", seed 2121, 8.5 × 11, large print, compact answers, blank pages blank | 100 word searches, 13 × 13, 12 words, easy, themes nostalgia, birds, garden, travel, music |

The builder (`state.start`): with no draft, the preset opens at once (and becomes the draft);
over a draft that differs from it, an inline notice asks first ("Open the … book" or "Keep my
book"). The `preset` parameter is then removed from the address, so a reload keeps what the
visitor chose. The holiday printable pages link here from their sellers' section.

### Section title pages (R12)

`dividerPages: true` puts one title page (`kind: 'divider'`) before each puzzle section,
never before the solutions. `dividerPages` and a section's `dividerLine` (up to 150
characters) are optional and absent when off or empty, so older settings files, drafts and
PDFs are unchanged and `specVersion` stays 1.

- **Order and sides**: the title page is the section's first page, so `startOnRight` puts
  *it* on a right-hand page and the puzzles start on its back. No blank page goes between
  them (that would add filler against KDP's blank-page limits); with `startOnRight` off it
  follows the page before.
- **Numbers**: it is counted but shows none, like the book's title page. Puzzle numbers,
  labels and seeds don't change. The builder has no contents page.
- **Text**: the section's name (the type's when empty), then the line, centred a little
  above the middle at the title page's title and subtitle styles (`layoutDividerPage`);
  large print uses Atkinson at 16 pt or more. Text that can't fit or print is an issue on
  `sections[i].title` or `sections[i].dividerLine`.
- **Gutter**: the extra pages can cross into a wider gutter band, leaving a grid or maze at
  the largest size or solutions per page too big. Title pages change no setting: with them
  on, `autoFit` runs on the limits of the book without them, so on then off gives back the
  same spec. The fit issue (and KDP's page maximum) says the title pages caused it
  (`blameDividers`), and the size sliders keep showing the size the book holds.

### Page styles (R13)

`pageStyle` adds a border and a matching heading mark (`page-style.ts`); absent (or `none`
in a file) is the book as before, byte for byte. Drawing only: the layout, fit checks, jobs,
limits and seeds never read it, so no puzzle or setting can change.

- **Where the border goes**: between the content box and KDP's minimum margins, in the room
  the `recommended` profile adds (`MARGIN_ALLOWANCES`, at least 9 pt). Its lines stay 4 to
  8.25 pt outside the content box. Every page has it except blank ones (notes pages do).
- **Minimum margins** (settings files only) leave no room: nothing is drawn and the
  `page-style-no-room` issue on `pageStyle` blocks export until the style is None.
- **Heading marks** sit centred under every heading (book and section titles, a wrapped one
  under its last line; front matter, notes, Solutions, puzzle labels; not solution thumbnails),
  in the space headings already leave. They never depend on the heading's width, so a book
  never mixes marked and unmarked pages. Nothing moves to make room.
- `corners` is heavy corners on a fine frame: loose brackets looked like bars beside wide headings.

### Seller font (R14)

`titleFont` (optional spec field, the file's name; absent is the book as before, byte for
byte) sets titles, headings and front matter text in the seller's TTF or OTF. Never puzzle
content, answers, thumbnail labels, page numbers or large-print body text.

- The file is never stored (draft, settings, server): the builder keeps it in memory for the
  visit. A spec that names a file not chosen gets the `font-missing` error on `titleFont`.
- The PDF worker reads it (`lib/pdf/read-font.ts`: refuses TTC, WOFF, variable, colour,
  restricted-licence `fsType`, symbol cmaps, CID-keyed CFF, over 5 MB; makes a trial PDF) and
  returns plain metrics and glyph outlines (`SellerFontData`; no fontkit on the page). Glyphs
  that would draw nothing count as missing.
- **Embedded whole, never subsetted** (fontkit's subsetter writes unreadable CFF fonts and
  loses letters from some TrueType ones): an OTF's `CFF ` table alone, a TTF's whole file.
  The PDF grows by about the file's size, compressed. Check real fonts by rendering the PDF.
- **It never changes a layout**, so no page, issue, limit or puzzle moves: headings are set
  inside the built-in heading's line (`sellerHeading`); wrapped front matter must fit the
  page's room. Text it can't set (missing character, too wide or tall) stays built-in, with the
  `font-not-used` note.
- Drawn one glyph per character (no shaping or kerning); the preview draws the same outlines.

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

## Builder limits (`bookLimits`)

`bookLimits(layout, { wordLists })` gives, per section, the puzzles per page that fit (at the
smallest grid or maze, so choosing one brings the size down), the largest word search grid
and maze size at the section's count per page (the puzzle's fit check's `largest`, and,
while the book has solutions, the thumbnail's at one a page), and the solutions per page
every section's thumbnails fit at their current size. A word search is checked with every
theme it rotates through. While the text can't be measured (`unsupported-character`) or a
list isn't loaded, everything is offered (`unknown`). Property-tested against `layoutBook`
on five trims and print sizes: an offered value never comes back as a fit issue, and the
next size up does. `autoFit` (`src/lib/tools/builder.ts`) uses it after each change.

Defaults live in `BOOK_DEFAULTS` (`src/lib/book/defaults.ts`): trim, paper, front matter,
right-hand starts, 1 puzzle and 4 solutions a page. `defaultBookSpec` and the page count
planner both read it. `defaultSolutionsPerPage(type, trim, count)` is the default, or the
largest count below it that fits a default section of that type (what `autoFit` leaves a
new one-section book with; tested on every trim). The planner gives it to each new section
and to a URL section without its own count; a later trim change keeps what the visitor has.

## Generation plan (`planJobs`)

`planJobs(layout, { wordLists })` returns `{ ok, bookSeed, items, sections, issues }`, from
the layout's validated spec. There is one worker item per puzzle, in section order,
labelled by its section's id, its variant above 0 and its place in the section: `s2-p17` is
puzzle 17 (from 1) of the section with id `s2` (`s2-v1-p17` after one reroll). Each puzzle's seed is `deriveSeed(bookSeed, label)`, so a
section's count or settings never change another section's puzzles, and neither does
removing, inserting or moving a section: only the displayed numbers shift (tested).

- Word search: the item gets the puzzle's pool (its theme list's words short enough for the
  grid, or the custom list) and
  `wordCount` (the words per puzzle). The engine chooses that many with the puzzle's own
  seed (`fork('words')`): no repeats, in list order, recorded in `settings.words`. A list
  shorter than the words per puzzle, a missing list, a custom word longer than the grid or a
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
- Sudoku items name only the level on 9 × 9 (as before T20b); 6 × 6 and 4 × 4 items add
  `size`, and 4 × 4 ones a deck place (`sudokuDeckSeed(bookSeed, id, variant)`, index =
  place in the section), so a section's 4 × 4 puzzles all have different solutions. The
  job runner remakes any sudoku that repeats one earlier in the book (`docs/engines.md`).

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

One drawing, two outputs (T24): `drawBookPage(surface, layout, page, { year, puzzle })`
draws a page onto any `DrawSurface` (`src/lib/pdf/surface.ts`: `path` and `text`, with
lines, polylines and rectangles built from them once). `renderBook` draws each page into a
`DisplayList` (`src/lib/pdf/display-list.ts`, which records the calls) and replays it onto
the PDF page, so the PDF gets exactly the calls it got before, in order: the seven render
cases' bytes are pinned by sha256 goldens recorded before the change. The builder's
preview writes the same list as SVG (`src/lib/pdf/svg-writer.ts`). The renderers
(`renderWordSearch`, `renderSudoku`, `renderMaze`, `drawAnswerThumbnail`, the sheets) take a
`DrawSurface`; `PdfPage` is one. A slot whose puzzle `puzzle(slot)` doesn't return is left
empty and listed in `missing` (the preview's placeholders; a PDF never has one, since
`renderBook` checks every puzzle first).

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
  answer style, one sudoku box with its missing 5 in the answer shade (T20b: the largest
  grid the book uses sets the box, 2 × 3 missing a 5 or 2 × 2 missing a 4, and the rule names
  its digits: “every 2 × 2 box holds each digit from 1 to 4”; several sizes list each,
  `howToPlayCopy`, tokens in the JSON; a 9 × 9 book reads exactly as before), a 4 × 4 maze with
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

`renderBook` takes `onPage(done, total)`, awaited after each page: the export reports
progress and checks for a cancel there.

## Preview (T24, the builder's "Page by page")

The review shows the book page by page before any PDF is made: `src/lib/tools/book-preview.ts`
(logic), `src/components/tools/builder/preview.ts` (state and the puzzle runner),
`BookPreview.tsx` and `BookPageSvg.tsx` (UI), loaded by `PreviewSlot.tsx` only when the
review comes within 800 px of the screen (about 24.5 KB, 10 KB gzipped, off the first load).

- **Pages**: each page is `bookPageList` → `svgPage`: the PDF's own calls as SVG, in its
  order (texts by font, size, shade and baseline; paths by stroke, fill and bounds; tested
  page by page against the recorded PDF for five books). No pdf-lib on the main thread
  (`check:bundle`). Large print uses the Atkinson preview woff2, loaded only then.
- **Spreads**: page 1 alone on the right, then 2–3, 4–5, …; an even last page alone on the
  left. Spreads from 48rem wide, single pages below. "Show margins" overlays the trim, the
  content box, the gutter (the inside margin: left on right-hand pages, right on left-hand
  ones) and the page-number band (`marginGuides`).
- **Puzzles**: made through the puzzle worker from `planJobs` (the export's labels, options
  and book seed, so the export's seeds), first for the pages in view, then for the next view
  (prefetched); a job for a view that's no longer needed is aborted. Cached by
  `previewKeys`: the book seed and the item (label and options), so a change to one section
  (settings or a reroll) remakes only that section. Two cases need more than the slots shown:
  an easiest-first sudoku section is sorted by rating, so any of its pages needs the whole
  section; and a 4 × 4 or 6 × 6 sudoku depends on every earlier sudoku of its size in the
  job (the job remakes repeats, `run-job.ts`), so its job includes them all, in job order,
  and its key carries a hash of theirs (a test with a 340-puzzle 4 × 4 section, where the
  full job remakes some, checks the preview gets the same puzzles; 9 × 9 never repeats).
- **Navigator**: first, previous, next, last, a page field, jump buttons (title page, each
  section's first page, solutions), arrow keys, Page Up/Down, Home and End on the focused
  stage; a polite live region reads "Page 7 of 120: Puzzle 1 (Word search)". Each page SVG
  is `role="img"` with "Page 7, right-hand page: …".
- **Page map**: one block per page (front matter, puzzles, solutions, blank), each a button
  named "Page 12: Blank page", one tab stop (arrow keys move, Enter shows); blank pages are
  hatched as well as named; the page in view is outlined. Not virtualised: KDP's 828-page
  maximum keeps it small enough.



```ts
const pdf = createPdfClient();
const { blob, fileName, report } = await pdf.exportBook(spec, { onProgress, signal, creationDate? });
```

- Main thread: validates the spec only to find the theme lists it uses (`bookThemeIds`),
  loads those (`loadWordList`, one small chunk each) and sends their words with the spec.
  The worker never fetches anything but the fonts.
- PDF worker, all of it (`exportBookBytes`): `layoutBook` → `preflightBook` (blocking
  issues refuse the export with their messages, code `blocked`; notes such as blank pages
  don't) → `planJobs` → `runJob` for the puzzles (fonts download meanwhile) →
  `renderBook` (puts easiest-first sections in order) → bytes, transferred back. One worker,
  so no results cross between workers and one flag stops everything. The engines now join
  the PDF worker chunk.
- Progress: one bar, two phases: "Making puzzles 37 of 300", then "Building pages 112 of
  228", throttled to 50 ms (each phase's first and last always sent), ending at 100% once
  saved. The phases' shares come from per-step costs measured in Chrome (`EXPORT_COSTS`:
  sudoku by level, word search, maze, drawing and saving per page), so a sudoku-heavy book
  gives the puzzles more of the bar.
- Cancel: aborting the signal rejects at once (AbortError) and terminates the worker; the
  next export starts a fresh one. On the main-thread fallback the host gets `cancel` and
  stops at its next pause between puzzles or pages.
- Errors (`PdfExportError`): `blocked` (`issues`), `engine` (`puzzle`: item label, seed and
  "Section 2 (Sudoku), puzzle 17"), `filler` (a word search's filler kept spelling a blocked
  word from every seed; `puzzle.shown` is the printed label, "Puzzle 24", and
  `puzzle.section` "Section 1 (Animals)"; the copy never names the word), `guard` and `doesnt-fit` (`puzzle` when drawing one),
  `fonts`, `internal`. `toolError` turns each into page copy and logs the puzzle's seed.
- File name: `bookFileName`, the title as a slug then the trim (`big-book-of-word-search-6x9.pdf`;
  no title: `puzzle-book-…`).
- Same spec and `creationDate`: the same bytes in the browser as in Node (checked).

### Preflight report (`preflightBook`)

Every number comes from the layout or `src/lib/kdp`: trim, paper and bleed; the PDF page
size; pages (final, before rounding, added by rounding, blank, KDP's limits); margins used
with the profile named ("KDP minimum" or "Recommended…") next to KDP's minimums; spine
width and whether spine text is allowed; the full cover size, and the cover calculator's
link with trim, pages and paper filled in; `validateInterior`'s result; every layout issue,
grouped as blocking (errors) or warnings (notes); and a KDP upload checklist (upload as it
is with the matching bleed option, same trim and paper, the cover size shown, KDP's
previewer, a printed proof). Spine, cover and the calculator link are null while the page
count can't be printed. Tested against layoutBook and the KDP functions over five specs.

### Measured (T15b, headless Chrome, 8.5 × 11, real worker, fixed date)

| Book | Pages | Puzzles | Pages and saving | Total | Peak worker JS heap |
|---|---|---|---|---|---|
| 300 mixed (100 word search, 120 sudoku, 80 mazes) | 228 | 2.5 s | 2.5 s | 5.0 s | 81–137 MB |
| 500 sudoku, 25% each level, easiest first | 214 | 6.7 s | 1.9 s | 8.6 s | 82–137 MB |

Node: 2.8 + 3.4 s and 7.6 + 3.1 s. Both PDFs are byte-identical to Node's (SHA-256). The
heap was sampled every 50 ms over CDP (`Runtime.getHeapUsage`); the range is two runs, and
the peak depends on when V8 collects. `performance.measureUserAgentSpecificMemory` needs a
cross-origin isolated page, which the site isn't. The page's own heap stays under 6 MB.
CDP CPU throttling doesn't apply to workers, so no phone timing was measured. Cancelling
rejects in under 1 ms, mid-generation or mid-render, and the next export works on a fresh
worker.

## Replacing one puzzle (`replace.ts`, R11)

"New puzzle" in "Page by page" replaces one puzzle and its answer. It is stored on the
section, `replaced: [{ puzzle, of, takes }]`, absent until used, so the spec version is
still 1 and books without it are byte-identical. An older builder ignores the field.

- `puzzle`: the number in the section in generation order (the `p17` of its label), not the
  shown number, so an easiest-first section keeps it.
- `of`: `puzzleFingerprint`, a hash of the book seed and the job item (label and options),
  and nothing from other items: moving, rerolling, adding or removing another section never
  drops a replacement. It applies only while the book makes that same puzzle, so a removed
  section, a lower count, a reroll, a new seed or a changed setting never moves it to
  another one; it is kept, and applies again if the change is taken back (the panel says
  when a change puts replaced puzzles back). Saved files depend on this hash (pinned in a
  test): changing item options or theme word lists drops replacements, as it remakes the
  puzzles anyway.
- `takes`: the chosen seeds, oldest first. `planJobs` sets `take` to the last on the item.
  `runJob` makes a sudoku's original first, as always (repeat check, rating), then the
  replacement from `deriveSeed(seed, 'new-N')` outside that check. A 4 × 4 takes its
  solution from the far end of the section's deck (`deckPlace`: take 1 is place 287); once
  the section's count reaches that place the entry stops applying, so no two answers match.
  `bookOrder` sorts it by the original's rating (`replaces`), so nothing moves.
- `findTake` (on click, in a second puzzle worker) takes the first seed whose puzzle and
  answer differ from the one shown; a small sudoku must also differ from every original of
  its size and every replacement's takes, so no undo leaves two alike, and its answer is
  never one its section has, or (4 × 4) a grid any stored entry of the section holds,
  lapsed ones too. Another section's answer is used only when nothing else is left. A full
  4 × 4 section gets no replacement, and the panel says why. The preview orders the new puzzle by the
  rating of the one shown (the lone job's original may not have been remade as a repeat).
  Takes already had in this visit are passed over, so "Undo" then "New puzzle" gives a
  fresh one (after a reload it can deal the undone one again).
- "Undo" drops that puzzle's last take, and nothing else.

## Clue mode (R17)

A word search section with its own list may hold `clues`: "word: clue" lines (a tab also
separates), matched to words by grid form (`lib/clues.ts`, clue up to 150 characters). Present,
even empty, means on; theme sections are never in clue mode (a note says so). The clues are not
in the job items, so turning them on changes no puzzle. A word without a clue (`clue-missing`)
or a bad line (`clue-invalid`) stops the PDF, not the puzzle preview. `lib/pdf/clue-block.ts`
sets them in place of the word bank (puzzle: clue; answer and solution thumbnail: word and
clue); fit checks use the tallest entries of the whole list. Imports take a clue column
(`word,clue`; `theme,word,clue` with a heading row). Adding keeps every clue line already there;
replacing names the ones it removes. Over-long clue or message lines are kept as typed
(`SpecIssue.kept`): `parseSpec` loads them and the layout refuses the PDF.

## Shaped grids (R18)

A word search section may hold `shape` (`heart`, `circle`, `star`, `diamond`, `tree`, `cross`);
absent is the square, and the builder removes the field rather than writing "square". The shape
goes into each job item. A shaped grid has the square's cell size, so layouts, limits and
thumbnails are unchanged; only the frame follows the shape (`shapeFrame`). Issues:
`shape-too-small` (grid under `SHAPE_MIN_SIZE`), `word-too-long` against the longest line in the
level's directions; theme words longer than that line are left out of the pool; `messageRoom`
counts the shape's cells. Auto-fit never shrinks a grid below its shape's minimum. Whether the
words of a puzzle find room is only known when it is made:

- **Theme lists:** a shaped item carries `fallbackWordCounts` from `wordsPerPuzzle - 1` down to
  `SHAPE_MIN_THEME_WORDS` (5), so a puzzle takes one word fewer until they fit; if even 5 don't,
  `runJob` draws other words from a derived seed, and a puzzle that still can't is refused at Grid
  size. Squares and custom lists never get the field.
- **Checked ahead:** `shape-check.ts` in the builder makes the shaped items in the puzzle worker
  after each change (cached by `previewKeys`); `shapeIssues` (`lib/book/shape-fit.ts`) turns the
  results into `shape-words` (error at `wordsPerPuzzle`, naming the puzzles) or `shape-fewer`
  (note: how many theme puzzles take fewer). Export waits for the check.

## Importing words (`import.ts`, R10)

`planImport(spec, text, options)` describes what pasted or loaded text would add; it never
changes the spec and never throws. `applyImport` makes the change. Nothing is stored in
BookSpec beyond ordinary custom lists, so the spec version and output don't change.

- **Reading:** UTF-8 only (`decodeImport`), BOM removed, NFC; at most `IMPORT_LIMITS`
  (1 MB, 20,000 rows, 20,000 filled cells). CSV quoting; a quote that never closes stays
  text. In a word list a quoted field can't span lines; in a themed file it can, but a
  theme or word with a line break is skipped.
- **One list:** every cell of every row (comma, semicolon, tab) is a word; a lone first cell
  `word`/`words` is a heading. Add to or replace one section's list, or make a new section.
- **Themes:** a heading row naming a theme column (theme, title, category, section, topic)
  and `word`/`words` columns, with rows under it, selects this layout by itself; without
  one, the first column is the theme and every other cell a word. Each theme (matched
  ignoring case) is a new section copying the first word search section, within
  `BOOK_LIMITS.sections`.
- **Skipped, never altered:** each entry is listed with its row and reason (unplaceable or
  unprintable, too long for the target grid or `customWordLength`, blocklisted, repeated,
  over `customWords`, a refused theme name, a theme with fewer than 5 words or no room).
  The heading row is named in a note, blank rows by number. Two settings can change, both
  said before confirming: a list using themes becomes the seller's own, and a new section
  with a short theme takes fewer words per puzzle.
- **Undo** (`undoImport(current, before, applied)`) reverses only the keys the import (and
  its auto-fit) changed; auto-fit runs after it keep that record current (`refitImport`). It is withdrawn for good (`undoBlocked`) once an added section is
  edited or removed, or an imported list is edited, so later work is never discarded.

## Word scramble sections (R24)

`{ type: 'scramble', words, wordsPerPuzzle, hint: 'none' | 'letter' | 'clue', answerLines,
clues? }`; `specVersion` stays 1 (a new section type is additive; an older site refuses a
settings file or draft holding one). Words come as for word search (theme lists or the
seller’s own, `wordSourceProblems`’ sibling `scrambleProblems`); 3 to 30 words a puzzle; 1, 2
or 4 puzzles a page.

- Jobs: a theme list, or the seller’s list, is dealt as a deck (`scrambleDeckSeed`, by section
  id, variant and theme), so words repeat only once the list is used up; puzzle seeds are the
  usual section-id labels. `replaceTake` drops the deck, so a new puzzle draws its own words.
- Hints and clues are drawing only: they are not in the job, so changing them changes no puzzle.
- Sizes: `fitScramblePage` is measured over the whole list (`scramblePool`), so any draw from
  it fits and no puzzle needs generating to check. The instruction line prints only on
  one-a-page puzzles. Solutions are `fitScrambleThumbnail`: the words in order, 1 to 3 columns,
  16 pt or more in large print (compact too: they are word lists, not grids). With no answer
  lines, a book puzzle’s hint sits under its letters (`hintByLetters`; the maker doesn’t).
- `bookLimits` adds `maxWords`; `autoFit` lowers words per puzzle to it. Refusals name only
  changes checked against the fit (`scrambleFitIssue`). Note `words-repeat` when a list has
  fewer words than a section’s places.
- Not in the page count planner (`PlannerType`).

## Number fill-in sections (R26)

`{ type: 'fillin', size }`, `size` 9, 11, 13 (default), 15 or 17; `specVersion` stays 1 (an
older site refuses a settings file or draft holding one). 1, 2 or 4 puzzles a page.

- Jobs: `{ size }` per puzzle, seeded by the usual section-id labels. The engine proves one
  solution and `verifyFillin` runs in `runJob`. 500 puzzles of 17 × 17 take about 5 s in Node.
- Pages: `fitFillinPage` on the slot, from the grid size alone (`perPage: 1`, `compact` when the
  book page holds several, no full answer page). Solutions are `fitFillinThumbnail`: the label and
  the filled grid; digits 7 pt or more, 16 in large print, 12 with compact answers.
- `bookLimits` adds `fillinSizes`; `autoFit` lowers the size to the largest that fits. Refusals
  name only changes checked against the fit (`fillinFitIssue`, `fillinAnswerAdvice`).
- Not in the page count planner (`PlannerType`), and it takes no words, so no import.

## Shaped mazes (R19)

A maze section may hold `shape` (the six word search ids); absent is the rectangle, and the
builder removes the field. It goes into each job item. A shaped maze has the rectangle's cell
size, so layouts, fit checks, limits and thumbnails are unchanged. A size the shape can't take
(`mazeShapeProblem`) is a `maze-shape` error at the size field, in `layoutBook` and
`planJobs`, so nothing exports; auto-fit never shrinks a maze into such a size.

## Hexagon mazes (R20)

A maze section may hold `cellStyle: 'hex'`; absent is squares, and the builder removes the
field. It goes into each job item and fit check. A hexagon's opening (a side, its width over
√3) is at least the audience's smallest square, so fewer cells fit. Hexagons with a shape are a
`maze-cells` error at the cell field (layout and `planJobs`). A size or count the page can't
hold is a `puzzles-dont-fit` error at the size field that suggests only changes that work;
auto-fit never changes a hexagon section's size or puzzles per page.

## Circular mazes (R21)

`cellStyle: 'circle'` adds `rings` (4–100, filled from the level when absent; dropped for other
cells). `size` keeps the squares' size; fit checks and jobs take `{ cols: rings, rows: rings }`
(`sectionSize`). A ring's depth, the narrowest passage, is at least the audience's smallest
square. Refusals and auto-fit follow the hexagon rules (`cellRefusal`); where no single change
makes room, two or three are named together. No spec version change.

## Crossword sections (R31)

`{ type: 'crossword', entries: ["word, clue", …], wordsPerPuzzle: 3–30, leftOut?: [GRID FORMS] }`,
read with the maker's own parser and checks (`lib/book/crossword.ts`). Words are dealt by a deck
seeded `<seed>/<id>-v<variant>-deck`: every word once before any repeats. A page is laid out from
its finished grid, so `layoutBook` takes `crosswords(key)` (`crosswordKey`: label and a hash of the
seed and item, so clues and titles remake nothing). Without it a crossword isn't measured: the
builder makes them ahead (`crossword-check.ts`), and the export lays out and checks a second time
with its results. Unplaced words are an error until listed in `leftOut` (then a note); fewer than 3
placed words is an error. Each puzzle takes its own clue size (the largest that fits its slot).
Solution thumbnails carry letters and no numbers. Refusals name page settings checked on the real
grids; what to type instead is advice. Import from a file doesn't reach crossword sections.
