# Decisions log

Project-level decisions (tooling, setup, design). Engine decisions live in
`docs/engines.md`.

- Node 24 LTS pinned in `.nvmrc` (Astro 7 needs ≥ 22.23.4; local 22.15 was too old).
- Tailwind via `astro add tailwind` (`@tailwindcss/vite`); no tailwind.config.js.
- Vitest config uses Astro's `getViteConfig()` so aliases and Astro settings apply.
- No ESLint/Prettier for now: strict TS + `astro check` cover T1; revisit if needed.
- TS preset `strict`, not `strictest` (avoids `!` noise in grid-indexing code).
- Tailwind docs snapshot is local-only (license: source-available); gitignored.
- Math.random guard (`src/lib/math-random-guard.test.ts`) scans `src/lib` with `node:fs`,
  not `import.meta.glob`: the Vitest fs module cache froze glob results. Cache stays on.
- DESIGN.md: token names made neutral (link, accent, surface, border); one line credits
  the inspiration. Link blue darkened to #0068d6 and mute to #6b6b6b to pass AA on the
  canvas (#0070f3 was 4.36:1, #8f8f8f 3.10:1). Status tokens added with light and dark
  values, all ≥ 4.5:1 on canvas, surface and their soft backgrounds.
- Output versioning (all engines): `outputVersion` per result, versioned data constants,
  `CHANGELOG.md` for output changes; old algorithms are not kept.
- Bulk engine tests (300+ seeds) set an explicit `{ timeout: 60_000 }`: the word search
  bulk test took ~3.7 s alone and hit Vitest's 5 s default once the maze bulk tests ran
  in parallel.
- Mazes (T5): Prim's added alongside backtracker and Wilson (plan listed two). Presets use
  backtracker for easy (kids: long corridors, few dead ends) and Wilson for medium/hard
  (uniform, more branching); Prim is available but unused by presets because its
  solutions are short and direct. Metrics gained `junctions` (branch points on the
  solution) to feed the score. Details in `docs/engines.md`.
- Maze junctions metric and score formula (`solutionLength + turns + 3 × junctions`) kept
  as is; maze presets kept for now (size check per trim size pending, see CLAUDE.md).
- CLAUDE.md: hard cap 200 lines; trim only when it goes over.
- Workers (T6): one pure `runJob` shared by the worker, the main-thread fallback and the
  tests; the worker file is a thin shell over `createJobHost`. Abort terminates the
  worker as well as sending `cancel` (engines are synchronous, so a cancel message is
  only read between items). Labels must be unique per job (they seed the items). Jobs
  are validated before any item runs. Yielding uses `scheduler.yield`, then a
  MessageChannel round trip, then `setTimeout(0)`: chained zero timeouts are clamped
  to 4 ms, which would add over a second to a 300-puzzle book. Vite's default `iife`
  worker format is kept (one self-contained file); switch to `worker.format: 'es'` if
  the worker ever needs code splitting. The fallback loads `run-job` dynamically so
  the page bundle stays small (~6 KB vs ~30 KB with the engines). Protocol and details
  in `docs/engines.md`.
- KDP rules (T7): verified 2026-10-25 against four KDP help pages (`docs/kdp-rules.md`).
  Tables in `src/lib/kdp/data.ts` carry `sourceUrl`, `verifiedOn` and `verified`; a value
  that can't be re-checked keeps its old number with `verified: false` and is marked
  "unverified" in the doc (none needed this time). All 16 US paperback trims are in the
  data (the UI picks which to offer). Groundwood paper included (current option, spine
  0.00235"/page). Standard colour spine uses the cover page's 0.002252" (the submission
  page lists only one colour factor, 0.002347"). The print options page's US paperback
  table currently shows only 5×8; the full table comes from the margins and submission
  pages, which agree. Spine text follows KDP's 79-page rule (`>= 79`); with even page
  counts that means 80 in practice, matching Cover Creator.
- Margin profiles: `minimum` = KDP's minimums; `recommended` (default) = gutter + 0.125",
  top/bottom/outside + 0.25" (0.5" without bleed, 0.625" with). One constant,
  `MARGIN_ALLOWANCES`. Margins are measured from the PDF page edge, bleed included.
- Cover safe zones: front/back inset 0.125" on every side (trim lines and folds; covers
  the 0.0625" fold variance); spine inset 0.0625" at the sides, 0.125" top and bottom,
  and none when spine text isn't allowed. `coverSize()` normalizes the page count first.
- `validateInterior()` also checks the minimum line weight (0.75 pt, KDP submission
  guidelines) when `minLineWidth` is passed: puzzle grids are thin lines. Page size
  tolerance is 0.001".
- KDP functions take `TrimSize` objects (`getTrim(id)`), so tests and a later custom trim
  size can pass their own.
- T7 follow-ups (owner): keep `minLineWidth` in `validateInterior`; the PDF writer (T10)
  draws every line at ≥ 0.75 pt, thinnest grid lines included. The book builder never
  hard-codes a page limit: it takes it from `normalizePageCount` for the chosen trim and
  paper and states it plainly ("8.5×11 on cream allows up to 550 pages"). Calculators (T9)
  offer all 16 trims; the book builder (T16) shows 8.5×11, 8×10, 6×9 and 5×8 first, with an
  "All KDP sizes" option for the rest.
- T8 split: T8 is tokens, fonts, layout, shell, AdSlot, print styles, home and 404; T8b
  (new) is the UI components (buttons, form controls, segmented control, callout, progress
  bar, FAQ, tool-page layout) and a style guide page.
- Fonts (T8): Astro's Fonts API (stable since Astro 6) with the local provider, pointed at
  the woff2 files in `@fontsource-variable/geist` and `geist-mono` (OFL). Builds never
  fetch fonts. The npm provider was tried first and failed to read `node_modules` from
  this repo's path (spaces). Latin subset only, one variable file per family (Latin-1
  covers common accented letters); only Geist is preloaded. `font-display: swap`; Astro
  adds metric-matched Arial / Courier New fallbacks, so the swap causes no layout shift.
- Tokens (T8): `@theme` in `global.css` mirrors DESIGN.md; Tailwind's default colours, type
  sizes, radii and shadows are reset to `initial`, so only design tokens exist. Spacing
  keeps Tailwind's 4px base (the DESIGN.md scale is all 4px multiples). Display tracking is
  in em (-0.05em = -2.4px at 48px) and the display size is fluid, 36–48px.
- Dark mode (T8): each colour token is `light-dark(light, dark)`, driven by `color-scheme`
  (`light dark` by default, forced by `data-theme` on `<html>`), so every token has one
  definition and no-JS visitors get the system theme. Needs `light-dark()` (Chrome 123,
  Safari 17.5, Firefox 120); older browsers lose token colours but stay readable (default
  black on white). Dark grounds: canvas #0a0a0a, surface #111111, border-soft #1a1a1a,
  border #2e2e2e; ladder ink #ededed, body #a1a1a1, mute #8f8f8f, faint #5c5c5c; link
  #52a8ff. All text pairs ≥ 5.4:1 (table in DESIGN.md). The theme script is inline in
  `<head>` (no flash); localStorage access is wrapped in try/catch; the toggle stays hidden
  without JS. A forced theme also updates `theme-color`.
- Ad slots (T8): reserved height of the ad area, plus a one-line "Advertisement" label:
  `in-article` 280px, `below-tool` 280px (fits the common 300×250 and 336×280 units),
  `sidebar` 300×600 (half page), only at ≥ 1280px. Production renders nothing while the
  publisher ID is null; dev shows a dashed placeholder with the same geometry.
- Routes (T8): nav uses the keyword-map slugs (`/word-search-maker`, `/sudoku-generator`,
  `/maze-generator`) plus `/book-builder`, `/kdp-calculators` and `/guides`; all live in
  `src/config/nav.ts`. robots.txt is an endpoint built from `site.url`; the sitemap skips
  the 404 page, which is `noindex`.
- Home and 404 (T8): no eyebrow labels or section numbers (the design skills ban them;
  DESIGN.md allows Geist Mono eyebrows but doesn't require them). The hero illustration is
  a hand-placed word search page in SVG, not engine output, so the page doesn't call the
  engines. The GitHub link is text only, no third-party logo.
- PDF fonts (T10): pdf-lib can't embed WOFF2, so the PDF writer needs the official Geist
  and Geist Mono TTFs (Geist repo releases, github.com/vercel/geist-font) in
  `public/fonts/` with `OFL.txt`. Web fonts stay the woff2 files in `src/assets/fonts/`.
- Dark mode (housekeeping after T8, replaces the `light-dark()` approach above): colour
  tokens in `@theme` hold the light values; a `@variant dark` block in the base layer
  overrides them, which compiles to `:root[data-theme='dark']` and, inside
  `@media (prefers-color-scheme: dark)`, `:root:not([data-theme='light'])`. The dark values
  are written once. The browser floor is now Tailwind 4's own (Safari 16.4, Chrome 111,
  Firefox 128) instead of `light-dark()`'s. AA re-checked from the CSS: all 66 text pairs
  ≥ 4.5:1 (lowest: light error on error-soft, 4.67).
- Fonts (housekeeping): the two woff2 files and the OFL text are committed in
  `src/assets/fonts/`; the Fonts API reads them from there, and the
  `@fontsource-variable/*` packages are gone. Same files, same output names in `dist/`.
- DESIGN.md: the uppercase Geist Mono section eyebrows and the `mono-eyebrow` token are
  removed, so DESIGN.md and the design skills agree. Geist Mono is for code and technical
  values only. The 404 page's "Error 404" label went with them.
- Routes: no trailing slash, `trailingSlash: 'never'` with `build.format: 'file'`
  (`/word-search-maker` → `word-search-maker.html`, which Cloudflare Pages serves at the
  slashless URL and redirects the slash form to). Chosen because the nav slugs already
  have no slash. URLs are locked once published; changing one needs a 301. At build
  time `Astro.url.pathname` ends in `.html`, so canonical URLs and the header's current
  page go through `routePath()` (`src/config/routes.ts`).
- No PRODUCT.md: CLAUDE.md, DESIGN.md and `docs/product-plan.md` hold the product context.
- Interactive tools are Preact islands (architecture, before T8b). Generators, calculators
  and the book builder are Preact components with `@preact/signals` for state, added with
  `astro add preact` (@astrojs/preact 6, Preact 11). Rules:
  - Anything that can appear inside a tool (buttons, form controls, segmented control,
    callout, progress bar, badge, card, icons) is written once as Preact `.tsx` in
    `src/components/ui/`. On static pages it renders without a client directive and ships
    no JS; inside a tool it is part of the hydrated island. No duplicate Astro versions
    (`Icon.astro` was replaced by `ui/Icon.tsx`; home and 404 CTAs use `Button`).
  - Purely static, page-level pieces stay `.astro`: layouts, Breadcrumbs, AdSlot, FAQ,
    ToolLayout, Prose.
  - Tools hydrate with `client:visible` or `client:idle` unless they must be interactive
    at once. Settings and preview can be separate islands sharing state through signals in
    a module, since ToolLayout puts them in separate slots.
- UI components (T8b):
  - ids are explicit props (Field, Checkbox, Switch, ProgressBar; radio sets derive ids
    from `name`). `useId` is not used: every Preact component rendered from an .astro file
    is its own root, so generated ids would repeat across a page.
  - Field passes id, aria-describedby (hint, then error) and aria-invalid to its control
    through Preact context. In an .astro file, a Preact component's children render as
    separate slot HTML outside that context, so Field compositions on static pages live in
    a `.tsx` component (as the style guide's `FormSpecimens.tsx` does). axe caught this.
  - "Required" is a visible word next to the label (aria-hidden; the control's `required`
    attribute informs assistive tech), not an asterisk.
  - Checkbox, radio and switch outlines use `mute` (≥ 3:1 against the surface, WCAG 1.4.11);
    text inputs keep DESIGN.md's light `border`, darkening on hover. Disabled labels use
    `faint` (WCAG exempts inactive controls); readouts beside a disabled control (Range
    output, units) stay `mute`, because axe doesn't count them as part of the control.
  - SegmentedControl: visually hidden native radios; the chosen segment is filled with ink
    via `has-checked`, so it is right before hydration and with JS off. Focus ring on the
    segment via a `focus-ring` utility.
  - Button `loading`: keeps colours and width (label kept but transparent, spinner on top),
    `aria-disabled` instead of `disabled` so focus stays, clicks ignored, and a status
    region (rendered only on buttons given a `loading` prop) announces `loadingText`.
  - ProgressBar takes `{ done, total }` from createPuzzleClient's onProgress as is; null
    means indeterminate. A polite status region repeats the count at most every
    `announceEvery` ms (default 5000), with a trailing update and an immediate one on
    completion. The fill animates with `transform: scaleX`, not width.
  - Text inputs are 16px on phones (iOS zooms on focus below that), 14px from `sm`.
    Text-style inputs default to `autocomplete="off"`; tool settings aren't personal data.
  - Icons: copied from lucide-static 1.61.0 (ISC, credited in the README), stroke 1.5 to
    match the 1px borders, rendered as inline SVG strings. No icon package or font.
  - Prose: scoped styles from tokens, 70ch, h2 = heading-md. Wide tables go in a focusable
    `.table-scroll` region (role="region", aria-label, tabindex="0") so the table scrolls,
    not the page; markdown guides will need a rehype step to add that wrapper.
  - FAQ: `answer` is trusted repo HTML, used for both the page and FAQPage JSON-LD.
  - ToolLayout: settings and actions share one column with no slot between them, and any
    `.ad-slot` inside the tool region is hidden by CSS, so the ad rules hold by
    construction. The sidebar ad sits beside the guide/related/FAQ area from 1280px, not
    beside the tool, so the preview keeps its full width.
  - /styleguide: noindex, filtered out of the sitemap and disallowed in robots.txt. Its
    one island is the ProgressBar demo (`client:visible`).
  - Tests: Preact components with @testing-library/preact in happy-dom (per file,
    `// @vitest-environment happy-dom`); Astro components with the Container API in node,
    which now loads the Preact renderer (`loadRenderers`), since Astro components render
    Preact icons.
- UI fixes (housekeeping before T9):
  - Text inputs, selects and textareas get their own border token, `input` (#8a8a8a light,
    #707070 dark: ≥ 3.3:1 on canvas and surface, WCAG 1.4.11), darkening on hover to
    `input-hover` (#4d4d4d / #a1a1a1). `border` stays the decorative card and button edge;
    disabled controls fall back to it.
  - Dark soft status grounds are 10% tints of the status colour over the dark surface
    (#17241b, #282013, #29191a, #182029) instead of saturated fills. Callouts add a 1px
    outline in the tone at 35%; icon and title keep the full colour. All status text,
    body and ink pairs stay ≥ 4.5:1 (lowest: light error on error-soft, 4.67).
  - Indeterminate ProgressBar: 45° grey (`mute`) stripes over the whole track, moving sideways
    (`progress-stripes` utility + `animate-progress-stripes`). Under reduced motion they
    stand still, so a still frame still reads as busy.
  - ToolLayout action bar: every action is a default-size (40px) pill, primary first, the
    rest secondary; no large buttons inside tools. The actions slot is optional and only
    renders when filled (calculators keep Copy result with the result).
  - /styleguide is no longer disallowed in robots.txt (crawlers must fetch it to see its
    noindex); it stays noindex and out of the sitemap. Supersedes the T8b note above.
- T9 split: T9 is the spine width calculator, built end to end as the template for every
  tool page; T9b the cover size calculator (with a cover layout diagram); T9c the margin
  and gutter calculator, a page count planner and the /kdp-calculators hub.
- Spine calculator (T9):
  - Slug `/kdp-spine-calculator`. The keyword map has no spine page (it files the spine
    keywords, all under 100 searches, under `/kdp-cover-calculator`), so the slug follows
    its lead spine keyword, "kdp spine calculator"; the title targets "KDP spine width
    calculator". Calculator slugs live in `kdpCalculators` (nav.ts): cover
    `/kdp-cover-calculator`, margins `/kdp-trim-sizes#margins` (both from the keyword map).
  - Tool copy is a content collection, `toolGuides` (`src/content/tool-guides/*.mdx`, glob
    loader). Frontmatter: title, metaTitle, description (≤ 160), intro, faq, reviewed. The
    schema runs every string through `fillKdpValues`, so `{spineTextMinPages}` tokens in
    frontmatter become KDP values and an unknown token fails the build. MDX bodies import
    `KDP_VALUES` and functions from `@lib/kdp`. `KDP_VALUES` (`src/lib/kdp/copy.ts`) holds
    display strings derived from the data tables, never typed values.
  - MDX via @astrojs/mdx with Astro 7's default processor, Sätteri, configured explicitly
    (`@astrojs/markdown-satteri`) to add one hast plugin: `tableScroll` wraps every table in
    Prose's focusable `.table-scroll` region, named after the nearest heading before it.
    Sätteri instead of unified: no remark/rehype dependencies, and its `wrapNode` does
    the job in a few lines.
  - Two islands (settings, result), both `client:load`, sharing signals in `state.ts`.
    The URL is read once after hydration (SSR renders the defaults) and written with
    replaceState only after the visitor changes something. Unknown or invalid parameters
    fall back to defaults one by one; a whole page count outside KDP's limits is kept so
    its error shows. Errors wait for a 600 ms pause, a blur or a change to another setting,
    and the result panel keeps the last valid result meanwhile.
  - Results: width in the chosen unit (inches to 4 decimals, mm to 2), the other unit and
    pixels at `COVER.minImageDpi` (300). Spine text allowed from `COVER.spineTextMinPages`
    with the width left after `spineTextClearance` on each side. Odd counts are rounded up
    to even before the width is computed (as KDP prints them). The live region is a
    separate sr-only status with a one-line summary, so the whole panel isn't re-read.
  - Build-time table: the KDP minimum, the counts either side of the spine text minimum,
    round counts to 700, and the highest cream and white maximums over all trims; white
    and cream, inches and mm. A test checks every row against `spineWidth()`.
  - No calculator uses ToolLayout's actions slot; Copy result sits with the result.
  - JSON-LD: WebApplication (`isAccessibleForFree`, Offer price 0), plus BreadcrumbList and
    FAQPage from the existing components. The breadcrumb links to /kdp-calculators (T9c).
  - Guide copy is unreviewed (`reviewed: false`); the owner edits it before AdSense.
