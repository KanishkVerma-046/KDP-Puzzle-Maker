# SEO map

Which page targets which search terms. Source: the keyword map (`docs/keyword-map.html`,
its `DATA` and `PAGES` arrays). T16b set this up; T17 and every page task after it follow it.

**One rule above the rest: each lead keyword belongs to exactly one page.** Two pages never
lead with the same term, so they never compete for it. A page may use another page's
secondary phrases in passing, but never in its title, H1 or an H2. When a new page wants a
term already listed here, move it in this file first.

## On-page rules

- **Title tag**: under about 60 characters in all (the layout adds " | " and the site name),
  lead keyword near the start.
- **Meta description**: about 140–155 characters (the test allows 120–160), plain and
  specific, with the lead keyword once.
- **H1**: contains the lead keyword in natural wording. One H1 per page.
- **First paragraph**: mentions the lead keyword naturally in its first sentence or two.
- **H2s and FAQ questions** use secondary keywords where they read naturally. No keyword
  stuffing, no lists of keywords, nothing written for crawlers rather than people.
- **Internal links** use descriptive anchor text ("KDP cover calculator", not "click here"),
  and every page links to at least 2–3 related pages.
- **Structured data** stays as built (WebApplication, Article, FAQPage, BreadcrumbList,
  WebSite, Organization) and matches the visible content.

The SEO check (`npm run check:seo`, after a build, in CI) tests the measurable parts on
every page in the sitemap: one H1, the title length, the description length, a canonical
URL, no shared titles or descriptions, and, for each **live** row below, the lead keyword in
the title and the H1 (case-insensitive). Rows whose page hasn't had its on-page pass yet are
listed in the script's `PENDING` set with the task that fixes them; the check fails when a
pending page already passes, so the list only shrinks.

## Pages

Status: **live** (built), **planned** (in the plan), **new** (added by the keyword map).
Slugs are ours; where the keyword map differs, the note says so.

| Page (our slug) | Lead keyword | Secondary keywords | Status | Task | Notes |
| --- | --- | --- | --- | --- | --- |
| `/` | create low content books for free | free KDP tools, low content book maker, printable puzzles | live | T16b | Map: the builder at `/`. Ours keeps the home page for the whole site and gives the builder its own page. The three secondaries are the owner's, not from `DATA`. |
| `/book-builder` | kdp puzzle book maker | amazon kdp puzzle book, kdp interiors, free puzzle book maker, KDP puzzle book generator, word search puzzle book, sudoku puzzle book | live | T16b | Map lists these under "home". "word search puzzle book" and "sudoku puzzle book" are mostly shoppers, so they are secondary phrases in one guide section, never a heading. |
| `/word-search-maker` | word search maker | word search maker free, free word search maker, word search puzzle maker, word search maker printable, word search maker with answer key, word search maker for kids, word search maker for teachers, custom word search maker | live | T17 | Head term is Hard: the long tail (answer key, kids, teachers) carries it first. |
| `/sudoku-generator` | free sudoku generator for commercial use | sudoku generator, sudoku generator printable, sudoku generator pdf, sudoku generator with answers | live | T17 | |
| `/maze-generator` | free maze generator for commercial use | maze generator, random maze generator, maze generator for kids, maze generator printable, maze generator free commercial use | live | T17 | |
| `/kdp-cover-calculator` | kdp cover calculator | amazon kdp cover calculator, kdp cover size calculator, kdp cover dimensions calculator, kdp cover template, kdp cover template generator, kdp book cover template, kdp paperback cover template | live | T17, T23 | The template terms become real when T23 adds the downloadable template to this page. "kdp calculator" moved to the hub (below). |
| `/kdp-spine-calculator` | kdp spine calculator | amazon kdp spine calculator, kdp cover calculator spine width | live | T17 | Map: spine width inside the cover calculator. Ours is a separate page; the cover calculator links to it. |
| `/kdp-calculators` | kdp calculator | kdp printing cost calculator (until the royalty calculator ships) | live | T17 | Not in the map. The hub owns "kdp calculator" (map: the cover calculator; owner confirmed 30 October 2026), so the cover calculator doesn't lead with it. |
| `/kdp-trim-sizes` | kdp book sizes | kdp trim sizes, kdp sizes, kdp print sizes, kdp template, kdp book template, kdp interior template, kdp templates free download | live | T17 | The template terms wait for the blank interior template (Later). |
| `/kdp-trim-sizes#margins` | kdp margins (section H2, not a page lead) | kdp margins for 6x9 book, kdp margins for 8.5 x 11, kdp margins and bleed, kdp margins calculator, kdp margins template | live | T17 | Map: "/kdp-trim-sizes#margins". A section of the trim sizes guide, with the margin calculator in it. |
| `/thanksgiving-word-search` | thanksgiving word search | thanksgiving word search printable, thanksgiving word search for kids, thanksgiving word search answers, thanksgiving word search pdf, thanksgiving word search hard, thanksgiving word search for adults | planned | T19 | Thanksgiving is 26 November 2026. |
| `/christmas-word-search` | christmas word search | christmas word search printable, free printable christmas word search, christmas word search free printable pdf, christmas word search for kids, christmas word search hard, christmas word search for adults, christmas word search answer key | planned | T19 | Over 10,000 searches a month. |
| `/printable-sudoku` | sudoku printable | sudoku puzzles printable, printable sudoku, free printable sudoku, sudoku printable pdf, printable sudoku puzzles 4 per page, sudoku printable with answers, printable sudoku for kids, sudoku printable sheets | planned | T20 | Subpages below take the level terms. |
| `/printable-sudoku/easy` | easy sudoku printable | — | planned | T20 | Slug proposed; T20 decides. |
| `/printable-sudoku/medium` | printable sudoku medium | — | planned | T20 | Slug proposed. |
| `/printable-sudoku/hard` | hard sudoku printable | — | planned | T20 | Slug proposed. |
| `/printable-sudoku/blank` | blank sudoku printable | — | planned | T20 | Slug proposed. Blank grids need no engine. |
| `/large-print-word-search` | large print word search printable | large print word search, large print word search printable pdf, large print word search puzzles, jumbo large print word search, word search for seniors, large print word search for seniors, easy word search for seniors, word search for seniors free printable | planned | T21 | |
| `/printable-mazes` | printable mazes for kids | printable mazes, free printable mazes, free printable mazes for kids, printable mazes pdf, printable mazes for adults, printable mazes hard | planned | T22 | Age pages below. |
| `/printable-mazes/5-year-olds` | printable mazes for 5 year olds | free printable mazes for kindergarten | planned | T22 | Slug proposed. |
| `/printable-mazes/7-year-olds` | printable mazes for 7 year olds | — | planned | T22 | Slug proposed. |
| `/kdp-royalty-calculator` | kdp royalty calculator | kdp pricing calculator, amazon kdp royalty calculator, kdp printing cost calculator | new | Later | Takes "kdp printing cost calculator" from the hub when it ships. |
| `/cryptogram-maker` | cryptogram | cryptogram maker, cryptogram generator, cryptogram solver, cryptogram puzzles, cryptogram puzzles printable, free cryptogram puzzles, how to solve a cryptogram | new | Later | Map: maker and solver on one page. |
| `/printable-word-search` | printable word search | free printable word search, printable word search puzzles, printable word search for kids, printable word search for adults, free printable word search puzzles for adults, printable word search hard | planned | Later | Hub linking every themed word search page. |
| `/guides/low-content-books` | low content books | amazon low content books, creating low content books, selling low content books on amazon, kdp low content books, best niches for amazon kdp low content books 2026 | planned | Later | The home page leads with the free-tool phrase; this guide with the informational one. |
| `/guides/how-to-make-a-puzzle-book` | how to make a puzzle book for kdp | — | planned | Later | Not in the keyword map; needs research before it is written. The builder's guide stays about using the tool and links here once it exists. |
| `/dot-to-dot-printables` | dot to dot printables | free dot to dot printables, extreme dot to dot printables, dot to dot printables for adults, dot to dot printables 1-100, free dot to dot printables 1-1000 pdf | planned | Later | |
| `/word-scramble-maker` | word scramble maker | free word scramble maker, word scramble maker free, spelling word scramble maker, word scramble maker with clues | planned | Later | |
| `/crossword-maker` | crossword maker | name crossword maker, free crossword maker, crossword maker free printable, crossword puzzle book | planned | Later | |

Pages with no lead keyword: `/guides` (an index, noindex below three guides), `/404`,
`/styleguide` (noindex), and the legal and About pages (T18).
