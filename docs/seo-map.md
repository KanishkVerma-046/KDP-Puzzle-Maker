# SEO map

Which page targets which search terms. Source: the keyword map (`private/keyword-map.html`,
its `DATA` and `PAGES` arrays). T16b set this up; T17 and every page task after it follow it.

**One rule above the rest: each lead keyword belongs to exactly one page.** Two pages never
lead with the same term, so they never compete for it. A page may use another page's
secondary phrases in passing, but never in its title, H1 or an H2. When a new page wants a
term already listed here, move it in this file first.

## On-page rules

- **Title tag**: at most 59 characters in all, lead keyword near the start. The layout adds
  " | " and the site name when they fit, and leaves them off when they don't (`pageTitle`,
  `src/layouts/page-title.ts`): the lead keyword matters more than the brand.
- **Meta description**: about 140–155 characters (the test allows 120–160), plain and
  specific, with the lead keyword once.
- **H1**: contains the lead keyword in natural wording. One H1 per page.
- **First paragraph**: mentions the lead keyword naturally in its first sentence or two.
- **H2s and FAQ questions** use secondary keywords where they read naturally. No keyword
  stuffing, no lists of keywords, nothing written for crawlers rather than people.
- **Internal links** use descriptive anchor text, the target's lead keyword where it reads
  naturally ("KDP cover calculator", not "click here"), and every page's copy links to 2–4
  related pages. Each maker guide links to the book builder ("KDP puzzle book maker") and the
  trim sizes guide ("KDP book sizes"); each calculator links to the other calculators and the
  builder.
- **Structured data** stays as built (WebApplication, Article, FAQPage, BreadcrumbList,
  WebSite, Organization) and matches the visible content.

The SEO check (`npm run check:seo`, after a build, in CI) tests the measurable parts on
every page in the sitemap, and any problem fails it: one H1, the title length, the
description length, a canonical URL, no shared titles or descriptions, and links to at least
two other pages in the sitemap from the main content (breadcrumbs, contents and the
related-tool cards don't count). For each **live** row below: the lead keyword in the title
and the H1 (case-insensitive), no other live row with the same lead, and no title or H1
holding another row's lead keyword, unless it sits inside the page's own lead (the home
page's "create low content books for free" holds "low content books"). It prints which page
owns which lead keyword. A new page passes it from its first build: there is no pending list.

## Pages

Status: **live** (built), **planned** (in the plan), **new** (added by the keyword map),
**exempt** (built, in the sitemap, no lead keyword: About and the legal pages; the check
still gives them one H1, unique titles and descriptions, two links, and no other page's lead,
and they carry no breadcrumbs or BreadcrumbList, which every other page but home has).
Slugs are ours; where the keyword map differs, the note says so.

| Page (our slug) | Lead keyword | Secondary keywords | Status | Task | Notes |
| --- | --- | --- | --- | --- | --- |
| `/` | create low content books for free | free KDP tools, low content book maker, printable puzzles | live | T16b | Map: the builder at `/`. Ours keeps the home page for the whole site and gives the builder its own page. The three secondaries are the owner's, not from `DATA`. |
| `/book-builder` | kdp puzzle book maker | amazon kdp puzzle book, kdp interiors, free puzzle book maker, KDP puzzle book generator, word search puzzle book, sudoku puzzle book | live | T16b | Map lists these under "home". "word search puzzle book" and "sudoku puzzle book" are mostly shoppers, so they are secondary phrases in one guide section, never a heading. |
| `/word-search-maker` | word search maker | free word search maker, word search maker free, word search maker with answer key, word search maker for kids, word search maker for teachers, word search maker printable, open source word search maker, word search puzzle maker, custom word search maker | live | T17 | Head term is Hard: the long tail carries it first (title "with Answer Key", H2 "for teachers and kids", FAQs on free, answer key, kids, open source). Not claimed until built: "with clues", "with hidden message" (`docs/backlog.md`). "printable word search" stays out of headings (planned hub). |
| `/sudoku-generator` | free sudoku generator for commercial use | sudoku generator, sudoku generator printable, sudoku generator pdf, sudoku generator with answers | live | T17 | The plan's pitch. The title is the lead alone (60 characters with the site name). FAQs: selling books, answers, PDF. No heading uses "printable sudoku" terms (T20's page). |
| `/maze-generator` | free maze generator for commercial use | maze generator, random maze generator, maze generator for kids, maze generator printable, maze generator free commercial use | live | T17 | H2s "for kids and adults", "random maze"; FAQs: selling mazes, random. "printable mazes for kids" stays out of its headings; the guide's uses section links the hub with that anchor (T22). |
| `/kdp-cover-calculator` | kdp cover calculator | amazon kdp cover calculator, kdp cover size calculator, kdp cover dimensions calculator, kdp cover calculator spine width, kdp cover template, kdp cover template generator, kdp book cover template, kdp paperback cover template | live | T17, T23 | T23 added our template generator. Title “KDP Cover Calculator and Cover Template Generator”, H1 “KDP cover calculator and template generator”; H2s “The KDP cover template generator”, “Using the KDP book cover template in Canva”, “A KDP paperback cover template in other apps”; FAQs “Where do I get a KDP book cover template?”, the paperback template and hardcovers, uploading the template. "kdp calculator" belongs to the hub (below). |
| `/kdp-spine-calculator` | kdp spine calculator | amazon kdp spine calculator, book spine calculator, KDP spine width | live | T17 | Map: spine width inside the cover calculator. Ours is a separate page; the cover calculator links to it. |
| `/kdp-calculators` | kdp calculator | — | live | T17 | Not in the map. The hub owns "kdp calculator" (map: the cover calculator; owner confirmed 30 October 2026), so the cover calculator doesn't lead with it. "kdp pricing calculator", "kdp royalty calculator" and "kdp printing cost calculator" wait for the royalty calculator. |
| `/kdp-trim-sizes` | kdp book sizes | kdp trim sizes, kdp sizes, kdp print sizes, kdp template, kdp book template, kdp interior template, kdp templates free download | live | T17 | H1 "KDP book sizes and trim sizes". The template terms wait for the blank interior template (Later). |
| `/kdp-trim-sizes#margins` | kdp margins (section H2, not a page lead) | kdp margins for 6x9 book, kdp margins for 8.5 x 11, kdp margins and bleed, kdp margins calculator, kdp gutter size, kdp margins template | live | T17 | Map: "/kdp-trim-sizes#margins". A section of the trim sizes guide, with the margin calculator in it (H3 "KDP margins calculator"; FAQs for 6x9 and 8.5 x 11). |
| `/valentines-word-search` | valentine word search | valentine word search printable, valentines day word search, valentine word search for kids, valentine word search for adults, valentine word search hard, valentine word search answers, valentine word search pdf | live | R01 | H1 “Valentine word search printables”; H2s “Printable Valentine word search PDFs”, “Choosing a Valentine word search for kids or adults”, “Valentine word search answers”; FAQs: names in the grid, large print, ink, class sets. Sets: kids, adults, hard, large print, a pack of 10. Seller block to `/book-builder?preset=valentines`. “large print word search” stays T21’s: never in a heading. |
| `/st-patricks-word-search` | st. patrick’s day word search | st patricks day word search, st patricks word search printable, st patricks day word search for kids, st patricks day word search for adults, st patricks word search hard, st patricks word search answers, st patricks day word search pdf | live | R02 | Lead as written in the copy (curly apostrophe; the check matches literally). H1 “St. Patrick’s Day word search printables”; H2s “St. Patrick’s Day word search PDFs to download”, “Matching the puzzle to the solver”, “St. Patrick’s Day word search answers”; FAQs: date, ink, class use, printing without answers, free. Sets: kids, adults, hard, large print, a pack of 10. Seller block to `/book-builder?preset=st-patricks`. “large print word search” stays T21’s: never in a heading. |
| `/thanksgiving-word-search` | thanksgiving word search | thanksgiving word search printable, thanksgiving word search for kids, thanksgiving word search answers, thanksgiving word search pdf, thanksgiving word search hard, thanksgiving word search for adults | live | T19 | Thanksgiving is 26 November 2026. H1 “Thanksgiving word search printables”; H2s “Printable Thanksgiving word search PDFs” and “Thanksgiving word search answers”; FAQs: printable, answers, hard. Printable sets: kids, adults, hard, a pack of 6. |
| `/christmas-word-search` | christmas word search | christmas word search printable, free printable christmas word search, christmas word search free printable pdf, christmas word search for kids, christmas word search hard, christmas word search for adults, christmas word search answer key | live | T19 | Over 10,000 searches a month. No year in the title or H1 (evergreen). H1 “Free printable Christmas word searches”; H2s “Christmas word search printable PDFs”, “A Christmas word search for kids, adults and experts”; FAQs: answer key, hard for adults. Sets: kids, adults, hard, large print, a pack of 10. “large print word search” stays T21’s: the card says “Large print Christmas word search”, never in a heading. |
| `/printable-sudoku` | sudoku printable | sudoku puzzles printable, printable sudoku, free printable sudoku, sudoku printable pdf, printable sudoku puzzles 4 per page, sudoku printable with answers, sudoku printable sheets | live | T20 | H1 “Free sudoku printables with answers”; H2 “Printable sudoku sheets to start with” (sets: a three-level sampler, 24 puzzles 4 per page, large print); FAQs: free, with answers, 4 per page. Links every subpage, “free sudoku generator for commercial use” and the builder; seller block to `/book-builder?preset=sudoku`. The generator guide links here as “printable sudoku”. “printable sudoku for kids” moved to T20b’s row. |
| `/printable-sudoku/easy` | easy sudoku printable | — | live | T20 | H1 “Easy sudoku printables for beginners”. Links the hub and medium. |
| `/printable-sudoku/medium` | medium printable sudoku | — | live | T20 | Map: “printable sudoku medium”; the lead is its natural word order (owner’s wording, T20), so the title and H1 say “Medium printable sudoku”. Links the hub, easy and hard. |
| `/printable-sudoku/hard` | hard sudoku printable | — | live | T20 | Expert sets live here (“Hard and expert”), not on a thin page of their own. H1 “Hard sudoku printables, expert puzzles included”. Links the hub and medium. |
| `/printable-sudoku/blank` | blank sudoku printable | — | live | T20 | Blank grids need no engine (no answers). Links the hub and easy. |
| `/printable-sudoku/kids` | printable sudoku for kids | 4x4 sudoku printable, 6x6 sudoku printable, sudoku for kids | live | T20b | H1 “Printable sudoku for kids, 4 × 4 and 6 × 6”; H2s “4x4 and 6x6 sudoku sheets, and a pack that grows” (the sets), “How 4x4 and 6x6 sudoku work”; FAQs: age (no right age, every child different), how to play 4x4, 6x6 vs 4x4, no guessing, class copies. Sets: 4 × 4 easy and medium (6 a page), 6 × 6 easy and medium (4 a page), a pack of 24 (4 × 4 then 6 × 6). “Sudoku printable” stays out of the title and H1 (the hub’s lead). Links the hub and easy; the hub’s level list and the easy page’s kids FAQ link here. “Get new puzzles” opens the maker on 4 × 4 easy; seller block to `/book-builder?preset=kids-sudoku`. No learning or developmental claims. |
| `/large-print-word-search` | large print word search printable | large print word search, large print word search printable pdf, large print word search puzzles, jumbo large print word search, word search for seniors, large print word search for seniors, easy word search for seniors, word search for seniors free printable, large print word search books | live | T21 | H1 “Large print word search printables for seniors”; H2s “Large print word search puzzles to print” (the sets), “Easy word search for seniors: choosing a level”, “Large print word search for seniors, at home and in groups”; H3 “About the jumbo large print word search”; FAQs: letter size, printing at actual size, answer key, copies for a group, the 12-puzzle “large print word search printable PDF”, making your own. Sets: easy, medium, jumbo (8 × 8, letters 36–40 pt), nostalgia, birds, garden, travel, music, a pack of 12. Seller block “Make a large print word search book for KDP” (“large print word search books”) to `/book-builder?preset=large-print-word-search`. Linked from the maker guide’s large print section, the Christmas copy and its large print card, and the sudoku hub. No “with dementia” anywhere (owner’s rule, T21). |
| `/printable-mazes` | printable mazes for kids | printable mazes, free printable mazes, free printable mazes for kids, printable mazes pdf | live | T22 | H1 “Free printable mazes for kids, with answers”; H2s “A free printable maze sampler to start with” (the one set: one maze per age group), “Printable mazes by age, or by ability”, “Printing the maze PDFs”, “Free printable mazes for any use”, “Every printable maze on this site” (links each subpage’s sets); FAQs: free, answers, where to start, PDF for A4, copies, more mazes. Links each subpage with its lead, “free maze generator for commercial use” and the builder; seller block “Make a kids’ maze book for KDP” to `/book-builder?preset=kids-mazes`. The maze generator guide links here as “printable mazes for kids”. “printable mazes for adults” and “printable mazes hard” moved to the adults row. |
| `/printable-mazes/5-year-olds` | printable mazes for 5 year olds | free printable mazes for kindergarten | live | T22 | H1 = the lead; H2 “Free printable mazes for kindergarten”. Sets: one big maze, two to a page, a pack of 10. Links the hub and 7 year olds. |
| `/printable-mazes/7-year-olds` | printable mazes for 7 year olds | — | live | T22 | H1 = the lead. Sets: one maze, two smaller ones (8 × 15) to a page, a pack of 10 (backtracker then Wilson). Links the hub, 5 year olds and adults. |
| `/printable-mazes/adults` | printable mazes for adults | printable mazes hard, hard printable mazes | live | T22 | H1 “Printable mazes for adults, quick to hard”; H2 “How hard are these printable mazes?”; FAQ “Are these printable mazes hard enough for adults?”. Sets: hard one per page, 4 medium per page, 6 quick per page (labelled “Quick”), a hard pack of 12. Links the hub and 7 year olds. |
| `/kdp-royalty-calculator` | kdp royalty calculator | kdp pricing calculator, amazon kdp royalty calculator, kdp printing cost calculator | new | Later | Takes "kdp printing cost calculator" from the hub when it ships. |
| `/cryptogram-maker` | cryptogram | cryptogram maker, cryptogram generator, cryptogram solver, cryptogram puzzles, cryptogram puzzles printable, free cryptogram puzzles, how to solve a cryptogram | new | Later | Map: maker and solver on one page. |
| `/printable-word-search` | printable word search | free printable word search, printable word search puzzles, printable word search for kids, printable word search for adults, free printable word search puzzles for adults, printable word search hard | planned | Later | Hub linking every themed word search page. |
| `/guides/low-content-books` | low content books | amazon low content books, creating low content books, selling low content books on amazon, kdp low content books, best niches for amazon kdp low content books 2026 | planned | Later | The home page leads with the free-tool phrase; this guide with the informational one. |
| `/guides/how-to-make-a-puzzle-book` | how to make a puzzle book for kdp | — | planned | Later | Not in the keyword map; needs research before it is written. The builder's guide stays about using the tool and links here once it exists. |
| `/dot-to-dot-printables` | dot to dot printables | free dot to dot printables, extreme dot to dot printables, dot to dot printables for adults, dot to dot printables 1-100, free dot to dot printables 1-1000 pdf | planned | Later | |
| `/word-scramble-maker` | word scramble maker | free word scramble maker, word scramble maker free, spelling word scramble maker, word scramble maker with clues | planned | Later | |
| `/crossword-maker` | crossword maker | name crossword maker, free crossword maker, crossword maker free printable, crossword puzzle book | planned | Later | |
| `/about` | — | — | exempt | T18 | Who built the site and why, what it gives you (cards), not affiliated with Amazon. H1 a tagline with no lead keyword. Exempt: no lead keyword. |
| `/contact` | — | — | exempt | T18 | Feedback form (once `feedbackFormUrl` is set), email, GitHub issues. Exempt. |
| `/privacy` | — | — | exempt | T18 | Privacy policy, cookies included (`#cookies`; `/cookies` 301s there). Exempt. |
| `/terms` | — | — | exempt | T18 | Terms of service, including the terms for generated puzzles. Exempt. |
| `/disclaimer` | — | — | exempt | Legal pages | Not affiliated with Amazon, KDP rules change, your book your responsibility. Exempt. |

Pages with no lead keyword: `/guides` (an index, noindex below three guides), `/404`,
`/styleguide` (noindex), and the exempt rows above (About, Contact and the legal pages).
`/cookies` is gone: merged into `/privacy#cookies`, with a 301 in `public/_redirects`.
