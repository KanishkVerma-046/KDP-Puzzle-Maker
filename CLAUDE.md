# KDP Puzzle Maker

## Project summary

Free, open-source browser site making print-ready KDP puzzle book interiors (word search,
sudoku, mazes) as one PDF, plus single-page generators, KDP calculators and guides. AdSense
only; puzzles free for any use. Full plan: `docs/product-plan.md` (don't re-read).

## Working rules

- One task at a time (checklist). Done: run checks, update this file, commit, stop and report
  (what changed, decisions needed, next task). Wait for "next".
- Subagents: max one, never in parallel, only to save context. Write code yourself.
- Keep this file current (rules, conventions, status); hard cap 200 lines, trim only when over.
  No history; reference material lives in `docs/`.

## Reference docs

- `docs/kdp-rules.md` before T15. `docs/engines.md` (engines, workers, PDF writer) before
  work in `src/lib/puzzles`, `workers` or `pdf`; output changes: `CHANGELOG.md`.
- `docs/book.md` before T15–T16 (BookSpec, layout order, labels, jobs, sudoku mix rule).
- `docs/decisions.md` (append new ones); `docs/backlog.md` (after launch). Before T12–T16 read
  decisions' "T7 follow-ups", T10b and T11 entries (trims, TTFs, guards, thumbnails, generators).

## Constraints (non-negotiable)

- 100% static: Astro + Tailwind 4 + TypeScript (strict) on Cloudflare Pages. No backend, database, accounts, payments or secrets.
- No AI in puzzle generation. Every puzzle is algorithmic with a seeded RNG (mulberry32):
  same seed, identical output. Never `Math.random()` in `src/lib`.
- Engines live in `src/lib/puzzles`: no DOM dependencies, run in Web Workers, later shipped
  as an MIT npm package. App is AGPL-3.0. Word lists and guides are CC BY 4.0.
- PDFs: pdf-lib, vector drawing, embedded SIL OFL fonts. No raster puzzles.
- Guide text, FAQs, headings are static HTML; JS only for tools (islands); pages work without JS.
- All KDP rules live in ONE module (`src/lib/kdp`) with tests. Everything free, commercial use too.
- Ads: `<AdSlot type>` reserves space, never prints, never between settings and actions or
  over a preview; off while `site.adsensePublisherId` is null. No pop-ups or PDF ads.
  Semantic HTML, keyboard, visible focus, AA, Lighthouse 95+.

## Stack and versions

- Node 24.22.1 LTS (`.nvmrc`), npm 11. astro 7.4.2, tailwindcss + @tailwindcss/vite 4.3.3,
  typescript 6.0.3, vitest 5.0.5, @astrojs/check 0.9.12, @astrojs/sitemap 3.7, @astrojs/preact
  6.1 + preact 11 + @preact/signals 2.11, @astrojs/mdx 8.1 + @astrojs/markdown-satteri 0.4,
  pdf-lib 1.17.1 + @pdf-lib/fontkit 1.1.1; dev: @testing-library/preact 3.2, happy-dom 21. Geist
  woff2 via Fonts API (local). No linter. Browser floor = Tailwind 4's (Safari 16.4+, Chrome
  111+, Firefox 128+); newer CSS/JS needs a fallback.

## Commands

`npm run dev` (agents: `npx astro dev --background`; stop `astro dev stop`), `npm run check`, `npm test`,
`npm run build`, `npm run check:links` (after a build; warns on planned routes). CI runs `npm ci`,
check, test, build, check:links. Deploy: `npm run deploy` (Pages `kdp-puzzle-maker`; no `--force`).

## Folder map

```
src/config/             site.ts (name, URL, adsensePublisherId: null = off), nav.ts, routes.ts
src/lib/puzzles/        RNG, versions.ts, {wordsearch,sudoku,maze}/ engines (pure TS, MIT later)
src/lib/kdp/            KDP rules (single source): data.ts, trims, margins, cover, validate, copy.ts
src/lib/book/           BookSpec, planBook, layoutBook, planJobs, front matter, renderBook, preflight
src/lib/tools/          pure tool logic (book.ts, generator.ts shared) · lib/markdown/: Sätteri
src/lib/wordlists/      word list validation; catalog.ts (build time only), load.ts (one list, lazy)
src/lib/pdf/            PDF writer: document, PdfPage + KDP guards, text, renderers; __tests__/harness.ts
src/lib/workers/        puzzle + PDF workers, protocols, runJob, book-export, clients; run-now.ts
src/components/         AdSlot, Breadcrumbs, JsonLd, FAQ, Prose, RelatedTools; generator/; guides/
                        (EmbeddedTool, TableOfContents); tools/<tool>/ (islands, state.ts; shared/:
                        book state, fields); ui/ (Preact kit, Icon; /styleguide); shell/
src/layouts/             BaseLayout (HTML shell, meta/OG, fonts, theme), ToolLayout, GuideLayout
src/content/            tool-guides/, guides/, hubs/ (MDX, CC BY 4.0; src/content.config.ts); book/ (JSON)
src/styles/global.css   design tokens (@theme), base styles, print CSS, utilities
src/assets/fonts(-pdf)/ web woff2 (Geist, Mono, Atkinson preview); PDF TTFs (Geist, Atkinson); OFL beside
data/wordlists/         hand-written themed word lists (CC BY 4.0)
scripts/                check-links.mjs (links in dist/), gen-font-metrics.mjs (PDF metrics table)
docs/                   product plan, kdp-rules.md, engines.md, keyword-map.html (not shipped)
.agents/skills/         installed agent skills (vendored; junctioned into .claude/skills/)
```
Path aliases (also in Vitest): `@lib/*`, `@components/*`, `@layouts/*`, `@config/*`, `@styles/*`.

## Skills and MCP usage

- `tailwind-4-docs` (re-sync if > 1 week old). Load only the skills relevant to the task. For
  UI tasks that extend an existing pattern, `frontend-design` (with DESIGN.md) is enough; load
  the others (`impeccable`, `design-taste-frontend`, `ui-taste`, `ui-ux-pro-max`) for new
  layouts or visual changes. UI done: `web-design-guidelines` on changed files, fix findings.
- Engines/libraries: `superpowers:test-driven-development`; bugs `systematic-debugging`; done:
  `verification-before-completion`; reviews `code-review`, `simplify`; PDFs via PyMuPDF.
- Browser checks: `claude-in-chrome`, or puppeteer-core + axe-core + lighthouse in the
  scratchpad (never the project) against `astro preview`. MCP: `astro-docs` (Astro APIs).

## Conventions

- TypeScript strict; `import type` for types (verbatimModuleSyntax). Tests colocated
  `src/**/*.test.{ts,tsx}` (node; Preact: `// @vitest-environment happy-dom`). Golden values
  (fixed seed → exact output): never edit to make a test pass.
- Engines: pure `generateX({ ...options, seed })` → plain data, plus `verifyX(result)`;
  clear errors on impossible input; RNG via `createRng`/`fork`. Details: `docs/engines.md`.
- All generation goes through `createPuzzleClient()` (`@lib/workers`, worker, progress, abort);
  never call engines from pages or components (build-time samples: `runJobNow`); page code
  imports engine values from leaf modules, never barrels (`engine-imports.test.ts`). Items:
  `deriveSeed(bookSeed, label)`. PDFs: `createPdfClient()`; islands use `@lib/pdf/fit`, not `@lib/pdf`.
- Book builder: one `BookSpec` (versioned JSON; `validateBookSpec` fills defaults, issues with
  paths) is its URL, state and presets. Section ids are stable; seeds use them (`<id>-p17`),
  shown numbers use position. `layoutBook` (pages, slots, labels, issues; never throws)
  follows `planBook`'s pages; `renderBook` draws each slot from `fitPuzzleSlot`/`fitSolutionSlot`.
  Export: `createPdfClient().exportBook(spec, { onProgress, signal })` runs it all in the PDF
  worker (abort terminates it) → blob, file name, `preflightBook(layout)` report (docs/book.md).
- Output versioning (`outputVersion`, `_V1`, `CHANGELOG.md`): `docs/engines.md`; frozen at launch (goldens may change before).
- 2-space indent, single quotes, LF endings (`.gitattributes`). Commits: `type: summary (Tn)`.
- All KDP numbers come from `src/lib/kdp`; never hard-code them elsewhere. Rules change:
  update `data.ts` (with `verifiedOn`) and `docs/kdp-rules.md` together.
- Units: inches in the KDP module (`contentBox()` also returns points); PDF points (×72) only in
  `src/lib/pdf`, via `@lib/kdp` helpers. Shown values take a no-break space: `withUnit`,
  `formatPages`, `formatDimensions`, `formatLength`; prose, frontmatter: `nbspUnits` (`unitSpaces`).
- PDF: draw only through `PdfPage` (guards throw, in production too: lines ≥ 0.75 pt, `SHADES`,
  text ≥ 7 pt, DeviceGray). Each renderer's fit check (`fitWordSearch`, `fitSudoku`, `fitMaze`,
  `fitAnswerThumbnail`; no fonts needed) is the layout it draws. Tests: `__tests__/harness.ts`.
  PDF TTFs load only when making a PDF; the small Atkinson preview woff2 loads only when large
  print is switched on (`generator/preview-font.ts`). fontkit via `fontkit.ts`.
- Grey marks: every answer mark is `ANSWER_SHADE` (60%, role `answer`); puzzle content black.
  Large print: Atkinson only, all text ≥ 16 pt but the credit line and compact answer grids
  (`largePrintAnswers: 'compact'`, ≥ 12 pt; labels stay 16). The harness enforces both.
  16 pt is our standard (`src/lib/pdf`): copy says “our large-print standard”, never KDP’s.
- URLs are locked once published (changes need a 301). No trailing slash (`trailingSlash:
  'never'`, `build.format: 'file'`): `/word-search-maker`. `routePath()` gives the current path
  (at build `Astro.url.pathname` ends in `.html`). Slugs in `src/config/nav.ts` with `status`
  (`live` when a page ships); header, footer, 404 list live routes; RelatedTools shows planned
  ones as "Coming soon"; copy may link to planned routes (check:links warns).

## Task checklist

- [x] T1–T8b foundation, engines, worker, KDP rules, shell, UI kit · T9–T9d calculators, guides ·
  T10–T10b PDF writer · T11–T13 makers · T14 book engine · T15 renderer · T15b export, preflight
- [ ] **T16 ← current** Book builder UI: offer only what fit checks allow; errors → `toolError`
  (seed logged); copyright credit a visible toggle; undo removing a section with typed words.
- [ ] T17 Legal pages, About, Contact, consent banner integration point
- [ ] T18 Themed and preset printables (/large-print-word-search, holiday word searches, hard
  sudoku printable): maker presets with unique guide content (plan §3, §7).

## Visual design and UI components

`DESIGN.md` is the source of truth for all UI: ink on #fafafa, Geist Sans/Mono, black CTA
pills, 6px controls, buttons 32/40/48px + 44px touch areas, status never by colour alone, no
eyebrows, no third-party logos (factual name mentions are fine). Tokens in `global.css`
`@theme`; token utilities only, never raw hex, no `dark:`; `data-theme` on `<html>` forces a
theme. Print: `.no-print`, `.print-only`, `.print-pages`; paper tokens for previews. Utilities:
`page-gutter`, `touch-target`, `focus-ring` (with `focus-visible:`), `mesh-gradient`, `progress-stripes`.
- `/styleguide` shows every component in every state (noindex). Tools are Preact islands with
  `@preact/signals`; tool UI lives once in `src/components/ui`; page-level pieces stay `.astro`.
  ids are explicit props (no `useId`); a Field and its control share one `.tsx` tree.

## Tool pages (pattern from T9; calculators and generators)

- `src/pages/<slug>.astro` (slug from keyword map, in `nav.ts`) fills ToolLayout's slots;
  actions md pills, primary first; no ads in the tool. Copy: `src/content/tool-guides/<slug>.mdx`
  (title, metaTitle, description, intro, faq, reviewed; body = guide); KDP numbers via
  `KDP_VALUES` / `{name}` tokens, other numbers imported from code, never typed.
- Logic in `src/lib/tools/<tool>.ts` (pure, tested): URL parse/serialize (invalid → default
  quietly), messages naming the limits. Calculators: `createCalculatorState`, `book.ts`,
  `BookFields`. Islands share `state.ts` signals; replaceState after the first change; errors
  after a typing pause or blur; a polite sr-only status. No-JS: `<noscript>` note plus
  build-time content. JSON-LD: WebApplication (price 0); breadcrumbs and FAQ add their own.

## Generators (pattern from T11–T13)

- Islands settings, actions, preview (`client:load`) share `tools/<tool>/state.ts`; state
  changes only after all three mount (`createIslandStart`), so hydration matches the HTML.
- `src/components/generator/`: `createPuzzleRunner` (job `items`, cached per seed + item, 300 ms
  debounce, aborts, `slow` → ProgressBar with Stop), `pdf-download` (worker prefetched on first
  interaction), `toolError`, `SeedField`, `GeneratorActions`, `PrintPages` (`body > .print-pages`,
  `@page`), `syncUrl`, `SkipToDownload` (first in settings), `loadPreviewFont` (large print).
- Preview = the PDF's page as SVG from the PDF layout (`src/lib/tools/<tool>-page.ts`, tested
  against the PDF writer's drawing; texts carry the PDF `shade`, SVGs use `paperFill` and
  `PAPER_SVG` from `generator/paper.ts`); size ranges from fit checks. Multi-up sheets
  (`src/lib/pdf/sheet.ts`): answer page mirrors the puzzle page; 1 per page default. Build-time
  sample (`runJobNow`) is the no-JS view and first render. URL: settings + seed, never typed words.

## Guides (GuideLayout, from T9c)

- `src/content/guides/<slug>.mdx` (+ `published`, `updated`, `related` hrefs) → `GuideLayout`.
  H2s make the contents; fixed anchors `## Heading \{#id}`. Tools: `EmbeddedTool` (one island,
  `client:visible`, prefixed URL params). In-article ads only before an h2; sidebar ad on top.
- Hubs (`src/content/hubs/`): GuideLayout, own `jsonLd`, off /guides; /guides noindex below 3
  guides (`src/config/sitemap.ts`). Copy: curly ’ (tested).

## Pending decisions

- Owner, before AdSense: edits all tool guide copy and FAQs (to review: word search, sudoku,
  maze, cover, spine), the hub and the book's how-to-play copy (`src/content/book/
  how-to-play.json`) (reviewed: true), reviews both blocklist tiers
  (`wordsearch/blocklist.ts`), writes the 50–100 word lists (plan §9).
- Brand and domain unchosen (`site.ts`; url = pages.dev). Launch: `indexable: true`.

## Gotchas

- Tailwind scans every non-gitignored file: `.agents/`, `docs/`, `DESIGN.md`, `CHANGELOG.md`
  are excluded (`@source not` in `global.css`); exclude any new non-site HTML/MD folder or doc.
- `tailwind-4-docs/references/docs-source.txt` is `skip-worktree`; re-sync with its
  `scripts/sync_tailwind_docs.py --accept-docs-license`. `nvm use` (nvm-windows) is global.
- `astro dev`/`preview` reuse a running server (port varies). Git Bash rewrites `/path` args:
  `MSYS_NO_PATHCONV=1`. Vitest hides passing tests' logs under Claude Code: `env -u CLAUDECODE -u AI_AGENT`.
