# KDP Puzzle Maker

## Project summary

Free, open-source site that makes print-ready puzzle book interiors (word search, sudoku,
mazes) for Amazon KDP sellers in the browser: pick type, trim, difficulty and count, download
one KDP-compliant PDF. Also single-page generators, KDP calculators and guides. AdSense only;
puzzles free for any use. Full plan: `docs/product-plan.md` (don't re-read; this is the summary).

## Working rules

- One task at a time (see checklist). When done: run checks, update this file, commit,
  stop and report (what changed, decisions needed, next task). Wait for "next".
- Subagents: max one, never in parallel, only to save context. Write code yourself.
- Keep this file current: rules, conventions, status. Hard cap 200 lines; trim only when
  it goes over. No history; reference material lives in `docs/`.

## Reference docs

- KDP rules: `docs/kdp-rules.md`; read before T7, T9, T14, T15.
- Engines, workers, PDF writer (APIs, conventions, decisions): `docs/engines.md`; read before
  any work in `src/lib/puzzles`, `src/lib/workers` or `src/lib/pdf`. Output changes: `CHANGELOG.md`.
- Book page plan: `docs/book.md` (read before T14–T16). `planBook()` is the single source of
  book page counts: T14's PDF must match it, with a test proving pages and positions equal.
- Project decisions: `docs/decisions.md` (append new ones). Before T11–T16 read its
  "T7 follow-ups", "PDF fonts" and T10b entries (trims per tool, TTFs, guards, thumbnails).

## Constraints (non-negotiable)

- 100% static: Astro + Tailwind 4 + TypeScript (strict). No backend, database, accounts,
  payments or secrets. Hosted on Cloudflare Pages.
- Everything free, including commercial use of generated books.
- No AI in puzzle generation. Every puzzle is algorithmic with a seeded RNG (mulberry32):
  same seed, identical output. Never `Math.random()` in `src/lib`.
- Engines live in `src/lib/puzzles`: no DOM dependencies, run in Web Workers, later shipped
  as an MIT npm package. App is AGPL-3.0. Word lists and guides are CC BY 4.0.
- PDFs: pdf-lib, vector drawing, embedded SIL OFL fonts. No raster puzzles.
- Guide text, FAQs, headings are static HTML. JS only for tools (Astro islands). Pages must
  make sense with JS disabled.
- All KDP rules live in ONE module (`src/lib/kdp`) with tests.
- Ads: `<AdSlot type>` reserves fixed space, never prints, never sits between settings and
  actions or over a preview; off while `site.adsensePublisherId` is null. No pop-ups or PDF ads.
- Accessibility, performance: semantic HTML, keyboard, visible focus, AA, Lighthouse 95+.

## Stack and versions

- Node 24.22.1 LTS (`.nvmrc`; Astro requires ≥ 22.23.4), npm 11. astro 7.4.2, tailwindcss
  + @tailwindcss/vite 4.3.3, typescript 6.0.3, vitest 5.0.5, @astrojs/check 0.9.12,
  @types/node 24, @astrojs/sitemap 3.7, @astrojs/preact 6.1 + preact 11 + @preact/signals
  2.11, @astrojs/mdx 8.1 + @astrojs/markdown-satteri 0.4 + satteri 0.10 (Astro 7's Markdown
  processor), pdf-lib 1.17.1 + @pdf-lib/fontkit 1.1.1; dev: @testing-library/preact 3.2,
  happy-dom 21. Geist/Geist Mono woff2 in `src/assets/fonts/` (Fonts API, local). No linter.
- Browser floor = Tailwind 4's (Safari 16.4+, Chrome 111+, Firefox 128+); newer CSS/JS: fallback.

## Commands

`npm run dev` (agents: `npx astro dev --background`, stop: `astro dev stop`), `npm run check`,
`npm test`, `npm run build` (to `dist/`), `npm run check:links` (after a build: fails on broken
internal links/#anchors, warns on planned routes). CI (`.github/workflows/ci.yml`): `npm ci`,
check, test, build, check:links. Deploy: `npm run deploy` (Pages `kdp-puzzle-maker`; no `--force`).

## Folder map

```
src/config/             site.ts (name, URL, adsensePublisherId: null = off), nav.ts, routes.ts
src/lib/puzzles/        RNG, versions.ts, {wordsearch,sudoku,maze}/ engines (pure TS, MIT later)
src/lib/kdp/            KDP rules (single source): data.ts, trims, margins, cover, validate, copy.ts
src/lib/book/           planBook: page plan and counts of a puzzle book (docs/book.md)
src/lib/tools/          pure tool logic (book.ts shared) · src/lib/markdown/: Sätteri plugins
src/lib/pdf/            PDF writer: document, PdfPage + KDP guards, text, renderers; __tests__/harness.ts
src/lib/workers/        puzzle worker, protocol, runJob, createPuzzleClient (index.ts)
src/components/         AdSlot, Breadcrumbs, JsonLd, FAQ, Prose, RelatedTools; guides/ (EmbeddedTool,
                        TableOfContents); tools/<tool>/ (islands, state.ts; shared/: book state,
                        fields); ui/ (Preact kit, Icon; /styleguide); shell/ (header, footer, theme)
src/layouts/             BaseLayout (HTML shell, meta/OG, fonts, theme), ToolLayout, GuideLayout
src/content/            tool-guides/, guides/, hubs/ (MDX, CC BY 4.0); schema: src/content.config.ts
src/styles/global.css   design tokens (@theme), base styles, print CSS, utilities
src/assets/fonts(-pdf)/ web woff2 (Geist, Geist Mono); PDF TTFs (Geist, Atkinson); OFL beside each
data/wordlists/         hand-written themed word lists (CC BY 4.0)
scripts/                check-links.mjs (links in dist/), gen-font-metrics.mjs (PDF metrics table)
docs/                   product plan, kdp-rules.md, engines.md, keyword-map.html (not shipped)
.agents/skills/         installed agent skills (vendored; junctioned into .claude/skills/)
```
Path aliases (also in Vitest): `@lib/*`, `@components/*`, `@layouts/*`, `@config/*`, `@styles/*`.

## Skills and MCP usage

- Tailwind: `tailwind-4-docs` (re-sync if > 1 week old). Start of any UI task: `frontend-design`,
  `impeccable`, `design-taste-frontend`, `ui-taste`, `ui-ux-pro-max`. Before marking UI done:
  `web-design-guidelines` review of changed UI files; fix findings.
- Engine/library work: `superpowers:test-driven-development`. Bugs: `systematic-debugging`;
  before claiming done: `verification-before-completion`. Reviews: `code-review`, `simplify`.
  PDF checks (T15): `anthropic-skills:pdf`; PNGs via PyMuPDF from the scratchpad.
- Browser checks: `claude-in-chrome`; if not connected, puppeteer-core + axe-core +
  lighthouse installed in the scratchpad (never the project) against `astro preview`.

MCP: `astro-docs` (mandatory for Astro APIs), `claude-in-chrome`, `ide`; not Claude Docs or
Google Drive. No PRODUCT.md: design skills read CLAUDE.md, DESIGN.md, `docs/product-plan.md`.

## Conventions

- TypeScript strict; `import type` for types (verbatimModuleSyntax is on).
- Tests colocated as `src/**/*.test.{ts,tsx}`, node environment; Preact component tests
  start with `// @vitest-environment happy-dom`. Golden values (fixed seed → exact output):
  never edit to make a test pass.
- Engines: pure `generateX({ ...options, seed })` → plain data, plus `verifyX(result)`;
  clear errors on impossible input; RNG via `createRng`/`fork`. Details: `docs/engines.md`.
- All puzzle generation in the app goes through `createPuzzleClient()` (`@lib/workers`):
  it runs jobs in the worker with progress and AbortSignal cancel. Never call engines
  from pages or components. Book items are seeded `deriveSeed(bookSeed, label)`.
- Output versioning (`outputVersion`, `_V1` data, `CHANGELOG.md`): see `docs/engines.md`.
  Values freeze at the first public launch; before that, golden tests may be updated.
- 2-space indent, single quotes, LF endings (`.gitattributes`). Commits: `type: summary (Tn)`.
- All KDP numbers come from `src/lib/kdp`; never hard-code them elsewhere. Rules change:
  update `data.ts` (with `verifiedOn`) and `docs/kdp-rules.md` together.
- Units for print layout: inches in the KDP module (`contentBox()` also returns points);
  convert to PDF points (×72) only in `src/lib/pdf`, using the `@lib/kdp` unit helpers.
- PDF: draw only through `PdfPage` (guards throw, in production too: lines ≥ 0.75 pt, `SHADES`,
  text ≥ 7 pt, DeviceGray). Each renderer's fit check (`fitWordSearch`, `fitSudoku`, `fitMaze`,
  `fitAnswerThumbnail`; no fonts needed) is the layout it draws. Tests: `__tests__/harness.ts`.
  TTFs are fetched only when a PDF is being made, never on page load; fontkit via `fonts.ts`.
- Grey marks: every answer mark is `ANSWER_SHADE` (60%, role `answer`); puzzle content black.
  Large print: Atkinson only, all text ≥ 16 pt but the credit line. The harness enforces both.
- URLs are locked once published; changing one needs a 301 redirect. No trailing slash
  (`trailingSlash: 'never'`, `build.format: 'file'`): links are `/word-search-maker`, never
  `/word-search-maker/`. Use `routePath()` for the current path (at build time
  `Astro.url.pathname` ends in `.html`). Slugs live in `src/config/nav.ts` with `status`:
  set `live` when a page ships. Header, footer, 404 list live routes; RelatedTools shows
  planned ones as "Coming soon"; copy may link to planned routes (check:links warns).

## Task checklist

- [x] T1–T8b foundation, engines, worker, KDP rules, shell, UI kit · T9–T9d calculators, guides
  · T10–T10b PDF writer: guards, harness, word search, sudoku, maze, thumbnails, printables
- [ ] **T11 ← current**, T12, T13 single-page generators (`exportPrintable`; maze sizes from
  `mazePresets` + `fitMaze`). T11–T16: offer only what fit checks allow; any guard error → a
  plain-English message naming the puzzle and the fix, seed logged; credit is a visible toggle.
- [ ] T14–T16 Book builder: layout and pagination engine + tests (T14); front matter,
  solutions section, PDF export (T15); UI (T16). T16 note: removing a section that holds
  typed content (e.g. a custom word list) needs undo (a short "Section removed. Undo" message).
- [ ] T17 Legal pages, About, Contact, consent banner integration point

## Visual design

`DESIGN.md` is the source of truth for all UI: ink on #fafafa, Geist Sans/Mono, black CTA
pills, 6px controls, buttons 32/40/48px + 44px touch areas, status never by colour alone, no
eyebrows, no third-party logos (factual name mentions are fine). Tokens in `global.css`
`@theme`; token utilities only, never raw hex, no `dark:`; `data-theme` on `<html>` forces a
theme. Print: `.no-print`, `.print-only`. Utilities: `page-gutter`, `touch-target`,
`focus-ring`, `mesh-gradient`, `progress-stripes`.

## UI components

- `/styleguide` shows every component in every state (noindex, not in sitemap). Tools are
  Preact islands with `@preact/signals`; tool UI lives once in `src/components/ui` (zero JS
  on static pages); page-level pieces stay `.astro`.
- ids are explicit props (no `useId`). Field wires its control through context, so a
  Field and its control must sit in one `.tsx` tree; in `.astro` the control loses its label.

## Tool pages (pattern from T9 and T9b; copy it for T11–T13)

- Page `src/pages/<slug>.astro` (slug from keyword map, in `nav.ts`) fills ToolLayout's slots;
  actions are md pills, primary first (calculators skip the slot); no ads in the tool.
  Copy lives in `src/content/tool-guides/<slug>.mdx`: frontmatter title, metaTitle,
  description, intro, faq, reviewed; the body is the guide. No KDP number typed by hand:
  MDX imports from `@lib/kdp` (`KDP_VALUES`), frontmatter uses `{name}` tokens.
- Logic in `src/lib/tools/<tool>.ts` (pure, tested): URL parse/serialize (invalid → default
  quietly), validation messages naming the limits, formatting, copy summary. State builds
  on `createCalculatorState`; book settings reuse `book.ts`, `createBookState`, `BookFields`.
- Islands in `src/components/tools/<tool>/` (settings + result, `client:load`) share
  `state.ts` signals; replaceState URL sync after the first change; errors after a typing
  pause or blur; a polite sr-only status reads a short result.
- No-JS: a `<noscript>` note plus a build-time table in the guide. JSON-LD: WebApplication
  (price 0) on the page; breadcrumbs and FAQ add their own.

## Guides (GuideLayout, from T9c)

- `src/content/guides/<slug>.mdx` (tool-guide frontmatter + `published`, `updated`, `related`
  nav hrefs); page passes entry + breadcrumbs to `GuideLayout`. H2s make the contents; fixed
  anchor `## Heading \{#id}`. Tools: `EmbeddedTool` (one island, `client:visible`, prefixed URL
  params). In-article ads only before an h2; sidebar ad on top, not sticky (contents stick).
- Hubs (`src/content/hubs/`) use GuideLayout with their own `jsonLd`, off /guides. /guides is
  noindex and out of the sitemap below 3 guides (`src/config/sitemap.ts`). Copy: curly ’ (tested).

## Pending decisions

- Owner edits all tool guide copy and the hub before applying for AdSense (reviewed: true),
  and reviews both blocklist tiers (`wordsearch/blocklist.ts`).
- Brand and domain unchosen (`site.ts`; url = pages.dev). Launch: `indexable: true`.
- Confirm 7 pt letters/digits on solutions thumbnails (puzzle pages keep 8; decisions T10b).

## Gotchas

- Tailwind scans every non-gitignored file: `.agents/`, `docs/`, `DESIGN.md`, `CHANGELOG.md`
  are excluded (`@source not` in `global.css`); exclude any new non-site HTML/MD folder or doc.
- `.agents/skills/tailwind-4-docs/references/docs-source.txt` is `skip-worktree` (local
  snapshot metadata). Re-sync: `python .agents/skills/tailwind-4-docs/scripts/sync_tailwind_docs.py --accept-docs-license`.
- `nvm use` (nvm-windows) is global; `astro dev`/`preview` reuse a running server (port varies).
- Git Bash rewrites `/path` arguments to Windows paths: `MSYS_NO_PATHCONV=1` for QA scripts.
- Under Claude Code, Vitest hides passing tests' console logs; `env -u CLAUDECODE -u AI_AGENT`.
