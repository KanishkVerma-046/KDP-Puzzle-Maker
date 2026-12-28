# Launch checklist

Everything left before and right after launch. Written 30 October 2026 (T18); tick items
off here as they are done. "Claude Code" tasks are code changes in this repo; "Owner"
tasks need your accounts, money, judgement or a real device.

The legal pages (`/privacy`, `/terms`, `/disclaimer`), `/about` and `/contact` are drafts in
the house style of the owner's other site (Stockade) that describe what the site does today.
They say nothing on the page about being drafts: have them reviewed (ideally by someone
qualified) before launch, and again before ads go live. `/cookies` was merged into
`/privacy#cookies` (a 301 in `public/_redirects`).

## Before launch

### Owner

- [x] Buy the domain (`kdppuzzlemaker.com`, 24 November 2026; on the Pages project, `domain` set
      in `site.ts`). Brand name: KDP Puzzle Maker (`site.name`, 24 November 2026).
      The steps, for reference: add it to the Cloudflare Pages project
      `kdp-puzzle-maker` as a custom domain (Workers & Pages, the project, Custom domains,
      Set up a custom domain), as the bare domain (`example.com`, not `www.`). Then set
      `domain` in `src/config/site.ts` to it (no `https://`, no `www.`):
      canonical URLs, the sitemap, robots.txt, Open Graph tags and images, structured data
      and security.txt all follow it on the next build.
- [ ] Redirect the pages.dev address to the domain, so only one host is ever indexed:
      Cloudflare dashboard, Bulk Redirects (account level: pages.dev isn't your zone, so
      zone Redirect Rules can't match it). New list with one entry: source
      `kdp-puzzle-maker.pages.dev`, target `https://<domain>`, 301, with "Preserve query
      string", "Subpath matching" and "Preserve path suffix" on; then a Bulk Redirect rule
      that uses the list. Leave "Include subdomains" off, so preview deployments
      (`<hash>.kdp-puzzle-maker.pages.dev`) stay reachable; every pages.dev host answers
      `X-Robots-Tag: noindex` (`_headers`), so they're never indexed. This can't live in
      `_redirects`: Pages redirects can't match on the host name.
- [ ] `www.<domain>` redirects to the bare domain (on 24 November 2026 `www` still served the site
      with a 200: remove it from the Pages custom domains first), the site's one address (decided
      24 November 2026). In the domain's Cloudflare zone:
      1. DNS, Records, Add record: type `A`, name `www`, IPv4 address `192.0.2.1` (a
         placeholder: Cloudflare answers before any origin), Proxy status **Proxied**. It
         must be proxied, or the redirect rule never sees the request. Don't add `www` as a
         custom domain on the Pages project.
      2. Rules, Redirect Rules, Create rule (or the "Redirect from WWW to root" template):
         when Hostname equals `www.<domain>`, then Dynamic redirect to the expression
         `concat("https://<domain>", http.request.uri.path)`, status 301, with "Preserve
         query string" on. The path is kept: `www.<domain>/sudoku-generator?level=hard`
         lands on `https://<domain>/sudoku-generator?level=hard`.
      3. Check: `curl -sI https://www.<domain>/sudoku-generator` answers 301 with that
         `location`. Search Console needs only the bare domain's property.
- [ ] HSTS for the domain: SSL/TLS, Edge Certificates, HTTP Strict Transport Security.
      Start with max-age 6 months without "include subdomains" or "preload"; both are hard
      to undo. (pages.dev is already HSTS-preloaded, as is every `.dev` domain.) Also turn
      on "Always Use HTTPS" there.
- [ ] Fill in the placeholders in `src/config/site.ts` (`domain` and `owner.email` set on
      24 November 2026; `owner.name` left for now): `owner.name`, your GitHub name (the
      copyright line in `src/lib/puzzles/LICENSE`, which you change with it; a test keeps them
      equal; no page shows it), `owner.email` (`hello@<domain>`, below; shown on the Contact and
      legal pages and the `security.txt` contact), `domain`. A test fails if the site is
      indexable while any is still in [square brackets].
- [ ] Set up Cloudflare Email Routing for `hello@<domain>`: the domain's zone, Email, Email
      Routing, Get started (it adds the MX and SPF records), then a custom address `hello`
      forwarding to your own inbox (verify the destination address from the email Cloudflare
      sends). Send a test message to it before setting `owner.email`. `owner.email` is
      already set (24 November 2026), but the domain had no MX records yet: until routing is
      on, mail to it bounces. Deploy once a test message arrives.
- [ ] Turn off Cloudflare Email Obfuscation (Scrape Shield) for this domain: the zone,
      Security (or Scrape Shield), Settings, Email Address Obfuscation, Off. It rewrites email
      addresses in the HTML and injects a script our CSP blocks; the site already writes the
      address as character references itself (`src/components/obfuscate-email.ts`).
- [ ] Check Cloudflare's AI crawler and managed robots.txt settings for the domain: keep them
      off, or make sure they match our robots.txt (`src/config/indexing.ts`).
- [x] Create the feedback Google Form (24 November 2026, `feedbackFormUrl` set; check its
      questions and "Do not collect" against the list below) (ratings, bugs and ideas): a rating question (Linear
      scale, 1–5), "What happened, or what would you like?" (Paragraph), and an optional
      "Email, if you’d like a reply" (Short answer). In Settings, Responses, leave "Collect
      email addresses" on "Do not collect" (the privacy policy says the form asks for no
      personal details). Then Send, the `<>` (embed) tab, and copy the iframe's `src` (it
      ends `viewform?embedded=true`) into `feedbackFormUrl` in `src/config/site.ts`. The next
      build embeds it on /contact, lets the CSP frame `https://docs.google.com`, and adds the
      Google Forms paragraph to /privacy; change `updated` in `src/content/info/privacy.mdx`
      to that day.
- [ ] Legal review notes for whoever reviews the pages: the Terms' governing law uses
      general "applicable laws" wording; optionally name a jurisdiction after legal review.
      Have the children's-privacy wording (`/privacy#children`) reviewed, and check AdSense's
      settings for child-directed content before enabling ads.
- [x] Decide on the public-repo audit (T18 report): history rewritten and pushed to a new
      repository (30 October 2026; `docs/decisions.md`).
- [x] Make the repo public: GitHub, `KanishkVerma-046/KDP-Puzzle-Maker`, Settings, Danger
      Zone, Change visibility. The Contact page's "open an issue" links and the footer's
      licence links only work once it is. Leave `KDP-Puzzle-Maker-archive` private (it still
      holds the old history with the private files); delete it once you no longer need it.
- [ ] Edit everything marked `reviewed: false`, then set it to `true`:
  - Tool guides and FAQs: `src/content/tool-guides/` `word-search-maker.mdx`,
    `sudoku-generator.mdx`, `maze-generator.mdx`, `kdp-spine-calculator.mdx`,
    `kdp-cover-calculator.mdx`, `book-builder.mdx`
  - Royalty calculator (R04): `src/content/tool-guides/kdp-royalty-calculator.mdx` (guide, FAQ);
    the sentence added to `hubs/kdp-calculators.mdx`; the nav description in `src/config/nav.ts`
  - Guide and hub: `src/content/guides/kdp-trim-sizes.mdx`, `src/content/hubs/kdp-calculators.mdx`
  - Three guides (R05): `src/content/guides/guides/` `how-to-make-a-puzzle-book.mdx`,
    `low-content-books.mdx` and `how-to-make-a-word-search-book.mdx` (guide, FAQ); the guide
    links added to `tool-guides/` `book-builder.mdx`, `word-search-maker.mdx` and
    `kdp-royalty-calculator.mdx`; the captions of `components/guides/WordSearch*.astro`; the
    nav descriptions in `src/config/nav.ts`; the H1 of `src/pages/guides.astro`. Re-read the KDP
    help pages the guides cite before relying on their dates
  - Three more guides (R09): `src/content/guides/guides/` `kdp-royalties-for-puzzle-books.mdx`,
    `how-to-make-a-sudoku-book.mdx` and `large-print-puzzle-books.mdx` (guide, FAQ); the captions
    of `components/guides/` `PrintingByPagesTable`, `PriceForRoyaltyTable`, `SudokuBookTable`,
    `LargePrint*.astro`; their nav descriptions. Re-read the KDP help pages they cite, and the
    large print search, before relying on December 26, 2026
  - Word list import (R10): the “Importing your own words” section of
    `tool-guides/book-builder.mdx`; the panel's labels, notes, skip reasons and file errors in
    `components/tools/builder/ImportPanel.tsx` and `lib/book/import.ts`
  - Replacing one puzzle (R11): the “Changing one puzzle” section of
    `tool-guides/book-builder.mdx`; the heading, hint, button labels and status messages in
    `components/tools/builder/ReplacePanel.tsx`; the settings-file message in `lib/book/spec.ts`
  - Three more guides (R15): `src/content/guides/guides/` `puzzle-book-covers.mdx`,
    `puzzle-book-page-count.mdx` and `how-to-make-a-maze-book-for-kids.mdx` (guide, FAQ); the
    captions of `components/guides/` `SpineRoomTable`, `PageChoicesTable` and `KidsMazeTable`;
    their nav descriptions. Re-read the KDP help pages the guides cite
  - Section title pages (R12): the paragraph on them in `tool-guides/book-builder.mdx` (under
    “Mixing puzzle types in one book”); the switch and field labels and hints in
    `components/tools/builder/` `BookBuilder.tsx` and `SectionCard.tsx`; the two messages in
    `lib/book/front-matter.ts` (`layoutDividerPage`) and `layout.ts` (`blameDividers`, and the
    “even the smallest grid” message)
  - Page borders (R13): the “Page borders” section of `tool-guides/book-builder.mdx`; the
    “Page style” control’s labels and hints in `components/tools/builder/BookBuilder.tsx`;
    the two messages in `lib/book/layout.ts` (minimum margins) and `spec.ts` (unknown style)
  - Your own font (R14): the “Your own font for titles” section of `tool-guides/book-builder.mdx`;
    the control’s label, hint, button labels and “Choose your font again” callout (`TitleFont` in
    `components/tools/builder/BookBuilder.tsx`, and the large print hint); the refusal messages in
    `lib/pdf/read-font.ts`; the `font-missing` and `font-not-used` messages in `lib/book/layout.ts`;
    the status messages in `components/tools/builder/state.ts`. Have the licence reminder checked
    with the legal pages; `privacy.mdx` could say a chosen font file is never uploaded
  - Hidden messages (R16): the “Add a hidden message” section of
    `tool-guides/word-search-maker.mdx` and “Hidden messages in word searches” of
    `tool-guides/book-builder.mdx`; the field labels and hints in `WordSearchSettings.tsx` and
    `SectionCard.tsx`; the puzzle page line and answer label in `lib/pdf/message-block.ts`; the
    messages in `lib/tools/wordsearch.ts`, `lib/puzzles/wordsearch/message.ts` and
    `generate.ts`, and `lib/book/layout.ts` (`message-*`, `withMessageAdvice`)
  - Clue mode (R17): “Give clues instead of words” in `tool-guides/word-search-maker.mdx` and
    “Clues instead of word lists” in `tool-guides/book-builder.mdx`; the switch, field, hints and
    notes in `WordSearchSettings.tsx`, `SectionCard.tsx` and `ImportPanel.tsx`; the messages in
    `lib/clues.ts`, `lib/tools/wordsearch.ts` (`cluesProblem`), `lib/pdf/wordsearch.ts`,
    `lib/book/layout.ts` (`clue*`) and `lib/book/import.ts` (with the notes on replaced and removed
    clue lines); the clue paragraphs in
    `content/book/how-to-play.json`
  - Shaped grids (R18): “Make a shaped word search” in `tool-guides/word-search-maker.mdx` and
    “Shaped word searches” in `tool-guides/book-builder.mdx`; the “Grid shape” field, its shape
    names and hints in `WordSearchSettings.tsx` and `SectionCard.tsx`; the messages in
    `lib/tools/wordsearch.ts` (`shapeProblem`, `checkWordList`, `describeEngineError`),
    `lib/puzzles/wordsearch/generate.ts` and `lib/book/layout.ts` (`shape-too-small`,
    `word-too-long`), the `shape-words` and `shape-fewer` messages in `lib/book/shape-fit.ts`,
    the Words per puzzle hint in `SectionCard.tsx`, “Checking the shapes…” in `BookBuilder.tsx`
    and `ReviewPart.tsx`, and the “couldn’t be made” line in `ReplacePanel.tsx`
  - Shaped mazes (R19): “Make a shaped maze” in `tool-guides/maze-generator.mdx` and “Shaped
    mazes” in `tool-guides/book-builder.mdx`; the “Maze shape” field and its hints in
    `MazeSettings.tsx` and `SectionCard.tsx`; `shapeSizeProblem`, `shapeError` and the shape
    words in `mazeFacts`/`mazeSummary` (`lib/tools/maze.ts`), and the “Change the section’s
    maze size or shape” line in `ReplacePanel.tsx`
  - Hexagon mazes (R20): “Make a hexagon maze” in `tool-guides/maze-generator.mdx` and “Hexagon
    mazes” in `tool-guides/book-builder.mdx`; the “Cell shape” field (maker and book) and its
    hints (`cellStyleHint`), `hexRefusal`, `HEX_SHAPE_REFUSAL` and the hexagon words
    (`lib/tools/maze.ts`); the hexagon fit message in `lib/pdf/maze.ts`
  - Circular mazes (R21): “Make a circular maze” in `tool-guides/maze-generator.mdx` and
    “Circular mazes” in `tool-guides/book-builder.mdx`; the “Circular (rings)” choice, “Rings”
    slider, “Top and bottom” and their hints, `cellRefusal` (also now names two changes
    together for hexagons) and `cellShapeRefusal` (`lib/tools/maze.ts`); the circular fit
    message in `lib/pdf/maze.ts`; the builder's rings hint (`SectionCard.tsx`)
  - Word scramble maker (R23): all of `tool-guides/word-scramble-maker.mdx`; the form labels
    and hints in `components/tools/scramble/ScrambleSettings.tsx` and `ScramblePreview.tsx`; the
    refusals and notes in `lib/tools/scramble.ts` and `lib/puzzles/scramble/generate.ts`; the
    page instruction and “Starts with” hint in `lib/pdf/scramble.ts`; its description in
    `config/nav.ts`
  - Number fill-in maker (R25): all of `tool-guides/number-fill-in-maker.mdx`; the labels and
    hints in `components/tools/fillin/`; the refusals and size names in `lib/tools/fillin.ts`;
    the page instruction in `lib/pdf/fillin.ts`; its description in `config/nav.ts`; the maker
    card in `pages/index.astro`; two sentences in `info/about.mdx`.
  - Number fill-in book sections (R26): “Number fill-in sections” in
    `tool-guides/book-builder.mdx`; the builder sentence in `tool-guides/number-fill-in-maker.mdx`;
    the `fillin` page in `content/book/how-to-play.json`; the grid size field in
    `components/tools/builder/SectionCard.tsx`; messages in `lib/book/layout.ts`; “number
    fill-in” added to the descriptions or intros of `tool-guides/book-builder.mdx` (also its FAQ
    and step 2), `pages/home.mdx`, `info/about.mdx`, `pages/index.astro`,
    `guides/how-to-make-a-puzzle-book.mdx` and `guides/low-content-books.mdx`
  - Nonogram maker (R27): all of `tool-guides/nonogram-maker.mdx`; the picture names in
    `lib/puzzles/nonogram/pictures.ts` (look at every picture too); the labels and hints in
    `components/tools/nonogram/`; the refusals in `lib/tools/nonogram.ts`; the instruction line
    in `lib/pdf/nonogram.ts`; its description in `config/nav.ts`; the maker card in
    `pages/index.astro`; two sentences in `info/about.mdx`; its row in `docs/seo-map.md`. Owner:
    decide the licence of the picture set (with the engine, or CC BY 4.0 like the word lists).
  - Crossword maker (R30): all of `tool-guides/crossword-maker.mdx`; the sample title, words and
    clues in `lib/tools/crossword-sample.ts`; the labels, hints and notices in
    `components/tools/crossword/`; the refusals and notes in `lib/tools/crossword.ts`; its
    description in `config/nav.ts`; the maker card in `pages/index.astro`; three sentences in
    `info/about.mdx`.
  - Word scramble book sections (R24): “Word scramble sections” and the import line in
    `tool-guides/book-builder.mdx`; the builder sentence in `tool-guides/word-scramble-maker.mdx`,
    `guides/how-to-make-a-puzzle-book.mdx` and `pages/index.astro`; the `scramble` page in
    `content/book/how-to-play.json`; labels and hints in `components/tools/builder/SectionCard.tsx`
    and `ImportPanel.tsx`; messages in `lib/book/layout.ts`, `lib/book/sections.ts`,
    `lib/book/import.ts`, `lib/tools/builder.ts` and `lib/pdf/scramble.ts`; “word scramble” added
    to the descriptions or intros of `tool-guides/book-builder.mdx` (also its FAQ, step 2 and the
    themes import line), `pages/home.mdx`, `info/about.mdx` and `guides/low-content-books.mdx`
  - Home page: `src/content/pages/home.mdx` (and the section copy in `src/pages/index.astro`)
  - Book front matter: `src/content/book/how-to-play.json`
  - About, Contact and the legal pages (Stockade house style, 24 November 2026):
    `src/content/info/` `about.mdx` (rewrite in your own words, including the
    "What the site gives you" cards), `contact.mdx`, `privacy.mdx` (cookies included),
    `terms.mdx` and `disclaimer.mdx` (have the last three reviewed); the label above each H1
    (`label` in the frontmatter)
  - Printable pages (T19): `src/content/printable-pages/` `christmas-word-search.mdx`,
    `thanksgiving-word-search.mdx` (guide, FAQ, card copy), and the set titles and
    descriptions in `src/content/printables/*.json`
  - Valentine’s word search page (R01): `src/content/printable-pages/valentines-word-search.mdx`
    (guide, FAQ, card copy, the seller block), the 5 `valentines-word-search-*` sets' titles,
    descriptions and audiences in `src/content/printables/`; the `valentines` book preset's
    title and subtitle (`src/lib/book/presets.ts`); the Valentine link added to
    `tool-guides/word-search-maker.mdx` (seasonal section)
  - St. Patrick’s Day word search page (R02):
    `src/content/printable-pages/st-patricks-word-search.mdx` (guide, FAQ, card copy, the
    seller block), the 5 `st-patricks-word-search-*` sets' titles, descriptions and audiences
    in `src/content/printables/`; the `st-patricks` book preset's title and subtitle
    (`src/lib/book/presets.ts`); the St. Patrick’s link added to
    `tool-guides/word-search-maker.mdx` (seasonal section)
  - Easter word search page (R03):
    `src/content/printable-pages/easter-word-search.mdx` (guide, FAQ, card copy, the seller
    block), the 5 `easter-word-search-*` sets' titles, descriptions and audiences in
    `src/content/printables/`; the `easter` book preset's title and subtitle
    (`src/lib/book/presets.ts`); the Easter link added to `tool-guides/word-search-maker.mdx`
    (seasonal section); the nav description in `src/config/nav.ts`
  - Printable sudoku pages (T20): `src/content/printable-pages/printable-sudoku.mdx` (hub,
    with the seller block) and `printable-sudoku/` `easy.mdx`, `medium.mdx`, `hard.mdx`,
    `blank.mdx` (guide, FAQ, card copy); the 20 sudoku and blank-grid sets' titles,
    descriptions and audiences in `src/content/printables/`; the new paragraph in
    `tool-guides/sudoku-generator.mdx` (classroom section)
  - Large print word search page (T21): `src/content/printable-pages/large-print-word-search.mdx`
    (guide, FAQ, card copy, the seller block) and the 9 `large-print-word-search-*` sets' titles,
    descriptions and audiences in `src/content/printables/`; the new sentence in
    `tool-guides/word-search-maker.mdx` (large print section)
  - Printable mazes pages (T22): `src/content/printable-pages/printable-mazes.mdx` (hub, with
    the seller block) and `printable-mazes/` `5-year-olds.mdx`, `7-year-olds.mdx`, `adults.mdx`
    (guide, FAQ, card copy); the 11 `maze-sampler` and `mazes-*` sets' titles, descriptions
    and audiences ("Ages 4 to 6", "Ages 6 to 8", "Adults and teens") in `src/content/printables/`;
    the new sentences in `tool-guides/maze-generator.mdx` (uses section); the `kids-mazes`
    book preset's title and subtitle (`src/lib/book/presets.ts`)
  - Kids' sudoku (T20b): `src/content/printable-pages/printable-sudoku/kids.mdx` (guide, FAQ,
    card copy, the seller block); the 5 `kids-sudoku-*` sets' titles, descriptions and
    audience ("Kids and beginners") in `src/content/printables/`; the new kids line in the
    sudoku hub's level list and the kids sentence in `printable-sudoku/easy.mdx`'s kids FAQ;
    the grid-size step and paragraph in `tool-guides/sudoku-generator.mdx`; the `kids-sudoku`
    preset's title and subtitle (`src/lib/book/presets.ts`); the sudoku how-to-play `rules`
    templates in `src/content/book/how-to-play.json`; the maze label fixes (T22 follow-up:
    the 7 year olds' two-maze set, the adults' "Quick" set and the adults page copy)
  - Cover template (T23): in `tool-guides/kdp-cover-calculator.mdx` the new title, H1,
    description and intro, the sections "The KDP cover template generator" (with "What each
    colour means"), "Using the KDP book cover template in Canva", "A KDP paperback cover
    template in other apps" and "Remove the template before you upload", the reworded barcode
    and "Checking against the KDP cover template" steps, and the three new or reworded FAQs;
    the download block's copy (`components/tools/shared/CoverTemplateDownloads.tsx`); the text
    printed on the template itself (labels, legend, guide note: `src/lib/cover/template.ts`).
    Check the Canva steps in Canva itself: its help pages blocked our fetch, so they were
    checked only through search results (Custom size in inches, Transparency, Share → Download →
    PDF Print). Canva caps pixel sizes at 8000 × 3125 px, so the steps use inches
  - Test an 8.5×11 cover template in Canva using inches: a Custom size in inches at the full
    cover size, the 300 DPI PNG stretched to fill it on top, then a PDF Print download
  - Book preview (T24): the "Page by page" block in the builder's review (heading,
    intro, legends: `components/tools/builder/BookPreview.tsx`, `PreviewSlot.tsx`), the page
    names it reads out (`src/lib/tools/book-preview.ts`), and the new "Page by page" line in
    `tool-guides/book-builder.mdx`'s review list
  - Word lists: `data/wordlists/*.json` (21 lists: the 6 starters, T19's christmas,
    christmas-kids, winter-holidays, thanksgiving, thanksgiving-kids, T21's nostalgia,
    birds, travel, music, R01's valentines, valentines-kids, R02's st-patricks, st-patricks-kids, and R03's easter, easter-kids), and write 50–100 more
    (product plan §9)
  - Both tiers of `src/lib/puzzles/wordsearch/blocklist.ts` (then `npm test`:
    `presets-generate.test.ts` checks every preset book still generates)
- [ ] Phone test on the deployed preview: the 500-puzzle book on a real phone. Note the
      device, browser, the seconds for "Making puzzles" and "Building pages", and whether it
      finished or crashed. Also the largest cover PNG on a real iPhone (8.27 × 11.69 in, 730
      pages, cream: 5585 × 3582 px), on white and transparent.
- [ ] Publish your own sample book on KDP and order a printed proof (product plan §9). Check it
      against KDP's Print Previewer and on paper.

### Claude Code

- [x] **T18b** production settings (30 October 2026): launch values in `site.ts`, the
      indexing switch, Cloudflare Web Analytics wiring, icons and manifest, Open Graph
      images, security and cache headers with a CSP, `ads.txt` and `security.txt`
      (`docs/decisions.md`, T18b). The steps only you can do are under "Owner" above and
      below.
- [x] Flip the switch: `site.indexable = true` (owner's go-ahead, 2026-11-24; a test refuses
      it while the domain or email is a placeholder; `owner.name` may stay one, as only the
      engines package's LICENSE uses it). `check:seo` then confirms
      only pages outside the sitemap (404, the style
      guide, a thin /guides) keep `noindex`.
- [x] Rebuild and deploy; run `check:links` and `check:seo` against the build.

### Google Tag Manager and Google Analytics (owner)

- [x] Container `GTM-W444Q76B` in `site.googleTagManagerId` (24 November 2026). Production builds
      load it on every page after Google Consent Mode defaults (`src/config/gtm.ts`): every
      storage type denied in the EEA, the UK and Switzerland (no cookie banner, so no consent
      is ever asked), analytics storage granted elsewhere, ad storage denied everywhere.
- [ ] In the container, use only the Google Analytics 4 tag (Google tag). The CSP allows Google
      Tag Manager and Google Analytics hosts only (`GOOGLE_TAG_MANAGER`, `src/config/headers.ts`):
      a Custom HTML tag or another vendor's tag is blocked until its hosts are added there, and
      GTM's Preview mode is blocked too. After publishing a container change, open the site with
      the browser console open and look for CSP errors.
- [ ] Google Analytics, Admin, Data retention: pick 2 or 14 months (/privacy says "the
      retention period set in Google Analytics"). Leave Google signals off: /privacy says the
      cookies aren't used for advertising.
- [ ] Legal review: the GTM sections of /privacy (usage statistics, the Google section, cookies,
      rights) are new; a cookie banner would let EEA, UK and Swiss visitors opt in.

### Cloudflare Web Analytics (owner, before or at launch)

Two ways to turn it on. We use the first:

1. **Token in `site.ts` (chosen).** Cloudflare dashboard, Analytics & Logs, Web Analytics,
   Add a site, enter the domain, choose the manual (JavaScript snippet) setup. The snippet
   holds `data-cf-beacon='{"token": "…"}'`: copy the 32-character token into
   `cloudflareAnalyticsToken` in `src/config/site.ts`, change `updated` in
   `src/content/info/privacy.mdx` to the day it goes live, rebuild and deploy. From then on,
   production builds load the beacon, the CSP allows exactly its two hosts, and `/privacy`
   describes it (it renders from the setting).
2. **Pages automatic setup.** Workers & Pages, the project, Metrics, Web Analytics,
   Enable: Cloudflare injects the beacon into every page on the next deployment. Simpler
   (no token), but the site doesn't know about it: our CSP blocks the injected script
   (it isn't in the policy), and `/privacy` would still say there are no analytics. Don't
   use it, and never both (page views would count twice).

The beacon is cookieless and stores nothing in the browser, so it needs no consent banner.

## Right after launch

### Owner

- [ ] Google Search Console: add the domain property and verify it with the DNS TXT
      record in Cloudflare (verifies every host and protocol at once). If you'd rather use
      the HTML tag, put its `content` value in `searchConsoleVerification` in `site.ts`
      and deploy. Then submit `/sitemap.xml` and inspect a few URLs to confirm they
      render without JavaScript.
- [ ] Bing Webmaster Tools: import the site from Search Console (simplest; no code), or
      verify with Bing's DNS record, and submit the sitemap.
- [x] IndexNow (Bing and others): `site.indexNowKey` makes the build write `/<key>.txt`;
      after a deploy that adds or changes pages, `npm run indexnow` submits every sitemap URL.
- [ ] Cloudflare Web Analytics: confirm page views are arriving.
- [ ] Check a shared link's preview (the Open Graph image) with a social network's card
      inspector, once the domain is live.
- [ ] Launch posts, only once pages show up in search: Show HN, Reddit (KDP and
      self-publishing communities, following each one's self-promotion rules), Product Hunt,
      and KDP YouTubers who review tools.

### Later: AdSense (product plan §7)

- [ ] Apply only after 2–3 months of steady traffic and with 10–15 guides published.
- [ ] Owner: when approved, set `site.adsensePublisherId`, and choose a Google-certified
      consent tool (CMP) for the EEA, the UK and Switzerland.
- [ ] Claude Code: load the ad script only after consent (the hook in `BaseLayout.astro`),
      check the CSP's ads mode (`src/config/headers.ts`) in the browser console with real
      ads, and rewrite the ads branches of `/privacy` (marked
      `TODO(owner, AdSense)`; a test fails while they remain and ads are on), with a new
      "Last updated" date. Owner reviews the wording. `ads.txt` appears by itself once
      `adsensePublisherId` is set.

- [ ] Owner: review the crossword book section copy (R31): the crossword paragraph, meta, intro
      and steps in `tool-guides/book-builder.mdx`, the how-to-play page text (`book/how-to-play.json`,
      `crossword`), the section's field hints, and the small additions to home, about, the two
      guides and the crossword maker guide.
