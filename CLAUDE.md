# KDP Puzzle Maker

## Project summary

Free, open-source browser site making print-ready KDP puzzle book interiors (word search, sudoku,
mazes) as one PDF, plus generators (word scramble, number fill-in, crossword, nonogram), KDP calculators and guides. AdSense only; puzzles free for
any use. Full plan: `private/product-plan.md` (local only; don't re-read).

## Working rules

- One task at a time (checklist). Done: run checks, update this file, commit, stop, report (what changed, decisions
  needed, next task); wait for "next". Subagents: max one, never in parallel, only to save context; write code yourself.
- Keep this file current (rules, conventions, status; no history; references in `docs/`); hard cap 200 lines.

## Reference docs

- `docs/engines.md` before `src/lib/puzzles`, `workers`, `pdf` (output: `CHANGELOG.md`); `docs/book.md` (book, builder); `docs/kdp-rules.md`.
- `docs/decisions.md` (append; before PDF or tool work read its "T7 follow-ups", T10b, T11, T16, T18b, T23).
- `docs/launch.md`: what's left before and after launch (owner and Claude Code tasks); tick items off there.

## Constraints (non-negotiable)

- 100% static: Astro + Tailwind 4 + TypeScript (strict) on Cloudflare Pages. No backend, database, accounts, payments or secrets.
- No AI in puzzle generation: every puzzle is algorithmic, seeded RNG (mulberry32), same seed same output; never `Math.random()` in `src/lib`.
- Engines live in `src/lib/puzzles`: no DOM dependencies, run in Web Workers, later shipped
  as an MIT npm package. App is AGPL-3.0. Word lists and guides are CC BY 4.0.
- PDFs: pdf-lib, vector drawing, embedded SIL OFL fonts, no raster puzzles. Guide text, FAQs, headings are
  static HTML; JS only for tools (islands); pages work without JS.
- All KDP rules live in ONE module (`src/lib/kdp`) with tests. Everything free, commercial use too.
- Ads: `<AdSlot type>` reserves space, never prints, never between settings and actions or
  over a preview; off while `site.adsensePublisherId` is null. No pop-ups or PDF ads.
  Semantic HTML, keyboard, visible focus, AA, Lighthouse 95+.

## Stack and versions

- Node 24.22.1 LTS (`.nvmrc`), npm 11; exact versions in `package.json`: astro 7.4 (sitemap, preact, mdx, satteri),
  Tailwind 4.3, TypeScript 6.0, vitest 5, preact 11 + signals 2.11, pdf-lib 1.17.1 + fontkit 1.1.1, resvg-js 2.6 (icons,
  OG images); dev: testing-library, happy-dom. Geist woff2 via the Fonts API (local). No linter. Browser floor =
  Tailwind 4's (Safari 16.4+, Chrome 111+, Firefox 128+).

## Commands

`npm run dev` (agents: `npx astro dev --background`; stop `astro dev stop`), `npm run check`, `npm test`, `npm run build`,
`npm run check:links` / `check:seo` / `check:bundle` (after a build; links warn on planned routes; SEO fails on any
problem; bundle fails if a page's first load reaches pdf-lib, fontkit, the PDF worker or cover template code). CI: `npm ci`,
check, test, build, all three checks. Deploy: `npm run deploy` (Pages; no `--force`), then `npm run indexnow`. Mark edited: `npm run icons`.

## Folder map

```
src/config/             site.ts (launch values, owner placeholders), indexing, headers (CSP, _headers), og, brand,
                        well-known, nav, routes, sitemap, storage, licences, third-party (list new runtime deps) · integrations/: launch-files, og-images
src/lib/puzzles/        RNG, versions.ts, {wordsearch,sudoku,maze,scramble,fillin,crossword,nonogram}/ engines (pure TS, MIT later)
src/lib/kdp/            KDP rules (single source): data.ts, trims, margins, cover, validate, copy.ts
src/lib/book/           BookSpec, planBook, layoutBook, limits, planJobs, front matter, page-drawing, page-style, renderBook, preflight, import
src/lib/tools/          pure tool logic (book.ts, generator.ts shared; book-preview) · lib/markdown/ · lib/cover/: cover template
src/lib/printables/     printable sets: sets.ts (validator, paths), catalog, generate, preview, pin, build.ts (Node)
src/lib/wordlists/      word list validation; catalog.ts (build time only), load.ts (one list, lazy); lists: data/wordlists/
src/lib/pdf/            PDF writer: surface, PdfPage + guards, display-list, svg-writer, text, renderers, cover-template; harness
src/lib/workers/        puzzle + PDF workers, protocols, runJob, book-export, clients; run-now.ts
src/components/         AdSlot, Breadcrumbs, JsonLd, FAQ, Prose, RelatedTools, NavMention; generator/; guides/; shell/;
                        printables/; tools/<tool>/ (islands, state.ts; shared/; builder/); ui/ (Preact kit; /styleguide)
src/layouts/             BaseLayout (HTML shell, meta/OG, fonts, theme), ToolLayout, GuideLayout, PageLayout, PrintablesLayout
src/content/            tool-guides/, guides/, hubs/, printable-pages/, pages/, info/ (MDX, CC BY 4.0); book/, printables/ (JSON)
src/styles/global.css   design tokens (@theme), base styles, print CSS, utilities
src/assets/fonts(-pdf)/ web woff2 (Geist, Mono, Atkinson preview); PDF TTFs (Geist, Atkinson); OFL beside · brand/mark.svg
scripts/                check-links, check-seo, check-bundle (.mjs, all on dist/), gen-font-metrics.mjs, gen-icons.mjs
docs/                   kdp-rules, engines, book, seo-map, backlog, launch, decisions · private/: plan, keyword map
.agents/skills/         agent skills, local only (gitignored, like private/; sources in skills-lock.json)
```
Path aliases (also in Vitest): `@lib/*`, `@components/*`, `@layouts/*`, `@config/*`, `@styles/*`.

## Skills and MCP usage

- `tailwind-4-docs` (re-sync if > 1 week old, `--accept-docs-license`). Load only relevant skills. UI extending a pattern:
  `frontend-design` (with DESIGN.md); new layouts or visual changes add `impeccable`,
  `design-taste-frontend`, `ui-taste`, `ui-ux-pro-max`. UI done: `web-design-guidelines`, fix findings.
- Engines/libraries: `superpowers:test-driven-development`; bugs `systematic-debugging`; done:
  `verification-before-completion`; reviews `code-review`, `simplify`; PDFs via PyMuPDF. MCP: `astro-docs`.
- Browser checks: puppeteer-core + axe-core + lighthouse in the scratchpad (never the project) against
  `astro preview` (`npx wrangler pages dev dist` applies `_headers`), or `claude-in-chrome`. Copy: `docs/seo-map.md`.

## Conventions

- TypeScript strict; `import type` for types (verbatimModuleSyntax). Tests colocated `src/**/*.test.{ts,tsx}` (node;
  Preact: `// @vitest-environment happy-dom`). Golden values (fixed seed → exact output): never edit to make a test pass.
- Engines: pure `generateX({ ...options, seed })` → plain data + `verifyX(result)`; clear errors; RNG `createRng`/`fork`.
  Sudoku `size` 9/6/4 (small: easy, medium, singles); 4 × 4 take a `deck` place; `runJob` reseeds repeats, `WordSearchFillError` (then code `filler`). Too-big theme lists: `fallbackWordCounts`; hidden `message`: never change grid or settings to fit it.
- All generation goes through `createPuzzleClient()` (`@lib/workers`, worker, progress, abort); never call engines from
  pages or components (build time: `runJobNow`); page code imports engine values from leaf modules, never barrels
  (`engine-imports.test.ts`). Items: `deriveSeed(bookSeed, label)`. PDFs: `createPdfClient()`; islands use `@lib/pdf/fit`.
- Book: one `BookSpec` (versioned JSON; `validateBookSpec` fills defaults, issues with paths) is the builder's state,
  draft and settings file (no URL but `?preset=`). Seeds use stable section ids (`<id>-p17`, `<id>-v1-p17` after a
  reroll), shown numbers use position. `layoutBook` (never throws) follows `planBook`; `renderBook` draws each slot from
  `fitPuzzleSlot`/`fitSolutionSlot`. `createPdfClient().exportBook(spec, …)` runs all of it in the PDF worker (docs/book.md).
- Output versioning (`outputVersion`, `_V1`, `CHANGELOG.md`): `docs/engines.md`; frozen at launch (goldens may change before).
- 2-space indent, single quotes, LF endings (`.gitattributes`). Commits: `type: summary (Tn)`.
- All KDP numbers come from `src/lib/kdp`; never hard-code them elsewhere. Rules change:
  update `data.ts` (with `verifiedOn`) and `docs/kdp-rules.md` together.
- Units: inches in the KDP module (`contentBox()` also returns points); PDF points (×72) only in `src/lib/pdf`, via
  `@lib/kdp` helpers. Shown values take a no-break space: `withUnit`, `formatPages`, `formatDimensions`, `formatLength`;
  prose, frontmatter: `nbspUnits` (`unitSpaces`).
- PDF: renderers draw on a `DrawSurface`; PDF output only through `PdfPage` (guards throw, in production too: lines
  ≥ 0.75 pt, `SHADES`, text ≥ 7 pt, DeviceGray; book pages via a `DisplayList` replay; colour only on `'template'` pages (`addTemplatePage`, cover template only, `template-mode.test.ts`; PNG: ≤ 4 MP strips).
  Each renderer's fit check (`fitWordSearch`, `fitSudoku`, `fitMaze`, `fitAnswerThumbnail`; no fonts needed) is the layout
  it draws. Tests: `__tests__/harness.ts`. PDF TTFs load only when making a PDF; the small Atkinson preview woff2 loads
  only when large print is switched on (`generator/preview-font.ts`). fontkit via `fontkit.ts`.
- Grey marks: every answer mark is `ANSWER_SHADE` (60%, role `answer`); puzzle content black. Large print: Atkinson only (bar a seller's title font),
  all text ≥ 16 pt but the credit line and `largePrintAnswers: 'compact'` grids (≥ 12 pt); jumbo (`JUMBO_PRINT`, sets'
  `jumbo`, 8 × 8 grids allowed, `maxLetters`): letters 36–40, bank ≥ 18. Harness-enforced. 16 pt is our standard: copy says “our large-print standard”, not KDP’s.
- Copy makes no health or medical claims (“keeps the mind sharp”, “prevents dementia”): puzzles are an enjoyable activity.
- URLs are locked once published (changes need a 301). No trailing slash (`trailingSlash: 'never'`, `build.format:
  'file'`): `/word-search-maker`. `routePath()` gives the current path (at build `Astro.url.pathname` ends in `.html`).
  Slugs in `src/config/nav.ts` with `status` (`live` when a page ships); header, footer, 404 list live routes; RelatedTools
  shows planned ones as "Coming soon"; copy names planned pages with `NavMention` (a link once live, no dead links).

## Task checklist

- [x] T1–T8b foundation, engines, KDP rules, shell, UI kit · T9–T9d calculators, guides · T10–T13 PDF writer, makers ·
  T14–T15b book engine, export · T16–T17 builder, home, SEO · T18–T22, T20b launch, printables · T23 cover · T24 preview
- [ ] **← current: feature roadmap** (`docs/roadmap/`, local, read RESUME.md; R01 Valentine’s, R02 St Patrick’s, R03 Easter, R04 royalty, R05, R09, R15 guides, R23–R24 scrambles, R25–R26 fill-ins, R27, R30 nonogram, crossword makers done), then `docs/launch.md`, `docs/backlog.md`

## Visual design and UI components

`DESIGN.md` is the source of truth for all UI: ink on #fafafa, Geist Sans/Mono, black CTA pills, 6px controls, buttons
32/40/48px + 44px touch areas, status never by colour alone, no eyebrows (info pages' label aside), no third-party
logos (factual name mentions are fine). Tokens in `global.css` `@theme`; token utilities only, never raw hex, no
`dark:`; `data-theme` on `<html>` forces a theme. Print: `.no-print`, `.print-only`, `.print-pages`; paper tokens for
previews. Utilities: `page-gutter`, `touch-target`, `focus-ring` (with `focus-visible:`), `mesh-gradient`, `progress-stripes`.
- `/styleguide` shows every component in every state (noindex). Islands: Preact + `@preact/signals`; tool UI lives once
  in `src/components/ui`, page-level pieces stay `.astro`; ids are explicit props (no `useId`); Field + control, one tree.

## Tool pages (pattern from T9; calculators and generators)

- `src/pages/<slug>.astro` (slug in `nav.ts`) fills ToolLayout's slots; actions md pills, primary first; no ads in the
  tool. Copy: `src/content/tool-guides/<slug>.mdx` (title, metaTitle, description, intro, faq, reviewed; body = guide);
  KDP numbers via `KDP_VALUES` / `{name}` tokens, other numbers from code. Logic in `src/lib/tools/<tool>.ts` (pure,
  tested): URL parse/serialize (invalid → default quietly), messages naming limits. Calculators: `createCalculatorState`,
  `book.ts`, `BookFields`. Islands share `state.ts` signals; errors after a typing pause or blur; a polite sr-only status;
  `<noscript>` note; JSON-LD WebApplication (name and breadcrumb = `toolName`; the H1 `title` carries the lead keyword).

## Generators (pattern from T11–T13)

- Islands settings, actions, preview (`client:load`) share `tools/<tool>/state.ts`; state changes after all 3 mount
  (`createIslandStart`; `early-input.ts` replays early clicks; the builder is `inert` until started), so hydration matches.
  A later island (calculators’ too) is patched in place: export each through `patchIfLate`.
- `components/generator/`: `createPuzzleRunner` (cached per item, debounced), `output.ts` (Download, Print, print pages use
  only results for the settings shown, none before `start` or while a theme list loads), `ErrorAnnouncer`, `SeedField`, `syncUrl`. Typed text: `lib/printable-text.ts` first.
- Preview = the PDF's page as SVG from the PDF layout (`src/lib/tools/<tool>-page.ts`, tested against the PDF drawing;
  texts carry the PDF `shade`; `paperFill`, `PAPER_SVG`); sizes from fit checks. Multi-up sheets
  (`src/lib/pdf/sheet.ts`): answer page mirrors the puzzle page. Build-time sample (`runJobNow`) is the no-JS view and
  first render. URL: settings + seed, never typed words or titles.

## Printable sets (T19–T22)

- A set = `src/content/printables/<id>.json` (type `wordsearch` | `sudoku` (sheets, level runs) | `sudoku-blank` | `maze` (runs
  of `mazes`, one kind a sheet), puzzles, perPage, seed, date, Letter/A4…), validated by `sets.ts`. Endpoints `src/pages/printables/`
  make the PDFs (`exportPrintablePack`: puzzles, then answer pages or a key), the preview SVG (page model, glyph outlines)
  and the 1000 × 1500 pin via `build.ts` (Node, once per build). Fixed seed + `date` = byte-identical files; goldens in
  `printables.test.ts` freeze at launch. Pages: `PrintablesLayout` + `content/printable-pages/<slug>.mdx`, `PrintableCard`.

## Book builder (T16, `/book-builder`; copy `tool-guides/book-builder.mdx`)

- One island (`components/tools/builder`) in a static shell; first render = `sampleBook()` with its lists as props.
  Each change: `layoutBook` after 200 ms, then `autoFit` to `bookLimits` (announced); never offer a value fit checks
  refuse. Issues sit by their field (`fieldForPath`; ids `builderId`, `sectionId`; logic `src/lib/tools/builder.ts`)
  and in the review. Summary bar sticky, never `fixed` (ads below); `scroll-padding` keeps focus clear of it.
  `?preset=<id>` (`lib/book/presets.ts`, known ids only) opens a preset, asking inline first over a different draft.
- Review's "Page by page" (T24, docs/book.md "Preview"): `drawBookPage` lists as SVG, loaded near view (`PreviewSlot`);
  puzzles on demand from `planJobs`, cached by `previewKeys` (small sudoku and easiest-first need more than their slots). Word import: `lib/book/import.ts`. One-puzzle “New puzzle”: `lib/book/replace.ts`; section title pages (`dividerPages`, R12) and the seller's title font (`titleFont`, R14, never changes a layout or puzzle): docs/book.md. Crossword sections (R31) lay out from finished grids (docs/book.md). Clue mode (R17, `lib/clues.ts`): clues never reach the engine. Shaped grids (R18, `wordsearch/shapes.ts`) and mazes (R19, `maze/shape.ts`), maze cells (`cellStyle`: hexagons R20; rings R21, `maze/circle.ts`, size `rings` via `mazeSizeOf`): absent is square or rectangle; fit sizes follow it. Scramble sections (R24): sized over the whole list; hints and clues are drawing only. Fill-in sections (R26): sized from the grid size alone.

## Guides (GuideLayout, from T9c)

- `src/content/guides/<slug>.mdx` (+ `published`, `updated`, `related` hrefs; `guides/<slug>.mdx` = `/guides/<slug>`) → `GuideLayout`. H2s make the contents;
  fixed anchors `## Heading \{#id}`. Tools: `EmbeddedTool` (one island, `client:visible`, prefixed URL params).
  In-article ads only before an h2; sidebar ad on top.
- Hubs (`content/hubs/`): GuideLayout, own `jsonLd`, off /guides; /guides noindex below 3 guides, planned routes out of
  sitemap. Copy: curly ’ (tested). Site pages (`content/info/`, PageLayout, Stockade style: `label`, Legal dated, no
  breadcrumbs): SEO `exempt`; moved pages 301 in `public/_redirects`. Storage via `@config/storage`; licences checked.
- Launch values only in `site.ts`: canonical, sitemap, robots, OG, JSON-LD, CSP, `_headers`, ads.txt, security.txt and
  legal copy (`<SiteFeature when>`: analytics, gtm, ads, form) follow them; email only via `ContactEmail` (obfuscated). CSP:
  no `style="…"` in server HTML, no run-time `<style>`/`<script>` (CSSOM is fine); `is:inline` scripts call
  `Astro.csp.insertScriptHash`. Sitemap pages pass their H1 as BaseLayout `heading` (OG image, `src/config/og.ts`).

## Pending decisions

- Owner (full list: `docs/launch.md`): edit every `reviewed: false` file and the copy listed there (legal ones reviewed by
  someone qualified), both `blocklist.ts` tiers, 50–100 word lists; domain redirects (www, pages.dev) and HSTS, analytics,
  Search Console, `owner.name` (LICENSE only; needed before the npm package), Email Routing (MX); the 500-puzzle book and
  the largest cover PNG on a real iPhone; an 8.5×11 Canva cover template (inches); make the repo public (not `-archive`).

## Gotchas

- Tailwind scans non-gitignored files: `.agents/`, `docs/`, `DESIGN.md`, `CHANGELOG.md` are excluded (`@source not` in
  `global.css`); exclude any new non-site HTML/MD folder or doc. In `.astro`, end a line before a wrapped `<a>` with `{' '}`.
- Skill links: `.claude/skills/` junctions into `.agents/skills/` (CONTRIBUTING.md); `nvm use` is global. `astro dev`/
  `preview` reuse a running server. Island buttons are hidden without JS (`data-js`); the domain edge-caches `/printables/*` 1 day. Git Bash: `MSYS_NO_PATHCONV=1`. Vitest logs: `env -u CLAUDECODE -u AI_AGENT`.
- Vitest caches `import.meta.glob` results: after adding a word list or set, `rm -rf node_modules/.vitest-cache`.
- Browser checks start their own server on a free port (`node node_modules/astro/bin/astro.mjs preview`, not a `shell:
  true` npx, whose kill leaves the server running) and stop it after. No page chunk imports pdf-lib (`check:bundle`).
