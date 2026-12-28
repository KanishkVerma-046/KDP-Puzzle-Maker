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
- No PRODUCT.md: CLAUDE.md, DESIGN.md and `private/product-plan.md` hold the product context.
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
- Owner decisions after T9:
  - Spine slug stays `/kdp-spine-calculator`.
  - Margins follow the keyword map: the margin and gutter calculator is an island in the
    #margins section of the trim sizes guide (`/kdp-trim-sizes`), not a page of its own.
    `trimSizesGuide` in nav.ts holds that URL; the margin link is derived from it.
  - Copy result stays next to the result on calculators.
  - T9c is the `/kdp-trim-sizes` guide with the embedded margin and gutter calculator, the
    page count planner (where the keyword map says; it lists no slug, so one is proposed in
    T9c's report) and the `/kdp-calculators` hub.
- Spine page result (T9b): the "Spine text" bar is gone. It wasn't to scale and its
  segments had no labels; drawn to scale, a 0.0625" clearance on a thin spine is too narrow
  to label at 375px. In its place a link opens the cover calculator with the same settings,
  where the spine sits on the full cover diagram, to scale.
- KDP rules re-checked on 2026-10-26 (`VERIFIED_ON`): the margins, print options, cover and
  submission pages match `data.ts`. Barcode: the low-content page gives KDP's box as
  2" × 1.2", lower right of the back cover (the paperback cover page gives no size). No
  paperback page gives its offset from the trim or spine (the hardcover page's 0.76" and
  0.25" are hardcover rules), so `BARCODE` and `coverSize().barcode` hold the size and
  corner only. The diagram draws the box at the corner of the back safe zone and says KDP's
  template shows the exact spot. `COVER` gains the file size limits (650 MB, 40 MB
  recommended); `COVER_TEMPLATE_URL` is KDP's cover calculator and template generator.
- Cover calculator (T9b):
  - Slug `/kdp-cover-calculator` (keyword map); H1 "KDP cover size calculator", meta title
    leads with "KDP cover calculator".
  - Shared code: `src/lib/tools/book.ts` (settings, URL parse and serialize with a parameter
    order per tool, `checkBook` page validation, `formatWidth`, `otherUnit`);
    `src/components/tools/shared/` (`createBookState`, the signals, timing and URL sync both
    calculators use; `BookFields`, the four fields, placed in each tool's own order); and
    `CopyButton` in `src/components/ui`. The spine calculator keeps its exports and tests.
  - URL `?trim=6x9&pages=120&paper=white` (+ `&units=mm`); the spine URL keeps its order.
  - Pixels at 300 DPI are rounded up (`coverPixels`, after rounding to 6 decimals so float
    noise can't add a pixel): a canvas is whole pixels and must not be smaller than the cover.
    The spine calculator keeps its rounded pixel width.
  - Diagram: geometry is pure (`src/lib/tools/cover-diagram.ts`, tested against
    `coverSize()`); `CoverDiagram` renders it. Two label layouts, each with its own viewBox
    width (compact 320, full 640, which adds the panel widths), switched by a container
    query at 34rem, so labels render about 11.5–15px at any width. Ink-on-white linework
    from theme tokens: hatched bleed, solid trim line, muted fold lines, dashed safe zones,
    a filled spine text area and a barcode box with bars; a text legend names every mark.
    `role="img"` with a title and a description that states every number it shows.
  - `.not-prose` in Prose drops list styles inside components such as the legend.
  - Build-time content: a static example diagram (8.5 × 11, 100 pages, cream) and a table
    of 8.5 × 11, 8 × 10, 6 × 9 and 5 × 8 at 50–200 pages; the cover height sits under each
    trim and the cells hold the width, so the table fits a 375px screen.
  - "Canva" appears in the result's pixel note and the guide although DESIGN.md keeps
    third-party brand names out of the UI: the owner asked for a note for Canva users. It is
    a plain mention, no logo or styling.
- Owner decisions after T9b:
  - Brand names: factual mentions of third-party tools (e.g. Canva) are fine in guide copy
    and helper notes. Never third-party logos, and never worded as an endorsement or
    partnership. DESIGN.md and CLAUDE.md say this; supersedes the T9b Canva note above.
  - Page count planner: no standalone page. It is an island in the /kdp-calculators hub
    ("KDP page count calculator" searches are mostly word-count estimates for novels).
  - T9c split: T9c is GuideLayout and the /kdp-trim-sizes guide with the embedded margin
    and gutter calculator; T9d (new) is the /kdp-calculators hub with the page count planner.
- GuideLayout (T9c):
  - Guides are a content collection, `guides` (`src/content/guides/*.mdx`): the tool-guide
    frontmatter (title, metaTitle, description, intro, faq, reviewed) plus `published`,
    `updated` and `related` (hrefs from nav.ts, checked by `navLink()` at build time). FAQ
    is optional. A page passes the entry and its breadcrumbs; GuideLayout renders the rest.
  - Order: breadcrumbs, H1, intro, "Last updated", contents, prose, related, FAQ. Contents
    list the MDX's H2s plus the related and FAQ sections. Below 1280px they are a closed
    <details>; from 1280px a sticky list in the sidebar. The sidebar ad sits at the foot of
    the sidebar column, after the contents' sticky area ends, so the sticky contents never
    scroll over it (an ad sliding under them would be hidden). No scrollspy: guides stay
    script-free outside tools.
  - Fixed anchors: a hast plugin, `headingAnchor`, turns a trailing `{#id}` (escaped
    `\{#id}` in MDX) into the heading's id before Astro's heading ids run, so
    `/kdp-trim-sizes#margins` survives copy edits and the contents use the same id.
  - EmbeddedTool: a framed card (h3 title) in the prose holding one island with settings
    and result together, so nothing can sit between them; it hides any `.ad-slot` inside.
    In-article ads go in the MDX between sections, directly before an h2.
  - JSON-LD: Article (headline, description, dates, author and publisher from site.ts,
    CC BY 4.0 licence); BreadcrumbList and FAQPage from their components. BaseLayout's new
    `article` prop sets og:type article with published and modified times. `site.author`
    is a placeholder Organization until the brand is chosen.
  - Prose: h2/h3 get scroll-margin-top; in-article ads get 40px either side; the last row's
    bottom border is dropped only in the last tbody (it was dropped in every tbody, and only
    on td, which left stray lines under row headers and broke group separators).
- Margin and gutter calculator (T9c):
  - One island, `MarginCalculator`, `client:visible` with a 400px root margin: it sits
    mid-guide, so no JS loads until the reader nears it (26 KB gzip once loaded).
  - URL parameters carry a `margin-` prefix (`margin-trim`, `margin-pages`, `margin-bleed=on`,
    `margin-profile=minimum`, `margin-units=mm`) and the writer keeps the page's other
    parameters and the hash.
  - There is no paper setting, so the page count is checked against `pageRangeFor(trim)`:
    the lowest minimum and highest maximum over every ink and paper for that trim, with a
    hint saying the exact limit depends on the paper. Odd counts round up to even first.
  - Results: both profiles side by side (chosen column shaded, plus a check and the word
    "Selected"), the live area with where it starts on right-hand and left-hand pages, the
    gutter band and where it next grows (`nextGutterBand`; at the chosen profile's gutter;
    none when the trim's maximum is below the next band), the PDF page size, Copy result.
  - Spread diagram: geometry in `src/lib/tools/spread-diagram.ts`, tested against
    `contentBox()`; left-hand page then right-hand page from their own PDF origins, shaded
    gutters at the fold, dashed live areas, hatched bleed on the outside edges. Compact
    (320) and full (640) viewBoxes switched by container query, as on the cover diagram;
    height capped so square trims don't fill the screen.
  - Shared state: `createCalculatorState` (settings as one signal, outcome, typing pause,
    announcement, URL sync with `parse`/`search(settings, current)`); `createBookState` is
    now a thin wrapper with the same API. `TrimField`, `UnitsField` and the new
    `PageCountField` take only the signals they use.
  - New calculator copy uses curly apostrophes; the spine and cover calculators still use
    straight ones in their TSX strings (follow-up, not changed here).
- KDP rules (T9c): `gutterBand`, `nextGutterBand` and `pageRangeFor` added. Large trims cost
  more to print: the margins page says they "have different printing costs", and the
  printing cost page (`SOURCES.printingCost`, checked 2026-10-26) prices them higher for
  black ink both below and above 110 pages. The guide says that and no prices; none are
  stored. A "new trim size means a new edition" FAQ was dropped: no KDP page confirmed it.
- Fixes after T9c:
  - Guide sidebar: the sidebar ad now sits at the top of the sidebar, above the contents,
    and is never sticky; the contents below it turn sticky once the ad has scrolled out of
    view. Supersedes "the sidebar ad sits at the foot of the sidebar column" above.
  - Margin calculator wording: gutter sentences always name KDP's minimum first and the
    recommended value in brackets ("At 151 pages KDP’s minimum gutter becomes 0.5 in
    (recommended: 0.625 in)."), whichever profile is chosen; the copied summary labels the
    recommended margins as "KDP’s minimum plus an allowance", and the guide says the
    recommended profile is the calculator's own, not a KDP rule.
  - Curly apostrophes everywhere in UI copy (spine and cover calculators, guides, style
    guide, `book.ts` messages). `src/components/curly-quotes.test.ts` scans components,
    content, layouts, pages and `src/lib/tools` and fails on a straight apostrophe inside a
    word, after stripping comments, imports, `<style>`/`<script>` and MDX code. String and
    attribute delimiters never sit between two letters, so they aren't matched; visible
    attribute text (hint, title) is copy and is checked.
  - AdSlot renders a plain div with its visible "Advertisement" label, not an
    `<aside aria-label="Advertisement">`: the trim sizes guide's two in-article slots made
    duplicate landmarks (axe landmark-unique, found in dev where placeholders render).
- Page count planner and calculators hub (T9d):
  - Plan logic is `planBook()` in `src/lib/book/plan.ts` (pure, no DOM), documented in
    `docs/book.md`: fixed order (title on page 1, copyright on 2, belongs-to, one how-to-play
    page per type in order of first use, puzzle sections, solutions in section order, an
    even-count blank last). Each section's solutions start on a new page, with no blanks
    between them; front matter never gets blanks. `startOnRight` adds a blank before a puzzle
    section, or the first solutions page, that would start on an even page. Limits go through
    `normalizePageCount`; its message (with the limits) becomes the issue, and the spine width
    is null while there is one. Impossible input throws. No "too many blanks" threshold: the
    count is shown with a plain note. The book builder (T14) must produce the same pages and
    prove it in a test (CLAUDE.md).
  - Tool logic in `src/lib/tools/planner.ts`. URL: one compact parameter for the sections,
    `plan-sections=w50-2-6.s50-4-9.m20-1-4` (type letter + count, puzzles per page, solutions
    per page; dot-separated), plus `plan-trim`, `plan-paper` and, only when not the default,
    `plan-front` (letters of the pages that are on, `tcbh`, or `none`), `plan-right=off`,
    `plan-units=mm`. Invalid tokens are dropped and invalid values fall back one by one; a
    count of up to 4 digits is kept so its error shows. Up to 6 sections, up to 999 puzzles per
    section (not KDP rules; the page limits catch a book that is too long). Defaults: one
    section of 100 word searches, 1 per page, 6 solutions per page; title, copyright and
    how-to-play on; 8.5 × 11 in, white paper; start on right on. A new section takes the first
    unused type (6 solutions per page, 4 for mazes) and 50 puzzles.
  - Island `PagePlanner` (one island, `client:visible`, 400px root margin) in an
    EmbeddedTool on the hub. Sections are an ordered list with Move up, Move down and Remove
    icon buttons (no drag); a polite status announces list changes and focus follows the
    change (the pressed button, or the other move button at either end; the row that took a
    removed row's place; a new row's type). The focus target is read during render and the
    effect depends on it: reading it inside the effect let an earlier render's effect run
    against the old DOM in Chrome after a count was edited, and focus was lost (happy-dom
    doesn't reproduce it; the browser QA does). Removing a section has no undo (three fields,
    announced). KDP limit problems keep the plan visible with a warning and hide the links
    to the spine and cover calculators; count errors replace it, after the typing pause.
  - Hub: `/kdp-calculators` uses GuideLayout with a `hubs` collection (same schema as guides,
    so /guides lists guides only) and passes its own JSON-LD (ItemList of the four
    calculators, WebApplication for the planner) in place of Article: the smallest change
    that lets the layout serve a page that isn't an article. Breadcrumb: Home › KDP
    calculators. The page count planner joins `kdpCalculators` (last, so existing
    destructuring keeps working) at `/kdp-calculators#page-count-planner`. The book builder
    card has no link and says "Coming soon" (`RelatedTools` `pending`); related links
    elsewhere still point to /book-builder until T16. A build-time table (`PlanExample`,
    50 word searches, 50 sudoku and 20 mazes on 8.5 × 11 in) is the no-JS fallback.
  - `/guides`: generated from the guides collection, newest update first (title as tie
    break); CollectionPage + ItemList JSON-LD and breadcrumbs. Noindex, and left out of the
    sitemap, while there are fewer than 3 guides (`src/config/sitemap.ts`; astro.config counts
    the MDX files because the sitemap filter runs before collections load).
  - Prose: link and list styles skip `.not-prose` and everything inside it. They were
    unlayered, so they beat utilities: a button written as a link inside an embedded tool
    would have turned blue and underlined, and a `ul.not-prose` kept its bullets.
  - `book.ts` exports `paperParam`/`paperFromParam` for the short paper names in URLs.
- Route status (housekeeping after T9d): every `NavLink` has `status: 'live' | 'planned'`.
  The header, footer and 404 page show live routes only (the puzzle makers menu and a
  footer group disappear while empty); `RelatedTools` derives "Coming soon" from the status
  (its `pending` prop is gone), so tool pages' book builder card no longer links to a 404.
  Body copy (home hero, guides) may still link to planned routes.
- Link checker (`scripts/check-links.mjs`, `npm run check:links`, CI after build): crawls
  every HTML page in `dist/`; checks `href`/`src` attributes outside script bodies that
  point at the site (relative, root-relative, or `site.url` such as canonicals) resolve to
  a file, page or `#id`; fails on trailing slashes. Links to planned routes are warnings,
  as is a planned route whose page exists (time to flip it). It imports `nav.ts` through
  Node's type stripping, so `nav.ts` must stay import-free.
- Planner limits are one constant, `PLANNER_LIMITS` (`sections` 6, `puzzlesPerSection`
  999), expected to grow with Phase 2 puzzle types.
- PDF fonts (T10, replaces the T10 entry above): static TTFs in `src/assets/fonts-pdf/`
  with each family's `OFL.txt` beside its files; `public/fonts/` is gone. Geist Regular,
  Medium and SemiBold from the official release zip
  https://github.com/vercel/geist-font/releases/download/v1.8.2/geist-font-v1.8.2.zip
  (`Geist/ttf/`, font version 1.802). Atkinson Hyperlegible Regular and Bold from
  https://github.com/googlefonts/atkinson-hyperlegible at commit
  1cb311624b2ddf88e9e37873999d165a8cd28b46 (`fonts/ttf/`, font version 1.006; the original
  family, not "Next"). Static, not variable: fontkit doesn't handle variable fonts
  reliably (tested: no variation axes). pdf-lib 1.17.1 with @pdf-lib/fontkit 1.1.1, fonts
  subset on embed; every PDF_CHARSET glyph is tested outline for outline after subsetting.
  The app fetches the files only when a PDF is being made (T11/T15), never on page load.
- PDF guards (T10) throw in every build, not only in development and tests: a line, shade
  or size KDP rejects is a renderer bug, and a loud failure beats a file KDP bounces. Fills
  are limited to `SHADES` (black, 60%, 30%, 15%); 15% rather than 10% for the lightest so
  press variation can't take it under KDP's minimum.
- Word search answer key (T10): capsule outlines, not a grey fill (reasons and radius in
  docs/engines.md).
- PDF determinism (T10): fixed subset tags (`GEISTR+Geist-Regular`) instead of pdf-lib's
  random name suffix; creation and modification dates injectable.
- T10 review (owner, confirmed): answer keys use outlines, not grey fills (overlapping
  fills merge into one blob where words cross; outlines stay separate, and a tint depends
  on press variation). 8 pt minimum grid letters (16 pt large print), 15% lightest grey,
  Atkinson Hyperlegible 1.006, heading on top with content centred below.
- Guards throw in production too, with two rules: (a) every renderer has a fit check
  (`fitWordSearch`, `fitSudoku`, `fitMaze`, `fitAnswerThumbnail`) that the UI calls before
  generating, so combinations that can't fit are never offered; (b) the UI (T11–T16)
  turns any guard error into a plain-English message naming the puzzle and what to
  change, and logs the seed so the bug can be reproduced.
- Grey-marks rule (T10b): every answer mark (word search capsules, filled-in sudoku
  digits, maze paths) is drawn in the 60% shade (`ANSWER_SHADE`); puzzle content is black.
  Letters and digits read first, marks second. Found word search letters are semibold
  black; sudoku givens bold black. The harness fails anything else.
- Diagonal capsules (T10b): radius 0.30 × cell (orthogonal 0.36). Parallel diagonal
  neighbours' centre lines are only √2/2 cell apart, so any two outlines leave a pair of
  grey edges in the gap; 0.30 keeps them apart (gap 0.107 cell less the stroke) and
  clear of the letters. Tried 0.27 and 0.25: the doubled edges stay and the outlines start
  clipping letter corners (E, A, B), so they were rejected. At 0.36 they overlapped.
- Maze solution path (T10b): solid, not dashed. At full size a dash pattern breaks at
  every turn and its gaps read like openings; in a thumbnail (cells ~4 pt) dashes shrink
  to specks that blend with wall stubs. A solid 60% grey line, round caps and joins,
  0.25 × cell wide (0.75–6 pt), stays continuous and distinct from the black walls.
- Maze presets settled (T10b): `minCellSizeIn` per preset (easy 0.4 in, medium and hard
  0.15 in); hard resized from 29–50 × 37–65 to 19–45 × 29–56, since its old minimum fit
  neither 6 × 9 nor 5 × 8 and its maximum fit no common trim. Easy and medium already fit.
  Table and rule in docs/engines.md; the builder takes the largest size `fitMaze` allows.
- Large print 16 pt (T10b) is our rule, not KDP's: KDP's help pages only set the 7 pt
  minimum (searched 2026-10-28). So it lives in `src/lib/pdf` (`LARGE_PRINT_MIN_FONT_PT`),
  not `src/lib/kdp`. Large-print word bank 18 pt, shrinking to 16, never smaller.
- Font metrics table (T10b): fit checks must run in the UI before any font is fetched,
  so layout measures with a generated table (`scripts/gen-font-metrics.mjs`) instead of
  the embedded fonts. Text is laid out with `tnum` on (sudoku digits and numbers share one
  width) and `liga` off (character-by-character measuring matches the drawing exactly).
- fontkit import (T10b bug, found by the worker check): `import * as fontkit` works in
  Node (CJS interop) but not in the browser, where fontkit's ESM build exports only
  `default`: `createDocument` threw "(void 0) is not a function" in the worker.
  `unwrapFontkit` takes `default` when present; a test loads the ESM build.
- Thumbnails (T10b, owner to confirm): letters and digits may go down to KDP's 7 pt
  floor on solutions pages (puzzle pages keep 8 pt); 9 pt gaps between cells. That lets
  15 × 15 word search solutions fit 4 per 6 × 9 page even at 151–300 pages (7.04 pt), and
  9 sudoku fit a 5 × 8 page. Word search never fits 9 per page on 5 × 8.
- Maze markers grow with the minimum cell (T10b): 10 pt labels and 14 pt arrows looked
  tiny beside 0.5 in kids' cells, so markers scale by minCell / 20 pt up to 1.5× (kids:
  14.4 pt). They depend only on the options, so fit checks still match the drawing.
- Renderer API (T10b): one shape for all three types: `mode: 'puzzle' | 'answer'`
  (word search's `showAnswers` is gone), `puzzleHeading` (was `wordSearchHeading`).
  Printables default `creationDate` to now like `createDocument`; pass a fixed date for
  byte-identical files. Letter and A4 sizes and the 0.5 in home margin live in
  `printable.ts` (not KDP rules).
- Owner decisions after T10b:
  - 7 pt thumbnail minimum accepted (solutions pages; puzzle pages keep 8 pt). The book
    builder (T16) offers only the solutions-per-page values `fitAnswerThumbnail` accepts
    for the chosen trim, grid size and page count.
  - 16 pt large print is our own standard, kept in `src/lib/pdf` (`LARGE_PRINT_MIN_FONT_PT`),
    not `src/lib/kdp`. Site copy calls it "our large-print standard", never a KDP rule.
  - Renderer API rename (`mode: 'puzzle' | 'answer'`, `puzzleHeading`) accepted.
  - Backlog, after launch: shrink the PDF chunk, mainly fontkit (~341 KB gzipped). Not now.
- Word search answer style (Part 1 before T11): `answerStyle: 'capsule' | 'line'` on pages,
  thumbnails and printables, for the owner to compare. 'line' is one round-capped 60% grey
  line through the letter centres, 0.15 × cell (≥ 1 pt), 0.2 cell past each end, under
  the semibold letters. Widths 0.12, 0.15 and 0.18 were rendered: 0.12 looked faint in
  thumbnails, 0.18 started to hide letters on full pages. Capsule stays the default
  until the owner chooses.
- Word search maker (T11):
  - Slug `/word-search-maker` (keyword map: "word search maker", over 10,000 searches,
    rated Hard; long tail "with answer key", "printable", "for kids", "for teachers").
    "word search generator" is not in the map; the copy uses "maker" and "generator" as
    synonyms. Large-print keywords belong to the planned `/large-print-word-search` page; this
    page explains the large-print option and our 16 pt standard.
  - Three islands (settings, actions, preview), all `client:load`, sharing signals in
    `src/components/tools/wordsearch/state.ts`. State changes only after all three have
    mounted (fallback 3 s): an island hydrating after a change kept the server-rendered DOM
    (a radio's `checked` stayed on "medium" with `level=hard` in the URL), found by the
    browser QA.
  - The preview is the printed page as SVG, from the same layout as the PDF
    (`wordSearchPage` in `src/lib/tools/wordsearch-page.ts`: printableLayout + fitWordSearch +
    answerMarks, y flipped). A test compares it with the PDF writer's recorded drawing text
    for text, font, size and x position. On screen every font is Geist: Atkinson would mean
    fetching a TTF on page view, which the TTF rule forbids; letters and positions are
    still the PDF's. Paper colours are tokens (`paper`, `paper-ink`, `paper-mark` = 60% ink)
    that stay white in dark mode, like printed paper.
  - The page's first puzzle is made at build time for the default settings with
    `runJobNow` (same `runJob` as the worker), rendered by the preview island's SSR: the
    no-JS sample and the first view, so no worker starts on page load. Default seed 2026.
  - The visible seed is the job seed; the puzzle is seeded `deriveSeed(seed, 'puzzle')`
    like a book item, so a puzzle can later move into a book with its seed.
  - Regeneration: debounced 300 ms, only when the job changes (words, size, directions,
    filler, seed); layout settings (title, page size, large print, credit, answer page)
    re-lay the existing puzzle instantly. A new request aborts the running one.
  - Grid size range: `gridLimit` (largest square both pages fit with this title and word
    bank, capped at 25) from the PDF fit check; the size is clamped when the limit drops,
    and page sizes that can't hold 10 × 10 with the current words are disabled. Changing the
    level moves the size into the preset's range.
  - Words: one per line; errors (characters, too short, duplicates, strict blocklist, too
    long for the grid) wait for a 600 ms typing pause or blur. Grid-only blocklist words
    (ASS, …) are allowed in a visitor's list (the engine allows them inside one placement),
    but not in our word lists. Words that don't fit are listed with "larger grid, fewer
    words, or New puzzle". Typing makes the words the visitor's own (theme cleared); picking
    a theme over typed words asks inline first ("Replace words" / "Keep my words"), not
    with `confirm()`.
  - URL: `title`, `theme`, `level`, `dirs` and `filler` (only when they differ from the
    level's preset), `size`, `lp=on`, `page`, `answers=off`, `credit=on|off`, `seed`. Words
    never go in the URL; custom words and title are a localStorage draft, restored for
    `theme=` or a bare URL. Without a `page` parameter, `navigator.language` en-US gets
    Letter, everything else A4.
  - PDF: its own worker (docs/engines.md), prefetched on the first focus, pointer or input
    in the settings or actions; Download shows an indeterminate bar ("Loading the PDF
    maker") only if it hasn't loaded. File name from the title (`animals-word-search.pdf`).
    Answer style `MAKER_ANSWER_STYLE` (capsule until the owner chooses).
  - Print: the pages are rendered once more in `body > .print-pages` (PrintPages portal);
    print CSS hides every other body child and sets `@page` to the page size with no
    margin (each SVG page already holds its margins). Browsers that ignore `@page size`
    (Firefox) print on the visitor's paper; the UI says Download PDF is the exact file.
  - Errors: `toolError` (shared) maps worker and PDF errors to a title and a fix; seed logged
    once per failure (console.warn for settings problems, console.error for bugs).
  - Word lists: `data/wordlists/<id>.json`, validated at build time
    (`src/lib/wordlists/catalog.ts`, imported only by pages), loaded one list at a time in
    islands (lazy glob in `load.ts`, `WORD_LIST_IDS` from the glob keys). Six starter lists,
    `reviewed: false`; "Sunflower" became "Sprinkler" in Garden (it contains Flower).
- Housekeeping after T11:
  - Answer style: 'line' is the default (`DEFAULT_ANSWER_STYLE` in `src/lib/pdf/wordsearch.ts`,
    used by pages, thumbnails, printables and `answerMarks`; `MAKER_ANSWER_STYLE` = 'line').
    Owner's choice after comparing both. 'capsule' stays available as an option; its tests
    now ask for it explicitly. Pre-launch, so no output version applies (PDF styling only).
  - Large-print preview font: Atkinson Hyperlegible Regular and Bold as latin-subset woff2
    (Google Fonts' latin range, ~16 KB each), converted from the PDF TTFs with fontTools
    `pyftsubset --flavor=woff2` (OFL allows it; no Reserved Font Name), in
    `src/assets/fonts/atkinson-hyperlegible/` with OFL.txt. `loadPreviewFont()`
    (`src/components/generator/preview-font.ts`) fetches them with the FontFace API the first
    time large print is on and adds each face to `document.fonts` only once loaded, under
    our own family name (`KPM Atkinson Hyperlegible`, so a locally installed Atkinson of
    another version never stands in). Until then the SVG falls back to Geist; SVG text sits
    at fixed positions, so the swap moves nothing. Replaces the T11 "every font is Geist on
    screen" rule.
  - "Skip to download" (`SkipToDownload`, shared): first in each generator's settings island,
    hidden until focused, then shown over the panel's top corner (absolute, the settings
    section is `relative`), so focusing it doesn't move the layout. It focuses Download PDF,
    or the actions group (`tabindex=-1`) when the button is disabled.
  - Page bundle (/word-search-maker): 56.3 KB gzipped before, 48.6 KB after. The puzzles
    barrel was in the page: `@lib/puzzles` re-exports every engine and top-level
    `Object.freeze` calls kept the sudoku and maze generators, the RNG and the word search
    generator in a 9.4 KB (gz) chunk. Page code now imports engine values from leaf modules
    (`wordsearch/presets`, `directions`, `normalize`, `blocklist`, new `limits` for the grid
    sizes, `maze/segments`); `src/lib/engine-imports.test.ts` fails on a value import of a
    barrel, generator, solver, rater or the RNG from components, tools, pdf, wordlists, kdp,
    book or config. What remains (gz): shared state chunk 19.2 KB (PDF fit checks and
    font-metrics table, tool logic, worker clients and protocol, word normalising), Preact
    4.7, signals 4.3, the three islands 8.2, KDP data 2.8, UI kit ~7.
  - The preview island stays `client:load`. `start()` waits for all three islands (3 s
    fallback); a `client:visible` preview below the fold on phones would delay URL restore
    by 3 s and then hydrate over changed state (the T11 mismatch). It would save only its
    own 3.8 KB, since state, Preact and signals load for the settings anyway.
  - Impeccable updated to v4.8.0 (`npx impeccable@4.8.0 update`). Its per-machine engine
    binary (`scripts/bin/`, 20 MB, verified against `engine-checksums.txt`) and `.codex/`
    hook config are gitignored; its Claude hooks live in the gitignored
    `.claude/settings.local.json`.
  - Backlog: T18, themed and preset printables (large print, holiday word searches, hard
    sudoku), with the keyword map's large-print keywords.
- Sudoku maker (T12):
  - Slug `/sudoku-generator` (keyword map: "sudoku generator", rated Easy; lead "free sudoku
    generator for commercial use"; long tail "printable", "pdf", "with answers"). "sudoku
    printable" (12,200/month) belongs to the planned `/printable-sudoku` page, so this page
    uses "printable sudoku" in copy without targeting it. "How difficulty ratings work in
    sudoku" isn't in nav.ts, so the guide doesn't link it.
  - Multiple puzzles per page (`sudoku-sheet.ts`): 1, 2, 4 or 6. The PrintableInput for
    sudoku takes `results` (was `result`). One puzzle is unchanged. Several: page heading,
    then each puzzle by `fitSudoku({ compact: true })` (a "Puzzle N" label, grid right under
    it) in `thumbnailBoxes` cells with a wider gap; the answer page uses the answer
    thumbnails for any count above 1 ("labelled to match": "Puzzle N" on both pages). A
    single puzzle keeps its full-size answer page, as before (a lone thumbnail would waste
    the page). The block is centred vertically below the heading.
  - Seeds: puzzle N is job item `puzzle-N`, seeded `deriveSeed(seed, 'puzzle-N')`, so the
    first puzzles of a 6-sheet are the puzzles of the 2-sheet with the same seed.
  - The shared runner now takes `items` (word search passes one) and caches finished
    puzzles by seed and item (120 kept): fewer per page or an earlier seed shows at once,
    more per page makes only the missing ones. `slow` turns on after 300 ms of a run, and the
    preview then shows the ProgressBar ("n of 6 puzzles") with Stop; Stop keeps the last
    finished sheet and offers "Make the puzzles". Real runs measured 0.1–0.4 s for six
    expert puzzles, so the bar rarely shows; the browser QA forces it with a worker that
    waits 400 ms per item. A settings change cancels the run in progress (as in T11).
  - Island start-up (`createIslandStart`, generator/islands.ts) and the Atkinson
    `previewFontFamily` are shared; FONT_WEIGHTS moved to `src/lib/tools/page-fonts.ts`;
    seed parsing, page sizes and `slugify` to `src/lib/tools/generator.ts`.
  - Technique table: `SUDOKU_TECHNIQUES` and `DIFFICULTIES` moved to the leaf module
    `sudoku/bands.ts` (techniques.ts joins them with the solving functions), so the page
    can name techniques without the solver. No output change (golden tests pass).
  - Settings: title (default "Sudoku"), difficulty (radio list; each level's line is built
    from the bands: "Needs at least one naked triple, hidden triple, X-wing, skyscraper or
    2-string kite."), puzzles per page (segmented control; counts the fit check refuses
    for both pages are disabled, with a note naming the page and large print), page size
    (sizes that can't hold even one puzzle disabled), large print, answer page, credit,
    seed with "New puzzles". Default 1 per page, medium, seed 2026, Letter (A4 outside
    en-US). URL: `title`, `level`, `per`, `lp=on`, `page`, `answers=off`, `credit`, `seed`.
  - Difficulty label and file name come from the puzzles shown (not the settings), so a
    download after Stop matches its preview: `hard-sudoku.pdf`, `class-4b-hard-sudoku.pdf`.
  - Under the preview: each puzzle's level, clues, hardest step and techniques used,
    easiest first, in plain names (`TECHNIQUE_NAMES`); a `<details>` for several puzzles.
    "Puzzle as text": 9 spaced rows per grid, dots for blanks, rows read as "blank".
  - Guide table (`LevelTable.astro`): techniques per band from the rater, and clue
    ranges measured at build time from 24 fixed seeds per level (adds ~2 s to the build).
  - Bundles (gz): /sudoku-generator page scripts 46.8 KB; /word-search-maker 51.3 KB (was
    48.6: both now share a 15.6 KB generator chunk holding the fit checks, the sheet and
    thumbnail layout, the runner and the worker clients). Puzzle worker 10.6 KB, PDF worker
    507.8 KB (pdf-lib and fontkit; the backlog item after launch).
- Housekeeping after T12:
  - Answer pages: a single puzzle keeps its full-size answer page (word search, sudoku,
    maze). A multi-up sheet's answer page mirrors the puzzle page: same cells, grid sizes
    and positions, drawn in answer mode (`src/lib/pdf/sheet.ts`, shared by sudoku now and
    mazes in T13). Replaces T12's answer thumbnails on sheets; thumbnails stay for the book
    builder's solutions section (T15). The "Puzzle N" labels are now the same font and size
    on both pages (they were 12 pt semibold over puzzles, 9 pt medium over thumbnails).
  - One puzzle per page stays every maker's default; T18 presets may choose another.
  - Preview credit line: its fill was already black; the red and blue were Windows'
    sub-pixel (ClearType) text smoothing on 8 pt SVG text. Paper SVGs get CSS
    `grayscale` on screen (off in print, where a filter can rasterize the page), which
    matches the PDF's DeviceGray; `will-change: transform` also worked but relies on a
    compositing side effect. Page models now carry each text item's PDF shade
    (`shade`), the SVGs colour from it (`paperFill`), and tests compare it, and the
    baseline, with the PDF's recorded drawing.
  - Skip links: the "Skip to content" pill in the phone screenshots was the site-wide skip
    link, not focused: it was hidden only by sliding 4 rem above the viewport, and a
    full-element screenshot (rendered beyond the viewport) drew it over the settings. It
    is now also transparent and click-through until focused, like "Skip to download".
    Each shows only while it has focus, so the two never show together (browser-checked).
  - Impeccable's per-edit hook (PostToolUse on Edit/Write) removed from the gitignored
    `.claude/settings.local.json`: about 45 words per clean UI edit and about 1.3 KB of
    triage text per finding (up to 8,000 characters). The detector stays a manual step in
    UI tasks. Its SessionStart hook (silent) and Stop deep pass stay; the Stop pass only
    scans files the per-edit hook marked, so it is now normally silent too.
- Maze maker (T13):
  - Slug `/maze-generator` (keyword map: "maze generator", rated Hard; lead "free maze
    generator for commercial use"; long tail "for kids", "printable", "random"). The map has
    no "printable maze maker" or "maze book generator" rows; "printable mazes for kids"
    belongs to the planned `/printable-mazes` page, so this page doesn't target it.
  - Settings: title (default "Maze"), audience (Kids / Adults: `MAZE_MIN_CELL_IN`, 0.4 and
    0.15 in, now in `maze/presets.ts`, overriding the preset's cell size; the Start and
    Finish labels grow with it), difficulty (radio list, one line each), size (two sliders,
    5 up to the fit limit, with a note naming the page, count and minimum square), Advanced
    (paths: "Long winding paths" / "Evenly mixed" / "Many short branches"; Start and Finish:
    Corners / Farthest), mazes per page (counts whose largest maze is at least 5 × 5 on both
    pages; kids on Letter get 1, 2 or 4), page size, answer page, credit, seed with "New
    mazes". No large-print switch (not asked for; the PDF supports it). Defaults: kids, easy,
    12 × 15, 1 per page, seed 2026, Letter (A4 outside en-US).
  - A level sets its algorithm and endpoints and the middle of its size range, clamped to
    the fit limit (kids' medium and hard on Letter come out at the limit, 18 × 19 and
    16 × 19; harder by their paths and Finish, not size). Changing audience, count or page
    clamps the size and count down, never up.
  - URL: `title`, `aud=adults`, `level`, `size=COLSxROWS` (when it isn't the level's middle),
    `algo` and `ends` (when they differ from the level's), `per`, `page`, `answers=off`,
    `credit`, `seed`.
  - Sheets: mazes always in two columns (`columns` option on `sheetCells`/`thumbnailBoxes`):
    2 per page as two tall cells gives a kids' Letter sheet 8 × 18 mazes instead of 18 × 6.
  - Preview and PDF share one drawing: `mazeDrawing()` (pure geometry) feeds `renderMaze`
    and the SVG page model, tested wall for wall, marker for marker and text for text.
    Walls are one SVG path per maze; the solution a round-capped grey polyline.
  - Under the preview: each maze's size, solution squares, turns and dead ends in a
    sentence. The SVG's label names the level, size, where Start and Finish are and the
    solution's length; the page says plainly that a maze has no useful text version.
  - The heading's difficulty and the file name come from the settings (mazes carry no
    level); a maze sheet makes in milliseconds, so the T12 Stop case doesn't arise in practice.
  - Guide tables are built at build time: levels from `mazePresets`, and the three
    algorithms measured on 24 fixed-seed 20 × 25 mazes each (dead ends 52 / 143 / 174,
    solution 28 / 15 / 10% of squares for backtracker / Wilson / Prim).
  - Bundles (gz): /maze-generator page scripts 49.6 KB (no engine code; the shared generator
    chunk is 16.1 KB), /sudoku-generator 47.9 (was 46.8), /word-search-maker 52.8 (was 51.3):
    the shared chunk now also holds the sheet layout and maze drawing.
- Owner decisions on the T13 maze questions (housekeeping before T14):
  1. Mazes on multi-up sheets always sit in two columns: accepted.
  2. Sheet mazes stay small (Start and Finish take room above and below each maze):
     accepted for now; moving them beside the maze is in `docs/backlog.md`.
  3. Kids' medium and hard no longer stop at the page limit: kids get their own size
     ranges (`kidsMazeSizes`, `mazePresetFor(audience, level)` in `maze/presets.ts`),
     measured with fitMaze at 0.4 in squares. Easy 6–9 × 8–11, medium 10–12 × 13–15, hard
     13–15 × 17–19 (middles 8 × 10, 11 × 14, 14 × 18): every range fits whole on Letter, A4
     and 8.5 × 11 (hard's Farthest finish tops out at 16 × 19, 15 × 21, 16 × 20), and each
     level is at least 3 columns and 4 rows bigger than the one before. Smaller trims
     clamp, with the limit note as before. Adults' presets are unchanged. Changing the
     audience now sets that audience's size for the level (clamped to what fits); the
     paths and Finish stay. The default maze is now kids' easy 8 × 10 (was 12 × 15).
  4. No large-print switch on the maze page: accepted (the PDF supports it).
  5. Values with units use a no-break space between number and unit, everywhere:
     `withUnit`, `formatPages`, `formatDimensions` and `formatLength` in `@lib/kdp/units`
     (tested for U+00A0). A size ("6 × 9 in") also has one before the ×, so it can break
     only after it; a unitless grid size ("15 × 15") is left alone. Trim labels, tool
     messages, summaries, PDF fit messages and guide tables use the helpers; guide prose
     goes through `nbspUnits`: the `unitSpaces` Sätteri hast plugin (MDX body, joining a
     unit to the `{expression}` before it, skipping code) and the content schema's text
     transform (frontmatter, FAQ answers). Counts such as "squares" and "puzzles" are not
     units and keep ordinary spaces; so do the test harness's own messages.
- Skills: load only those relevant to the task. UI work that extends an existing pattern
  needs `frontend-design` with DESIGN.md; the other UI skills are for new layouts or
  visual changes (rule in CLAUDE.md).
- Book builder engine (T14), all in `src/lib/book` (docs/book.md):
  - Word choice happens in the word search engine: `wordCount` picks that many words from
    the item's pool with `fork('words')` of the puzzle's own seed. `src/lib/book` is page
    code and may not import the RNG (`engine-imports.test.ts`), and the choice belongs
    with the seed. No output change for existing options, so no version bump.
  - `planJobs(layout, { wordLists })`, not `(spec, layout)`: the layout carries the
    validated spec, so the job can't drift from what was laid out.
  - Item labels by place (`s2-p17`), as asked: a section's count or settings never change
    another's puzzles, but removing or moving a section re-seeds the ones after it. Stable
    section ids in the spec would avoid that (owner to decide before T16's undo).
  - Maze size is explicit in the spec (default: the middle of the audience's range), never
    "largest that fits": the box depends on the page count's gutter, so another section's
    count would change the mazes. The layout names the largest size that fits instead.
  - Multi-up puzzle pages (2 or 4) use the sheet grid (`sheetGrid`, extracted from
    `sheetCells`) over the whole body, with no page heading: each puzzle has its label
    ("Puzzle 37") as a compact heading (sudoku, maze) or its own heading (word search).
    Headings: label, then a word search's theme or a sudoku's or maze's level.
  - Page numbers: a footer band inside the content box on every page when they're on
    (9 pt Geist plus 9 pt, large print 16 pt Atkinson plus 12; `src/lib/pdf/page-number.ts`),
    so every page's body is the same; numbered on every page but the title page and blanks.
  - A page count outside KDP's range (already an issue) lays out with the nearest gutter
    band, so the preview still works. Content boxes are computed once per side.
  - Fit checks before generation use the worst case: a word search's longest possible
    words, every level an easiest-first sudoku might get. One issue per section and kind,
    with a fix: other counts per page, else the largest maze or grid, else the reason.
  - Spec defaults: 8.5 × 11 in, white paper, recommended margins, numbers on the outside,
    global numbering, all front matter, solutions 6 per page, credit off (KDP trims, as in
    the makers), one 50-puzzle word search section (Animals, medium, 15 × 15, 15 words).
    Limits: 6 sections (the planner's), 500 puzzles per section (generation time), 5–40
    words per puzzle. `planBook` gained `solutions` (default true); `BLANK_PAGES_NOTE`
    moved to `plan.ts`.
  - Measured: 300 puzzles in three sections (228 pages) lay out and plan in 20–30 ms.
- Owner decisions on the T14 questions (housekeeping before T15):
  1. Stable section ids: every BookSpec section has an `id` (1 to 12 of `a–z 0–9 -`), made
     when it's added (`newSectionId`, "s" and one past the highest "sN") and kept when
     sections move. Job labels and seeds use it (`s3-p17`), never the position, so
     removing, inserting or moving a section leaves every other section's puzzles alone;
     only displayed numbers ("Puzzle 37", "Sudoku 12") follow position. A spec with no ids
     gets them by position from 1 (`s1`, `s2`…): the labels T14 used (`s1-p1` was section
     1), so existing seeds don't change. (Asked as "s0, s1…"; 1-based is what keeps the
     seeds.) A bad or repeated id is a spec issue and gets a fresh id.
  2. Front matter page numbers: `frontMatterNumbers` (default false). Off, the copyright,
     belongs-to and how-to-play pages are counted but unnumbered, so numbers first appear
     on the first puzzle page; a number always equals the physical page. On, those pages
     show theirs too. The title page and blank pages never show one.
  3. One limit: `BOOK_PLAN_LIMITS` in `src/lib/book/plan.ts` (6 sections, 500 puzzles per
     section), used by BookSpec (`BOOK_LIMITS`) and the page count planner
     (`PLANNER_LIMITS`, was 999), so every planned book can be built.
  4. Copyright credit: `copyrightCredit` (default false) adds "Puzzles created with <site
     name> (<site URL>)" to the copyright page. It replaces T14's `credit` field (no spec
     is published yet, so no version bump; an old `credit` is ignored as an unknown
     field). Puzzle pages in books never carry the makers' "Made with" line.
  5. T15 split: T15 renders every page type and proves the PDF matches the layout; T15b
     (new) is the worker export pipeline (generation → PDF, progress, cancel), the
     full-book browser test and the preflight report for the UI.
  6. Blank pages may be plain or "notes" pages (`blankPageStyle`, T15). A notes page is
     still filler: it counts as a blank in the preflight note, and copy never presents it
     as a way around KDP's blank-page rule.
- Book renderer (T15), `src/lib/book/render.ts` and `front-matter.ts` (docs/book.md,
  "Rendering"):
  - Input: the layout and the job's results keyed by item label (`s2-p17`), not by
    displayed label: per-section labels can repeat when two sections share a title, and
    an easiest-first section reorders anyway. The renderer runs `bookOrder` itself
    (`jobSections`, `jobLabels` in jobs.ts).
  - Each puzzle is drawn from the layout of its slot's fit check (`fitPuzzleSlot` with the
    made puzzle's words, level or exit side) by `renderWordSearch` (now exported),
    `renderSudoku` or `renderMaze`; solutions with `solutionSlotOptions`, shared with
    `fitSolutionSlot`. So the fit check is the drawing.
  - Front matter is laid out from font metrics in `front-matter.ts` (no pdf-lib), so
    `layoutBook` reports `front-matter-doesnt-fit` before anything is generated, and the
    renderer draws exactly those layouts. The copyright {year} is the PDF's creation year
    (UTC); `layoutBook` checks with a `year` from its context (default this year).
  - "Solutions" heading on the first solutions page only, its slots below it. On later
    pages it would need the same band, shrinking every thumbnail, so they keep their
    whole body ("on each, if it fits without changing the layout": it doesn't).
  - Title page: a fifth of the way down, wrap and shrink in 0.5 pt steps; title up to 5
    lines and author up to 3 (at 4 and 2, long large-print titles and 100-character
    authors failed on 5 × 8 in). Copyright page: small type flush left at the foot; the
    credit reads "Puzzles created with <site name> (<host>)", the host as in the makers'
    credit rather than the full URL.
  - How-to-play copy: `src/content/book/how-to-play.json` (CC BY 4.0, `reviewed: false`),
    JSON so the PDF worker can import it (content collections are build time only).
    Worked examples are hand-written results drawn by the real renderers: word search
    (6 × 6, answer style of the first word search section), maze (4 × 4, at the adults'
    0.15 in minimum: the kids' 0.4 in grows Start and Finish too big for so small a maze),
    and one sudoku box drawn with PdfPage primitives (the sudoku renderer is 9 × 9 only).
    No room for the example (large-print word search on 6 × 9 and 5 × 8): it's left out,
    not an issue.
  - Notes pages: "Notes" heading and 0.75 pt lines at 30% grey every 24 pt (36 pt large
    print), inset half a line width so they stay inside the content box.
  - Seller text the fonts can't print (`PDF_CHARSET`, which gains ©) is an
    `unsupported-character` issue naming the field; fit checks wait until it's fixed,
    since unknown characters can't be measured. Spec: `copyrightText` (600 characters,
    only {year}, {title}, {author}) and `blankPageStyle`; no version bump before launch.
  - Fonts: Geist Regular, Medium and SemiBold, or Atkinson Regular and Bold in large print,
    embedded once; each is used (tested on the six test books).
  - T10's hand-assembled benchmark is replaced by the real 228-page book
    (`render.benchmark.test.ts`): 761 KB, PDF in ~3.1–3.4 s in Node.
  - Fixed on the way: the solutions fit message said "4 per page don’t fit …, nor do 4".
  - Found, for the owner: large-print word search solutions never fit at 4 or more a page
    (16 pt letters make a 12 × 12 thumbnail ~4.4 in wide; 8.5 × 11 gives each of 4 cells
    ~3.4 in). A large-print book with word searches must turn solutions off today.
- Fixes after T15 (before T15b):
  - Vertical centring: a compact puzzle (several to a page: maker sheets and the book's 2-
    and 4-up pages) centres its label and puzzle together in its cell. Word search gained
    `compact` for this (heading kept at full size). Mazes centre the room both marker bands
    reserve, not their ink, so the exit side never moves a maze and a row lines up. A
    section's last puzzle page with empty rows centres the rows it uses. One-a-page puzzles
    keep the heading at the top with the puzzle centred below (T10 review). Solutions stay
    top-aligned. `centreSheet` is gone: on a full sheet, centring each puzzle in its cell
    gives the same positions (sudoku identical; maze sheets now centre the reserved room,
    not the ink). Previews follow, since they draw the same fit layouts.
  - The two-column maze grid stays: a maze's square is min(width ÷ cols, height ÷ rows). On
    large-print 8.5 × 11 at 2 a page a 6 × 8 kids' maze gets a 258 × 692 pt cell and is
    width-bound (42 pt squares, 3.5 × 4.67 in); one column of two rows (540 × 334 pt cells)
    can't hold it at 0.4 in (0.34 in squares). So centring is the fix, not a new grid.
  - Large-print answers (T15): `largePrintAnswers: 'compact' | 'full'` (default 'compact').
    Compact lets answer thumbnails' grid letters and digits go down to 12 pt
    (`LARGE_PRINT_COMPACT_ANSWER_MIN_FONT_PT`), a documented exception to our 16 pt rule;
    labels, headings and puzzle pages stay at 16 pt and up. Full keeps 16 pt and offers only
    what fits (8.5 × 11: a 12 × 12 word search 1 a page, 10 × 10 two). Solutions per page
    now run 1 to 9 (was 4 to 9) for every book; T16 offers only what the fit check allows.
    Large-print word search books can have solutions again (13 × 13 fits 4 a page on
    8.5 × 11). The harness takes the thumbnails' grids (`compactAnswers`) and allows 12 pt
    only inside them. Answers the T15 owner question.
  - Already logged above, as asked to check: T14's no page heading on 2- and 4-up pages,
    fixed maze size with the largest fitting size named, and `planJobs(layout)`; T15's
    "Solutions" heading on the first page only, the credit with the host (no https://) and
    the worked example left out on small large-print trims.
- Book export (T15b), docs/book.md "Export":
  - The whole export runs in the PDF worker (`src/lib/workers/book-export.ts`): layout,
    preflight, plan, puzzles (runJob), drawing, saving. No results cross between workers
    and one place cancels. It lives in `src/lib/workers`, not `src/lib/book`, because
    `src/lib/book` is page code and may not reach the engines. The engines join the PDF
    worker chunk: +80 KB raw, +28 KB gzipped (551 KB). The puzzle worker stays for the makers.
  - Word lists: the page loads only the theme lists the spec uses and sends their words
    (`loadWordList` gives title and words; same chunks as `loadWordListWords`). A theme
    that doesn't exist is left out and the layout's `word-list-missing` blocks the export.
  - Progress: one bar, phases weighted by costs measured in Chrome (sudoku by level, word
    search, maze, drawing and saving per page), so the bar moves at a steady pace for a
    mixed or sudoku-only book. Saving is the end of the pages phase (no third message).
  - Cancel: abort terminates the worker, and the next export starts a fresh one (status
    back to idle). The host's own `cancel` (checked between puzzles and pages) covers the
    main-thread fallback. Printables keep their old abort (no terminate; they're fast).
  - Errors carry the failing puzzle: `puzzle { label, seed, shown }`; drawing errors keep
    their class and gain it in `renderBook`. `toolError` names it and logs its own seed.
  - File name: title slug plus trim id (`8.5x11` keeps its dot).
  - PDF protocol version 2 (new requests and events); the page and worker ship together.
  - Memory: peak worker JS heap 81–137 MB for both the 300-puzzle and the 500-sudoku book
    (two runs each, CDP sampling); the page stays under 6 MB. The 500-puzzle book is no
    worse than the 300 one, so no new limit or warning is proposed from these numbers.
    Not measured: a real phone (CDP throttling skips workers); worth a device check in T16.

- Owner decisions after T15b:
  - Solutions per page run 1 to 9 for every book. The default stays as it is, or the largest
    count that fits when it doesn't: the builder's auto-fit lowers it to the most that fit.
    The owner wrote "the default stays 4"; the spec's default has been 6 since T14
    (`defaultBookSpec`, and the page count planner's word search and sudoku rows), so it
    stays 6 until the owner confirms which they meant. The sample book starts at 4.
  - The 500-puzzle book on a real phone: the owner runs it on the deployed preview after
    T16b (checklist in CLAUDE.md, Pending decisions).
  - T16 split: T16 is the builder's editor; T16b adds the page-by-page preview, the guide,
    FAQ and SEO, flips the "Coming soon" book builder links to live and updates the home page.
- Book builder editor (T16):
  - Route `/book-builder` (nav.ts since T9). The keyword map lists the builder as the home
    page ("/", "create low content books for free"); T16b's home page update decides how
    the two meet. The route stays 'planned' until T16b: noindex, and planned routes now stay
    out of the sitemap (`sitemapFilter`).
  - Section reroll: `variant` on each section (default 0), in the job label only above 0
    (`s2-v1-p17`), so existing seeds don't change. Browser check: 71 of 96 pages identical
    after rerolling the sudoku section; the 25 that differ are its puzzles and solutions.
  - Settings file: `serializeSpec` / `parseSpec`. A file with any bad value is refused with
    its issues listed, never loaded with defaults in their place. Loading replaces the book
    only after an inline "Replace book" confirm (no browser dialog), as does "Start over".
  - No URL state for the builder: a book with a custom list can't fit a URL, and the makers
    never put typed words in one. The draft autosaves to localStorage (try/catch; a
    convenience) and the settings file is the durable copy. Same file and date: the PDF is
    byte-identical after a reload (checked).
  - Offer only what fits: `bookLimits` (src/lib/book/limits.ts) runs the layout's own fit
    checks. Counts per page that don't fit show as disabled segments with the reason; grid
    and maze sliders stop at the largest size; solutions per page lists only what fits.
    Sizes are limited by the puzzle and by one solution a page, and solutions per page then
    follow the size (limiting the grid by the current solutions count deadlocked large
    print: no grid fitted 6 a page, and 6 didn't fit the grid).
  - Auto-fit (`autoFit`, src/lib/tools/builder.ts): after a change, any count per page,
    size or solutions count left outside what fits moves to the nearest value that fits
    (smaller first), up to three passes (a smaller count changes the pages, so the gutter),
    and the change is announced ("Section 1 (Word Search): grid set to 11 × 11, the largest
    that fits."). It never runs on a loaded file or a restored draft.
  - Layout runs on the main thread, 200 ms after the last change (about 25 ms for a
    300-puzzle book in Node, limits 3–15 ms); the page count is announced at most every 3 s.
    Issues show next to the field their path names (`fieldForPath`, tested against every
    path the validator can report) and in the review; issues without a field (page counts,
    blank pages) show in the review only.
  - Summary bar: one element, sticky (not fixed): at the top of the editor from 1024px, at
    the foot of the screen on phones (last in flex order), so it stays inside the builder and
    can never sit over the ad below it. `scroll-padding` on the page keeps a focused field
    clear of it (checked by tabbing through every control at 375 and 1280px).
  - Removing a section: "Undo" takes focus in the section's place for 10 s; the countdown
    waits while the notice has focus or the pointer; when it ends with focus inside, focus
    moves to the nearest section. Moving keeps focus on the pressed button (planner rule).
  - Browser tests fix the PDF date through `globalThis.__KPM_PDF_DATE__` (no public URL
    parameter).
  - Measured (production build): the island's static graph is 33 files, 192.7 KB raw,
    77.8 KB gzipped (Preact, signals, the UI kit, the book layout and fit code); the
    BookBuilder chunk itself 41.3 KB, 13.6 KB gzipped. The PDF worker loads on first
    interaction, as in the makers. Lighthouse: mobile 97–98 performance, 100 accessibility
    and best practices; desktop 100; SEO 66 only for noindex. axe: 0 violations at 375 and
    1280px, light and dark, at the start, with a blocking issue and while exporting.
    Exports of the 96-page three-section QA book took 1.1–2.0 s in headless Chrome.

- Builder fixes before T16b:
  - Export: while exporting, the review's Export button shows the spinner with "Making your
    book…" (Button `showLoadingText`), never a spinner alone. One Cancel at every width:
    the summary bar's (sticky, so always in view); the inline progress bar keeps its bar and
    text but no button, so screen readers meet one Cancel.
  - Fit messages and builder hints name the size as "a 6 × 9 in book", "an 8.5 × 11 in
    book" or "a large-print 8.5 × 11 in book" (`bookSizePhrase`, `withArticle`); the
    single-page makers' title message says "a large-print 5 × 8 in page". Tested: no message
    or hint contains "in in" or "in pages".
  - Review panel: the blank-page count shows only when blank pages other than the even-page
    rounding one exist ("3 blank pages in all."); the rounding line already names its own.
  - Solutions per page default is 4 (owner confirmed): `defaultBookSpec`, so new books and
    files without the field; auto-fit lowers it to the largest count that fits. The
    228-page render benchmark pins 6 to keep measuring the same book. The page count
    planner's word search and sudoku rows still estimate with 6 (a separate calculator).

- Roadmap (owner, 29 October 2026, from the keyword map): T16b builder and home SEO; T17
  on-page SEO pass; T18 launch readiness (legal, About, Contact, consent hook, domain,
  noindex switch); T19 Thanksgiving and Christmas word search; T20 printable sudoku; T21
  large print word search; T22 printable mazes for kids; T23 KDP cover template; T24 the
  builder's page-by-page preview (moved out of T16b). Details: `docs/backlog.md`.
- Builder and home page SEO (T16b):
  - `docs/seo-map.md`: one lead keyword per page, on-page rules on top. Where our slugs differ
    from the keyword map: the builder has its own page (`/book-builder`, lead "kdp puzzle book
    maker") and the home page keeps "create low content books for free"; the spine calculator
    is its own page; margins are a section of `/kdp-trim-sizes`. "kdp calculator" goes to the
    hub (`/kdp-calculators`), not the cover calculator (for the owner to confirm).
  - `/book-builder` is live: copy in `tool-guides/book-builder.mdx` (guide 986 words, 8 FAQs,
    reviewed: false), WebApplication, BreadcrumbList and FAQPage JSON-LD. The guide stays
    about using the tool and leaves "how to make a puzzle book for KDP" to a planned guide.
    The three maker guides now link to it as "KDP puzzle book maker".
  - Home page: copy in `content/pages/home.mdx` (title, intro, 5 FAQs; a new `pages`
    collection with the tool-guide schema) and section copy in `pages/index.astro` (660 words
    with the FAQ). WebSite and Organization JSON-LD (no logo until the brand is chosen). The
    builder section shows the sample book's contents page, laid out at build time, so the
    page numbers are real. No heading uses a term the builder page leads with.
  - Footer line on every page and a README section: "Not affiliated with or endorsed by
    Amazon…" (`AMAZON_DISCLAIMER`, site.ts). No Amazon logo, colours or partnership wording.
  - `npm run check:seo` (CI): one H1, title under 60 characters, description 120–160, canonical,
    no shared titles or descriptions, the lead keyword in the title and H1 of live rows, the
    disclaimer on every page. The seven pages T17 rewrites are in its `PENDING` list (their
    problems are warnings); a pending page that passes fails the check, so the list shrinks.
  - Fixed: a text line ending before an `<a>` on the next line lost its space in `.astro`
    ("TheKDP puzzle book maker"); `{' '}` on the home page, the builder and the three makers'
    no-JS notes.
  - Measured (preview build): axe 0 violations on `/` and `/book-builder` at 375 and 1280px,
    light and dark, and while exporting (one Cancel). Lighthouse: home 100/100/100 at both
    widths; builder desktop 100/100/100; builder mobile performance 93–99 over seven runs
    (median 95; the low ones are cold first runs, LCP the intro paragraph), accessibility and
    best practices 100. SEO 66 everywhere, only for the pre-launch noindex.
- Planner defaults and the "kdp calculator" owner (owner, 30 October 2026):
  - The page count planner starts from the book builder's defaults, from one module
    (`BOOK_DEFAULTS`, `src/lib/book/defaults.ts`; `defaultBookSpec` reads it too): 8.5 × 11,
    black ink on white, every front matter page on ("This book belongs to" too, which the
    planner used to leave off), right-hand starts, 1 puzzle and 4 solutions a page. Where 4
    don't fit, the largest count that does (`defaultSolutionsPerPage`, limits.ts: what
    auto-fit leaves a new one-section book with; word search on 5 × 8, 5.06 × 7.81,
    5.25 × 8, 5.5 × 8.5 and 8.25 × 6 gets 2). New sections and URL sections without a count
    get it; a trim change keeps the visitor's choice. The planner's section counts (100 word
    searches to start, 50 for a new section) stay its own. The hub's worked example now uses
    4 solutions a page for all three sections (86 pages, 2 blank).
  - Cost: the planner island now imports the builder's layout and fit code, from 31 to
    63 KB gzipped in all (lazy, `client:visible`, chunks shared with the builder).
  - "kdp calculator" stays with the hub (`/kdp-calculators`), not the cover calculator.
- On-page SEO pass (T17):
  - Titles: when " | site name" would take a title past 59 characters, the layout leaves it
    off (`pageTitle`, `src/layouts/page-title.ts`; owner's choice, 30 October 2026). Only
    `/sudoku-generator` needs it today ("Free Sudoku Generator for Commercial Use" is 40, 60
    with the name). The rule keeps working whatever brand name is chosen.
  - Tool pages: the H1 (`title` frontmatter) carries the lead keyword, while the breadcrumb
    and the WebApplication name keep the tool's plain name (`toolName` in each page).
  - Renamed headings keep their old ids (`\{#old-id}`), so existing `#anchors` still work.
  - check:seo has no pending list: any problem fails CI. New: every sitemap page links to at
    least 2 other sitemap pages from its copy (not the breadcrumbs, contents or related-tool
    cards, which carry `data-related`), no two live rows share a lead, and no title or H1
    holds another row's lead unless it sits inside the page's own. It prints the owner table.
  - Copy stays `reviewed: false`. No claim we can't back: no "with clues" or "hidden message"
    (both in `docs/backlog.md`), no template of our own on the cover page until T23, and the
    word search FAQ says the code is AGPL open source without the planned MIT engine licence.
    The hub doesn't use "kdp printing cost calculator": it has no printing cost tool.
  - Measured (preview build): axe 0 violations on the seven pages at 375px, light and dark,
    and on /sudoku-generator and /kdp-trim-sizes at 1280px. Lighthouse mobile at 375px:
    performance 98–100, accessibility and best practices 100; desktop 100/100/100 on both.
    SEO 66 everywhere, only for the pre-launch noindex.
- Launch pages and documents (T18, 30 October 2026; T18b split off by the owner):
  - Pages: `/about`, `/contact`, `/privacy`, `/terms`, `/cookies`, copy in `src/content/info/`
    (collection `info`), drawn by `PageLayout` (breadcrumbs, H1, intro, last updated, an
    optional "In short" box, Prose; no ads, no sidebar). JSON-LD: WebPage (AboutPage,
    ContactPage) + BreadcrumbList; About adds the Organization (`organizationJsonLd`, now in
    `site.ts`, shared with the home page). Live in `nav.ts` (footer About group), so in the
    sitemap. SEO map: status `exempt` (no lead keyword; check:seo still needs one H1, unique
    title and description, 2 links, no other page's lead).
  - All five are `reviewed: false` drafts. The legal pages describe only what the code does
    today, checked against it: no cookies; three localStorage items (`src/config/storage.ts`,
    the single list both policy pages render; a test fails on browser storage used any other
    way, or on sessionStorage, IndexedDB or cookies); settings and seed in the URL, typed words
    never; no third-party requests (fonts and word lists are same-origin); hosting by
    Cloudflare. Analytics (Cloudflare Web Analytics) and AdSense are described as planned, in
    sections marked `TODO(T18b)` and `TODO(owner, AdSense)`. Consent: EEA, UK and Switzerland
    (Google's CMP requirement covers all three). Drafts are flagged in `docs/launch.md`, not
    on the pages.
  - Owner details are placeholders in `site.ts` (`owner.name`, `owner.email`, `domain`,
    `governingLaw`, all `[IN BRACKETS]`), shown as they are on the pages. `isPlaceholder`;
    a test fails if `site.indexable` is true while any remains. The contact email is a
    mailto only once it is real (`ContactEmail.astro`). Terms leave governing law to the owner.
  - Engine licence: `src/lib/puzzles/LICENSE` (MIT, copyright `site.owner.name`; a test keeps
    them equal) and a README there. The engines import nothing outside the folder, so it can
    be copied as is. Statements now agree everywhere: app AGPL-3.0, engines MIT, guides and
    word lists CC BY 4.0, generated puzzles free for any use (`LICENCES`,
    `src/config/licences.ts`). check:seo runs `licenceProblems` on every built page's text
    (a line per block; clauses read separately; a licence name belongs to the part named
    before it: engines, guides/word lists, generated puzzles, then the app/code/site; fonts
    and icons skipped) and fails on a contradiction, "MIT (planned)", or a limit or credit
    requirement on generated puzzles. It runs after the build because CI tests before it.
  - Measured (preview build): axe 0 violations on all five at 375px, light and dark, no
    horizontal overflow. Lighthouse mobile at 375px: 100/100/100 on all five; SEO 66, only
    `is-crawlable` (the pre-launch noindex). The storage list is stacked, not a table: three
    columns didn't fit a phone.
  - Public-repo audit (report only, no history changed): see the T18 report; the owner
    decides between rewriting this repo's history and publishing a fresh repo.
- Public repo: history rewrite (owner, 30 October 2026):
  - Option (a): a one-time `git filter-repo` rewrite, pushed to a new repository rather than
    force-pushed over the old one, so the removed files never exist on the repo that goes
    public. The old repo is renamed `KDP-Puzzle-Maker-archive` and stays private; the new
    one has the original name, so `site.repoUrl` is unchanged. Backups (bundle and mirror,
    old history) sit outside the project in `KDP Puzzle Maker backups/`.
  - Removed from every commit: the product plan and keyword map at all their paths
    (`kdp-puzzle-book-generator-plan.md`, `.md.pdf` and `Puzzle Site Keyword Map.html` at
    the root before T1, then `docs/product-plan.md`, `docs/product-plan.pdf`,
    `docs/keyword-map.html`) and all of `.agents/`. All 50 commits survived (none emptied).
    The plan and map now live in `private/` (gitignored); `.agents/` stays on disk, ignored,
    with `skills-lock.json` still tracked as the record of sources.
  - Author and committer email on every commit: the GitHub no-reply address
    (`ID+login@users.noreply.github.com`), also this repo's local `user.email`.
  - Verified on the rewrite: no commit touches a removed path, no blob or commit carries the
    old email, gitleaks finds nothing (it found nothing before either), and check, test,
    build, check:links and check:seo pass; CI passed on the new repo.
  - Consent wording covering the EEA, the UK and Switzerland stays as written in T18.
- Production settings (T18b, 30 October 2026):
  - One place for launch values: `src/config/site.ts`. `domain` (placeholder) drives `url`
    (`PAGES_DEV_URL` until it is set) and `author.url`; `indexable`, `cloudflareAnalyticsToken`,
    `searchConsoleVerification` and `adsensePublisherId` (all off). `siteFeatures` (analytics,
    ads) is what the legal pages and the CSP follow. Tests: indexable needs every placeholder
    filled and `url` on the domain; token, verification and publisher ID formats.
  - Indexing switch (`src/config/indexing.ts`, tested both ways): `pageNoindex` (site-wide
    before launch, per-page exceptions after) and `robotsTxt` (allow all; the sitemap line
    only once indexable). check:seo checks the build against both.
  - Legal pages render from the settings: `<SiteFeature when="analytics | no-analytics | ads |
    no-ads">` in the MDX body and `{ text, when }` points in the info `summary`. The ads
    branches are drafts marked `TODO(owner, AdSense)`; a test fails while those markers remain
    and ads are on. The "Last updated" date is the owner's to change when a setting goes live.
  - Analytics: Cloudflare Web Analytics with the token in site.ts (`Analytics.astro`,
    production builds only), not Pages' automatic injection, which our CSP would block and the
    privacy page wouldn't know about (`docs/launch.md` describes both).
  - Icons: one source, `src/assets/brand/mark.svg` (currentColor); `npm run icons`
    (`scripts/gen-icons.mjs`, resvg) writes favicon.svg (dark variant by media query),
    favicon.ico (one 32 px PNG inside), apple-touch-icon (180), icon-192/512 and a maskable
    512 to `public/`. `GridMark.astro` inlines the same file (`markParts`, brand.ts). The
    manifest (`site.webmanifest.ts`) is built from site.ts, `display: browser` (a website, not
    an app). Colours outside CSS: `BRAND_COLORS` (brand.ts), tested against global.css. The
    Organization JSON-LD now has `logo` (icon-512).
  - Open Graph images: made after the build from the built HTML (`ogImages` integration,
    `src/lib/og/card.ts`, `src/config/og.ts`), so the title is the page's real H1 and the
    drawing is an SVG the site already renders (the maker previews, the home hero, the
    compact cover and spread diagrams, a fan of three pages for the builder; the brand mark
    for pages without one). Tailwind classes in those SVGs become plain CSS (`svgClassCss`,
    colours from global.css); fonts are the PDF TTFs (Geist; mono text renders in Geist).
    The build fails on a missing drawing, an H1 that won't fit 4 lines, or an image over
    150 KB (they are 21–88 KB). Pages outside the sitemap use the home image. `heading` on
    BaseLayout is the H1; og:image:alt repeats it; og:title keeps the full branded title (T17);
    twitter:card is summary_large_image. check:seo checks each sitemap page's image (own file,
    1200 × 630, size, alt = H1).
  - CSP: Astro 7's `security.csp` (a `<meta>` per page, hashes of the scripts and styles it
    emits), configured from `astroCsp(siteFeatures)` (`src/config/headers.ts`): `default-src
    'self'`, `img-src 'self' data:`, `font-src`, `connect-src`, `worker-src` and
    `manifest-src 'self'`, `frame-src`/`object-src 'none'`, `base-uri`/`form-action 'self'`;
    no 'unsafe-inline' or 'unsafe-eval'. Analytics adds its two hosts. A `<meta>` can't carry
    frame-ancestors, so `_headers` adds `frame-ancestors 'none'` (and X-Frame-Options DENY);
    browsers enforce both policies. What it took: ThemeScript's code moved to
    `theme-script.js` (imported raw, hashed with `Astro.csp.insertScriptHash`); the header
    menu script is now an Astro-processed script (hashed by Astro); `inlineStylesheets:
    'never'` (Astro's CSP missed EmbeddedTool's inlined scoped style inside MDX); no Shiki
    (`syntaxHighlight: false`; no code blocks in the copy); the SVG previews' `style`
    attribute became classes; PrintPages' `@page` rule moved from a run-time `<style>` to a
    constructed stylesheet (CSSOM isn't restricted). Rule from now on: no `style="…"` in
    server-rendered HTML and no `<style>`/`<script>` elements created at run time; Preact
    `style` props on client-only elements are fine (they go through the CSSOM).
  - Known exception: the style guide's static ProgressBar demo is server-rendered with a
    `style` attribute (its fill width), so the style guide (noindex, not a tool) logs one CSP
    report. Real tools render progress bars only in the browser.
  - Ads mode (`ads: true`): adds Google's ad hosts to script-src and frame-src, `https:` to
    img-src and connect-src, and `'unsafe-inline'` for style attributes only (AdSense sets
    them). Google publishes no fixed host list: test it in the browser console with real ads.
  - `_headers` (written by the `launchFiles` integration, `headersFile()`): nosniff,
    strict-origin-when-cross-origin, a Permissions-Policy of 13 features no page uses (only
    names browsers recognise: an unknown one logs a console error), X-Frame-Options, the
    frame-ancestors CSP. Cache: `/_astro/*` a year, immutable; icons, manifest and /og/* a
    day; HTML gets no Cache-Control from us, keeping Pages' `public, max-age=0,
    must-revalidate` (a value on `/*` would be joined with each path's own).
  - `ads.txt` only while `adsensePublisherId` is set (Google's line, `pub-` without `ca-`,
    certification ID f08c47fec0942fa0, checked in AdSense help). `/.well-known/security.txt`
    (RFC 9116): contact `owner.email`, or the Contact page with a TODO while it is a
    placeholder; Expires a year from the build, so each deploy renews it.
  - Measured: every tool under the CSP, locally (`wrangler pages dev`, which applies
    `_headers`) and on the deployed site, in headless Chrome: new puzzle (worker), preview,
    large-print preview font, PDF download, print (print media render), book export; no CSP
    violation, console error or failed request outside the style guide demo. Deployed: all 14
    sitemap URLs 200 without redirect, canonical equal to the URL, headers present, icons,
    manifest and the 14 OG images 200. Unknown URLs return a real 404; the literal `/404`
    returns 200 (Pages serves the built 404.html there like any file; noindex; a fix needs a
    Pages Function, which the static-only rule excludes).

- Owner decisions after T18b (4 November 2026):
  - The literal `/404` returning 200 is accepted: unknown URLs return a real 404, and `/404`
    itself is noindex and linked from nowhere.
  - Cloudflare Web Analytics by token in `site.ts` (not Pages' automatic injection): confirmed.
  - The CSP's ads mode is tested in the browser when AdSense approves the site (already on
    the launch checklist).
- `.wrangler/` in history (audit, 4 November 2026): commit bdbd20c added Wrangler's local state
  from `wrangler pages dev` (22 files) and fafd1f4 removed it. Contents: empty miniflare
  metadata databases (cache, D1, KV, R2: one empty alarm table each), a local trace store of
  215 requests to `localhost:8788` from our own headless Chrome and curl on 30 October
  (method, URL, status, user agent, nothing else), and the dev bundle's shim and middleware
  files, whose import paths name the Windows user folder and the project's folder. No account
  ID, email, API token or anything else that identifies the Cloudflare account, so history
  was left alone, as agreed. The owner may still want it stripped before the repo goes public
  (the local folder path is the only personal detail): `docs/launch.md`.
- Printable sets (T19, 4 November 2026):
  - A set is a JSON file in `src/content/printables/<id>.json` (type, title, audience,
    difficulty preset, grid size, words per puzzle, word lists in rotation, puzzle count,
    per page, answers, large print, seed, date, page sizes), checked by a hand-written
    validator (`src/lib/printables/sets.ts`) like the word lists, loaded at build time by
    `catalog.ts` (`import.meta.glob`). Not an Astro collection: the endpoints, pages and
    Vitest all read it the same way, and a bad file fails the build with every problem listed.
  - Files are made in Node at build time by static endpoints (`src/pages/printables/[file]
    .pdf.ts`, `.svg.ts`, `.png.ts`), not an integration: endpoints run in Vite with the path
    aliases, so they use the makers' own code (`runJobNow`, the PDF writer). `build.ts`
    makes each set once per build (memoized) for the endpoints and the page that shows it.
    URLs: `/printables/<id>-letter.pdf`, `-a4.pdf`, `<id>.svg`, `<id>-pin.png`. Nothing is
    committed; the sitemap leaves them out (endpoints aren't pages).
  - Seeds: puzzle N is job item `puzzle-N`, seeded `deriveSeed(seed, 'puzzle-N')`, as in the
    makers. Words: each puzzle takes `wordsPerPuzzle` from its list as a pool (`wordCount`).
  - PDFs: `exportPrintablePack` (`src/lib/pdf/printable-pack.ts`): every puzzle page, then
    the answers. Single puzzles get a full answer page (what `exportPrintable` draws); packs
    get an answer key, 4 thumbnails to a page under an "Answer key" heading, labelled "Puzzle
    N" to match "Puzzle N: Christmas" on the puzzle page; the last key page keeps the full
    page's cell size. Credit line on Letter and A4 (as in the makers); metadata title (the
    set's), subject (its description), author, producer and creator (the site). The fixed
    `date` makes the bytes identical on every build (tested, and three builds hashed the same).
  - Previews: the makers' page model (`wordSearchPage`, now with `puzzleNumber`) written as a
    standalone SVG with every glyph's outline from the PDF TTFs (`preview.ts`): an `<img>`
    can't use the page's web fonts, so each glyph is one `<path>` in `<defs>` placed by
    `<use>`. 36–70 KB raw, 8–12 KB gzipped. resvg's own text-to-path output was tried
    first; it writes every letter as its own long path.
  - Pins: 1000 × 1500 PNG (`pin.ts`, resvg, at most 400 KB; 124–165 KB): mark and site name,
    the set's title, a facts line, the puzzle page on paper. "Save to Pinterest" is a plain
    link to Pinterest's share URL (url = the card's anchor, media = the pin, description), no
    Pinterest script, so the CSP needs nothing. check:links now checks our URLs inside an
    external link's query (the pin image and the card anchor).
  - Pages: `PrintablesLayout` with a `printablePages` MDX entry (guide frontmatter plus
    `sets`, `setsTitle`, `setsIntro`, `makeYourOwn`, `sellers`). Cards (`PrintableCard`):
    preview (the first eager with high priority, the rest lazy), title, description, level,
    grid, puzzles, audience, "Includes answer key", Letter and A4 downloads as plain links
    with their sizes under a "Download PDF" label, the Pinterest link. JSON-LD:
    CollectionPage with an ItemList of DigitalDocuments (the PDFs), plus BreadcrumbList and
    FAQPage. OG image: the first set's preview (`OgSvgSource` may now be a built `file`).
    `/printables/*` is cached a day.
  - `NavMention` names a planned page in copy as text ("… (coming soon)") and becomes a link
    once nav.ts marks it live; the Christmas copy uses it for T21's large print page, and the
    related cards show it as "Coming soon", so nothing links to a 404.
  - Word lists: christmas (44), christmas-kids (26, at most 8 letters), winter-holidays (35),
    thanksgiving (46), thanksgiving-kids (25), `reviewed: false`. New validator rule for
    every list: no word inside another word of the same list (SNOW and SNOWMAN would be
    found twice); the six starter lists already passed.
  - Sets: Christmas kids (easy, 12 × 12, 10 words), adults (medium, 15 × 15, 16), hard
    (20 × 20, 24, all eight directions), large print (easy, 13 × 13, 12), a pack of 10
    (15 × 15, 15 each, Christmas and winter holiday lists alternating); Thanksgiving kids,
    adults, hard (18 × 18, 22) and a pack of 6. Similarity of the two guides (5-word runs,
    holiday names masked): 0.6% of the bodies, 3.5% with the frontmatter, which shares the
    FAQ topics the task asked for.
  - Book presets: `src/lib/book/presets.ts`, a typed registry (`christmas`: 60 word searches
    from christmas and winter-holidays; `thanksgiving`: 40). `/book-builder?preset=<id>`
    opens one; unknown ids are ignored. Without a draft it opens at once; over a different
    draft an inline notice asks ("Open the … book" / "Keep my book"), never a browser dialog.
    The parameter is removed from the address either way, so a reload doesn't ask again.
  - Maker fix found in the deployed check: a theme from the link (`?theme=christmas`) loaded
    the list's words but kept the title "Animals"; it now takes the theme's title too, unless
    the link names one (tested).
  - Measured: build 14.1–15.9 s before, 20.6–21.2 s after (about 6 s more, three runs each);
    `dist/printables` 2.4 MB (PDFs 20–31 KB single, 54–90 KB packs). Pages: 70 KB first load
    at 375 px (two previews), 92–101 KB with every preview, uncompressed. Lighthouse at 375
    and 1280 px: performance, accessibility and best practices 100, SEO 69 only for the
    pre-launch noindex. axe: 0 violations at both widths, light and dark. Without JS every
    preview loads and every download returns 200. Deployed: both pages, all 36 files and the
    OG images 200; `/printables/*` with `max-age=86400`.
- `.wrangler/` stripped from history (owner, 5 November 2026): `git filter-repo --path .wrangler
  --invert-paths` on the private repo, then force-pushed over it (private, one author, no
  forks; the owner's yes for this rewrite). Bundle backup of the old history outside the
  project (`KDP Puzzle Maker backups/kdp-puzzle-maker-2026-11-05-pre-wrangler-strip.bundle`).
  All 54 commits kept (bdbd20c is now b6ec878, fafd1f4 is 785f1e9, HEAD 85f5f3c). Verified:
  `git log --all -- .wrangler` is empty; no blob or commit message in the history holds the
  Windows user folder or the project's folder name (`C:\Users\…`, `/c/Users/…`, the folder
  name, the bare user name, the personal email); gitleaks 8.30.1 finds nothing; check, test,
  build, check:links and check:seo pass at HEAD; CI passed on the rewrite.
- Owner decisions after T19 (5 November 2026):
  - Large print: the Christmas copy's `NavMention` and the related card stay "Coming soon"
    until T21 marks `/large-print-word-search` live. Accepted.
  - Printables keep the "Made with" credit line; books made from presets don't (book pages
    never carry it). Accepted.
- Printable sudoku (T20, 5 November 2026):
  - Pages: `/printable-sudoku` (hub, lead "sudoku printable") and `/printable-sudoku/easy`,
    `/medium`, `/hard`, `/blank` from one route (`printable-sudoku/[level].astro`, entries
    `printable-pages/printable-sudoku/<level>.mdx`). Breadcrumbs Home › Printable sudoku ›
    Easy. nav.ts: the hub joins `printablePages` (the footer's Printables group); the four
    subpages are their own list, `sudokuPrintablePages` (live, in the sitemap, linked from
    the copy), kept out of the footer so it doesn't grow by four lines. Expert puzzles sit on
    the hard page as "Hard and expert" sets, as asked.
  - Medium's lead is "medium printable sudoku", the natural order of the map's "printable
    sudoku medium" (the owner's suggested wording); check:seo matches the lead as written.
    "printable sudoku for kids" moved off the hub to a planned T20b row.
  - Sets (seeds 2101–2405, date 2026-11-05): each level page one per page (4 puzzles), 4 per
    page, 6 per page and a 24-puzzle pack 4 per page; the hard page adds expert one per page
    and mixes hard and expert in its 6-up sheet and pack. Hub: a sampler (easy, medium, hard
    on one sheet), 24 puzzles 4 per page (two sheets each of easy, medium, hard), large print
    (6, one per page, easy then medium). Blank: 1, 2, 4 and 6 grids, one page each.
  - Set model: `PrintableSet` is now a union (`wordsearch`, `sudoku`, `sudoku-blank`).
    Sudoku `difficulty` is one level or a list run in even blocks (24 over three levels: 8
    each); `puzzles` must fill whole sheets. Puzzle N is job item `puzzle-N` at its block's
    level, as in the maker. Puzzles are verified (one solution, re-rated at the right
    level) and fingerprinted (goldens) like the word searches.
  - Sampler: three on a sheet, laid out two over one (the 2 × 2 cells, the third centred),
    allowed for printables only (`PRINTABLE_SHEET_COUNTS`); the maker keeps 1, 2, 4, 6. A
    mixed sheet names each puzzle's level on its label ("Puzzle 2 · Medium") and only the
    title in the heading; a sheet of one level keeps "Sudoku · Hard". Numbers run on across
    a pack's sheets; one-per-page packs number their headings ("Puzzle 3: Sudoku · Easy").
  - Answers: every puzzle sheet, then a mirrored answer sheet for each (the maker's sheet
    rule). Tested: same strokes in the same places, same labels, puzzle pages carry only
    the givens and answer pages every cell of each puzzle's own solution. Blank PDFs have
    no answers and no digits (tested), and embed only the heading and credit fonts.
  - Cards: Level, Per page, Puzzles (blank: Per page, Pages), For, and "Includes answer key"
    (on page 2 for a one-sheet set, else at the back; not on blank grids). `sellers` is now
    optional in `printablePages`: only the hub has one ("Make a sudoku book for KDP").
  - Book preset `sudoku`: 8.5 × 11, 120 puzzles, mix 34/33/33 easy/medium/hard, easiest
    first, 2 per page, solutions at the back; no blocking issues (94 pages).
  - "Get new puzzles" on each level page opens `/sudoku-generator?level=<level>`. The
    generator guide links the hub as "printable sudoku"; the hub links back as "free sudoku
    generator for commercial use". Technique names in the copy come from the rater's bands
    (`techniqueList`, `TECHNIQUE_NAMES`, new helper tested), never typed.
  - Fixes found on the way: the OG integration and check:seo's per-page pass read only
    top-level HTML, so nested pages got no image and the "image no page makes" check missed
    it; both now walk subfolders. The printables tests regenerated each set up to six times,
    enough CPU to time out unrelated 5 s PDF tests in the full run; they now make each set
    once (the goldens pin the puzzles).
  - Copy (`reviewed: false`), rendered guide words: hub 749, easy 462, medium 484, hard 527,
    blank 346, plus 4–6 FAQs each. Similarity (5-word runs, level words masked, share of the
    smaller page): bodies at most 0.7% for any pair, 2.1% with the frontmatter.
  - Measured: build 17.7–21.2 s before, 31.5–32.0 s after (two runs each, about 12 s more);
    the 20 new sets add 3.98 MB to `dist/printables` (PDFs 1.1 MB, 11–57 KB each; previews
    14–46 KB; pins 89–139 KB). Lighthouse at 375 px (all five) and 1280 px (hub):
    performance, accessibility and best practices 100, SEO 69 only for the pre-launch
    noindex. axe: 0 violations at 375 and 1280 px, light and dark, on all five. Without JS
    every preview loads and every download returns 200. Deployed: the five pages, their OG
    images and all 80 files return 200; PDFs `max-age=86400`.
- Large print word search (T21, 9 November 2026):
  - Housekeeping: three `wrangler pages dev dist --port 8788` trees left by the T18b, T19 and T20
    sessions (30 October, 4 and 5 November; hung, no longer answering) were stopped; `astro
    preview` servers from other projects were left alone. Rule (CLAUDE.md Gotchas): browser checks
    start their own server on a free port and stop it when done. Backlog: a content-addressed
    printables build cache, once a full build passes about 60 s.
  - Jumbo print: `minLetterPt` and `minBankPt` on `fitWordSearch` / `drawWordSearch` (and the
    page model, the printable pack) raise the style's floors and never lower them; `JUMBO_PRINT`
    (`guards.ts`) is 24 pt grid letters and an 18 pt word bank. Used with large print, so headings
    stay Atkinson Bold 24 pt and the 16 pt rule still holds for everything else. The fit check
    refuses a grid that can't reach 24 pt and names the largest that can (tested on A4 with
    15 × 15). A set opts in with `jumbo: true`, which needs `largePrint` and full answer pages
    (key thumbnails are smaller). The harness's `minText: { letters, other }` checks single-letter
    text items (the grid) and every other item but the credit line. A large-print 10 × 10 grid
    already reaches 32.3 pt on Letter and 31.3 pt on A4 (the 54 pt cell cap); jumbo is the
    guarantee, and the fit check holds any later jumbo set to it.
  - Set validator: every word of a set's lists must fit its grid (the engine throws otherwise):
    "word list "garden" has words of 11 letters, too long for a 10 × 10 grid".
  - Word lists (`reviewed: false`, audience all, at most 12 letters each): nostalgia (40; everyday
    things from the past, no brands or titles), birds (40), travel (40), music (40; instruments
    and terms). The blocklist caught "Pocket Watch" (a blocked substring); it became "Cuckoo
    Clock". "Sewing Machine" (13 letters) became "Thimble"; travel's "Postcard" and "Picnic"
    became "Map" and "Day Trip", so the five large print themes share no word or substring.
    They join the maker's and the builder's theme lists automatically (the catalog).
  - Sets (seeds 3101–3109, date 2026-11-09, Letter and A4, one per page, full answer pages, all
    large print, audience "Adults and seniors"): easy (animals, 11 × 11, 10 words), medium
    (ocean, 14 × 14, 14), jumbo (kitchen, 10 × 10, 8), nostalgia, birds and music (easy,
    12 × 12, 10), garden (medium, 13 × 13, 12), travel (medium, 14 × 14, 12), and a pack of 12
    (easy, 12 × 12, 10 words, two each of nostalgia, birds, garden, travel, music and kitchen,
    the 12 answer pages at the back). "Mixed" read as mixed themes; one level keeps the pack easy.
  - Page `/large-print-word-search` (PrintablesLayout): H1 "Large print word search printables
    for seniors", title "Large Print Word Search Printable PDFs, Free with Answers"; 869 guide
    words plus 6 FAQs (`reviewed: false`); FAQPage, CollectionPage/ItemList and BreadcrumbList
    JSON-LD from the layout. Numbers in the copy come from code (`LARGE_PRINT_MIN_FONT_PT`,
    `JUMBO_PRINT`, the sets, `HOME_MARGIN_IN`). No health or medical claims; "with dementia"
    appears nowhere (the FAQ about it was left out rather than risk the wording). The new copy
    rule is in CLAUDE.md conventions. OG image: the jumbo preview (big letters read at card size).
  - "Get new puzzles": `/word-search-maker?theme=nostalgia&lp=on` (the maker's URL already had
    `lp`). Seller block to `/book-builder?preset=large-print-word-search` (8.5 × 11, large
    print, compact answers, blank pages blank, 100 easy 13 × 13 puzzles over nostalgia, birds,
    garden, travel and music; no blocking issues, tested).
  - Links: nav.ts marks the page live, so the Christmas copy's and the sudoku hub's `NavMention`
    and the Christmas related card turned into links (checked in the build). `PrintableCard`
    adds "More puzzles like this: large print word search printables" to a large-print word
    search card on another page (the Christmas large print card). The maker guide's large print
    section names the page with `NavMention`.
  - Measured: build 33.1–33.4 s before (the T20 commit, built in a worktree on the same
    machine), 37.8–39.1 s after (about 5 s more, well under the 60 s cache threshold);
    36 new files add 2.02 MB to `dist/printables` (PDFs 16–21 KB single, 70–83 KB the pack;
    previews 31–43 KB; pins 124–144 KB). Lighthouse at 375 and 1280 px: performance,
    accessibility and best practices 100, SEO 69 only for the pre-launch noindex (93 KB
    transferred at 375 px, 139 KB at 1280). axe: 0 violations at both widths, light and dark.
    Without JS every preview loads and all 18 downloads are plain links; all 38 page, file and
    pin URLs return 200 locally.
- Owner decisions after T21 (9 November 2026):
  - The mixed-theme easy pack (12 puzzles over six themes, one level) is accepted as built.
  - The dementia FAQ stays out deliberately: no "with dementia" wording anywhere (the rule in
    CLAUDE.md conventions and the large print row of `docs/seo-map.md`).
  - Jumbo made visibly bigger than easy: `JUMBO_PRINT` is now letters 36–40 pt (`minLetterPt`
    36, new `maxLetterPt` 40, which raises the word search cell cap above large print's 54 pt
    for jumbo only) and the bank at 18 pt or more. The word search engine accepts 8 and 9 per
    side (`ENGINE_MIN_GRID_SIZE`; no existing seed changes, CHANGELOG); the makers and the
    builder keep 10–25 (`MIN_GRID_SIZE`), and sets may go under 10 only with `jumbo`. Sets'
    new `maxLetters` uses only a list's shorter words (the validator counts what is left and
    checks the longest fits). The jumbo set is now kitchen, 8 × 8, 6 words of at most 6
    letters (seed 3103 kept): letters 40 pt on Letter, 39.2 pt on A4 (easy's 11 × 11: 29.5),
    tested at least 1.25 × easy's. A jumbo fit failure names grids down to 8 × 8. Easy and
    medium large print keep the 54 pt cap. The page copy's sizes follow `JUMBO_PRINT`.
- Printable mazes (T22, 9 November 2026):
  - Pages: `/printable-mazes` (hub, lead "printable mazes for kids") and `/printable-mazes/5-year-olds`,
    `/7-year-olds`, `/adults` from one route (`printable-mazes/[age].astro`, entries
    `printable-pages/printable-mazes/<age>.mdx`). Breadcrumbs Home › Printable mazes › For 5 year
    olds. nav.ts: the hub joins `printablePages` (footer); the three subpages are
    `mazePrintablePages` (live, sitemap, out of the footer), like the sudoku pages. "printable
    mazes for adults" and "printable mazes hard" moved from the hub's row to a new adults row.
  - Set model: a `maze` type with `mazes`, a list of kinds (squares `kids`/`adults`, level, cols,
    rows, algorithm, endpoints) run in even blocks like sudoku levels; sheets of 1, 2, 4 or 6, and
    the mazes on one sheet must share squares, level, size and endpoints (algorithms may differ:
    the 7 year olds' two-maze sheet has one of each). `largePrint` must be false. Maze N is job
    item `puzzle-N`, as in the maker. Packs render every puzzle sheet, then mirrored answer
    sheets; `fitMazeSheet` gained `firstNumber` so numbers run on ("Puzzle 3: Maze · Easy" on a
    one-per-page pack). The preview SVG draws the maze page model (walls one path, arrows, grey
    path on answers), the pin says "Easy · 8 × 10" or "10 mazes".
  - Sets (seeds 4001–4304, date 2026-11-09, Letter and A4): sampler (kids easy 8 × 10 backtracker,
    kids medium 11 × 14 Wilson, adults hard 32 × 43 farthest; one per page). 5 year olds (kids
    easy, backtracker, corners): one 8 × 10, two 8 × 10 on a sheet, a pack of 10 (five 7 × 9, then
    five 9 × 11). 7 year olds (kids medium): one 11 × 14 Wilson, two 8 × 15 on a sheet (backtracker
    and Wilson), a pack of 10 at 11 × 14 (five backtracker, then five Wilson). Adults (Wilson):
    hard 40 × 52 farthest one per page, four medium 20 × 21, six medium 22 × 10, a hard pack of 12
    growing 32 × 43, 36 × 48, 40 × 52 (four each).
  - Fit limits that shaped them: two kids' mazes side by side hold at most 8 squares across
    (Letter and A4), so the 7 year olds' two-maze sheet is 8 × 15, narrower than the kids' medium
    preset (10–12 across); six adults' mazes to a sheet hold at most 10 rows on Letter, so the
    six-maze sheet is 22 × 10 (labelled medium for its Wilson paths and corner Finish, smaller
    than the medium preset). Everything else sits inside its preset's range.
  - Tests: every maze verifies (perfect, its run's settings), no maze twice; pages pass the
    harness; square sizes measured from the drawn walls are at least the audience's minimum;
    answer sheets mirror their puzzle sheets (same strokes, labels); each answer path's box spans
    the openings and its solution's square centres; the drawn path starts and ends at the
    openings and visits solution squares in order; PDFs byte-identical; goldens.
  - "Get new mazes": `/maze-generator?aud=kids&level=easy`, `?aud=kids&level=medium`,
    `?aud=adults&level=hard` (the maker's URL already had both). Book preset `kids-mazes`:
    8.5 × 11, kids' squares, easy 40 two to a page, medium 30 and hard 20 one to a page (two
    kids' medium or hard mazes don't fit side by side; tested), solutions at the back, no
    blocking issues. The maze generator guide links the hub as "printable mazes for kids"; the
    hub links back as "free maze generator for commercial use" and lists every subpage's sets
    (from the catalog, by anchor).
  - Copy (`reviewed: false`), rendered guide words: hub 866, 5 year olds 477, 7 year olds 492,
    adults 476, plus 5–6 FAQs each. Similarity (5-word runs, age, audience and level words
    masked, share of the smaller page): guides at most 1.5% for any pair; whole pages (intro,
    cards' intro, calls to action, guide, FAQ; not the related cards or dates) at most 2.7%. No
    developmental or educational claims; each age page says every child is different.
  - Measured: build 39.9 s before (the housekeeping commit), 44.4–44.9 s after (three runs, under
    the 60 s threshold); 44 new files add 2.46 MB to `dist/printables` (PDFs 16–238 KB, previews
    17–50 KB, pins 91–158 KB) and four OG images 231 KB. Lighthouse at 375 px (all four) and
    1280 px (hub): performance, accessibility and best practices 100, SEO 69 only for the
    pre-launch noindex (58–98 KB transferred). axe: 0 violations at 375 and 1280 px, light and
    dark, all four, no sideways scroll. Without JS every preview loads and all 33 file and pin
    URLs return 200.
- Owner fixes after T22 (9 November 2026):
  - 7 year olds’ two-maze sheet stays 8 × 15 (two kids’ mazes side by side hold at most 8
    squares across); its card now says so: title “Two smaller mazes for 7 year olds”, description
    “2 smaller mazes per page, 8 × 15 squares each, so both fit side by side…”. The page’s sets
    intro and FAQ say “smaller” too.
  - Adults’ six-maze sheet (22 × 10, smaller than the medium preset) is “Quick”, not “Medium”:
    maze runs take an optional `label` (1–20 characters) that replaces the level word on the
    PDF heading (“Maze · Quick”), the preview, the pin’s page and the card’s Level
    (`mazeRunLabel`); runs on one sheet must share it. The run keeps `difficulty: "medium"`, so
    the mazes are unchanged (the golden fingerprint, which includes the level word, changed;
    with “Medium” put back it is the old value). Adults page: H1 “Printable mazes for adults,
    quick to hard”, description, sets heading and intro, an FAQ answer and two guide lines
    follow; the hub’s line says “quick and medium sheets of six or four”.
  - Set order: every set file has `order` (whole number from 1, unique per page; the catalog
    throws on a clash). Page frontmatter lost `sets`: a page’s cards are the sets whose `page`
    is that page, by `order` (`setsForPage`), and the maze hub’s “Every printable maze” list
    uses the same function, so the hub and each subpage read alike (before, the hub listed by
    file name and showed the adults’ page as 4, 6, hard, pack against the page’s hard, 4, 6,
    pack). `hub-order.test.ts` renders the hub’s MDX and compares its anchors per subpage with
    `setsForPage`, and checks each page numbers its cards 1, 2, 3… with no gaps.
- 4 × 4 and 6 × 6 kids' sudoku (T20b, 9 November 2026):
  - Engine (`docs/engines.md`, "Small grids"): `size` 9 | 6 | 4 (6 × 6 boxes are 2 rows by
    3 columns); the small grids come in easy and medium, both singles-only. Clue ranges:
    4 × 4 easy 8–10 (score ≤ 11), medium 6–7 (≥ 12); 6 × 6 easy 18–22 (≤ 22), medium 12–15
    (≥ 24). The score is close to empties + 3 on grids this small, so the clue count carries
    the level. 9 × 9 output and settings are unchanged (no `size` key), still outputVersion 1;
    all 196 earlier printable files were byte-identical after the change.
  - No repeats: a 4 × 4 deck of all 288 grids, shuffled per job (maker sheet, book section
    and variant, printable set), so items stay independent (the maker caches them one by
    one) and the first 288 get different solutions; plus a job-level guard in `runJob` that
    remakes any repeated sudoku from `deriveSeed(seed, 'repeat-N')`. A 100-puzzle 4 × 4
    section gets 100 different puzzles on 100 different solution grids. Per-section limit for
    4 × 4: 288 (a blocking issue by the count; the builder's count field stops there).
  - Renderer: thick lines on box boundaries by `boxCols`/`boxRows`, cells may grow past
    `maxCell` (×1.25 for 6 × 6, ×1.5 for 4 × 4), a sheet holds one size. Headings name the
    size: "Sudoku · 4 × 4 · Easy" (`sheetLevelLabel`).
  - Maker: "Grid size" (9 × 9 default, 6 × 6, 4 × 4) before Difficulty, which follows it
    (hard or expert become medium on a small grid); URL `size=4|6`; files
    `easy-4x4-sudoku.pdf`.
  - Builder: sudoku sections get `size` (default 9) with a Grid size control; the
    how-to-play page names the book's sizes and draws the largest grid's box (2 × 3 missing
    a 5, 2 × 2 missing a 4). Preset `kids-sudoku` (seed 2123, 8.5 × 11): 60 4 × 4 four a page,
    then 60 6 × 6 two a page, each half easy, half medium, easiest first; no blocking issues,
    and its PDF exports byte-stable with no puzzle twice (tested).
  - Printable sets: sudoku sets take `size` (one, or several in even blocks with the levels
    running inside each block; a sheet never mixes sizes). Five sets on `/printable-sudoku/kids`
    (seeds 5001–5005, Letter and A4): 4 × 4 easy and medium (12 each, 6 a page), 6 × 6 easy and
    medium (8 each, 4 a page), a pack of 24 (6 easy and 6 medium 4 × 4, then the same in
    6 × 6, 4 a page). Cards gain a Grid fact; alt text names the first page's grid.
  - Page `/printable-sudoku/kids` (reuses `printable-sudoku/[level].astro`; breadcrumb "Kids"):
    H1 "Printable sudoku for kids, 4 × 4 and 6 × 6", title "Printable Sudoku for Kids, 4x4 and
    6x6 with Answers"; 701 rendered guide words, 5 FAQs (`reviewed: false`). "Sudoku printable"
    stays out of the title and H1 (the hub's lead). Ages only as loose suggestions; no
    learning or developmental claims. Similarity (5-word runs, level, size and audience words
    masked, share of the smaller page): guide against the hub 4.4% by a rough extraction that
    also catches the seller and related cards and markup (one prose run, "row, column or box,
    or a"); against easy 1.5%, medium 0.8%, hard 0.7%, blank 1.1%. Whole pages at most 5.2%
    (easy), mostly card wording. "Get new puzzles": `/sudoku-generator?size=4&level=easy`.
    The hub's level list and the easy page's kids FAQ link here.
  - Measured: build 46.7–47.5 s (three runs, under 60 s; 44.4–44.9 s after T22); 20 new files, about
    1.0 MB. Lighthouse at 375 px: kids page 100/100/100, generator 99/100/100, SEO only
    the pre-launch noindex. axe 0 violations on both at 375 and 1280 px, light and dark, no
    sideways scroll. Browser: the size switch regenerates (4 × 4 shows four rows of text),
    the URL restores size, level and count, Download gives a valid two-page PDF. Without JS
    all 5 previews load and the 10 PDF links work; all 20 files and pins return 200.
- T20b decisions accepted (owner, 10 November 2026): headings that name the grid size on
  single puzzles ("Sudoku · 4 × 4 · Easy"); the kids set sizes and pack order; the
  `kids-sudoku` preset; the 288-puzzle cap for 4 × 4 sections; fixed clue counts for small
  medium puzzles.
- KDP cover template generator (T23, 10 November 2026):
  - KDP re-check: "Create a paperback cover", the submission guidelines and the low-content
    page give the same values as `src/lib/kdp` (bleed, the width formula, all five spine
    factors, spine text from 79 pages, 0.0625" clearance and fold variance, 0.125" safe
    inset, the 2 × 1.2" barcode box in the lower right). Nothing changed; the cover tables
    (`COVER`, `BARCODE`, `INK_PAPERS`) carry `COVER_VERIFIED_ON` (2026-11-10), the others keep
    `VERIFIED_ON`; the cover and spine guides show the new date (`kdp.coverVerifiedOn`).
    Notes in `docs/kdp-rules.md` (the submission page's 0.25" from the file edge matches our
    0.125" bleed + 0.125" inset; KDP's cover calculator form says 24–830 pages, the help
    pages 828: kept 828).
  - Geometry: `coverTemplate()` in `src/lib/cover/template.ts` (pure; inches, y down from
    the top-left): everything from `coverSize()` plus label positions measured with the PDF
    font metrics, so the PDF, PNG and SVG draw one layout. `src/lib/cover/drawing.ts` turns it
    into one list of rects, lines and texts with colours; three writers draw that list.
    Tested against `coverSize()` for 7 cases, and every trim × paper × (min, 80, max) pages
    for labels inside their regions, no overlaps, clear of the barcode box.
  - Barcode position: KDP publishes the size and corner only, so the box sits at the corner
    of the back safe zone (as the diagram has since T9b) and says "Approximate position".
  - Colours (one per area, each also named on the template and in its legend, never colour
    alone): bleed red tint, trim blue line, folds purple dashed with a purple spine tint, safe
    zones green dashed (the spine text area too, from 79 pages), barcode amber. Labels name
    sizes in inches (4 decimals) and mm (2 decimals). Spine label turned to read top to
    bottom, only when the spine is wide enough (9, 8 or 7 pt). Guide note in the back cover's
    lower left: "Guide only: hide or delete this layer before exporting your cover."
  - PDF: a `'template'` mode on `PdfPage` (`mode` constructor argument; `addTemplatePage` in
    `src/lib/pdf/template-page.ts` is the only way to get one). It allows `color` (RGB,
    optional opacity through an ExtGState) on strokes, fills and text; every other guard
    stays (0.75 pt lines, 7 pt text). Interior pages throw on any colour (tested), and
    `template-mode.test.ts` scans the source: only `cover-template.ts` adds template pages,
    only the PDF host imports it, no interior, book or printable code passes a colour. Also
    new, both modes: `dash` on strokes, `turn: 'clockwise'` on text. Interiors are unchanged
    (every golden and printable byte test still passes). MediaBox = the full cover in points;
    Geist Regular, Medium and SemiBold embedded as subsets; 23 KB.
  - The PDF is made in the PDF worker (`export-cover-template` request, protocol version 3,
    `createPdfClient().exportCoverTemplate`), not on the main thread. First built on the main
    thread; the browser check then found Rolldown had moved its tiny runtime helper
    (`__export`) into the pdf-lib chunk (1.1 MB), which the shared signals chunk imported, so
    every island page would have loaded pdf-lib on view. A `codeSplitting` group can't pin
    the runtime (Rolldown doesn't pass it to group tests). Through the worker, the runtime is
    back in `rolldown-runtime` (same hash as the live site) and no page chunk imports pdf-lib.
    Worth a build check later (`docs/backlog.md`).
  - PNG: 300 DPI, each side `ceil(inches × 300)` (`coverPixels`, moved to `@lib/kdp`), pHYs
    11811 px/m, RGB on white or RGBA transparent. Drawn on a canvas in strips of at most
    4 million pixels (a quarter of iPhone Safari's ~16.7 million) and streamed into our own
    encoder (`src/lib/cover/png.ts`: CRC-32 and chunks around the platform's
    `CompressionStream('deflate')`, no dependency; 1.77 KB minified, 1.0 KB gzipped; the PNG
    chunk with the canvas drawing is 3.8 KB, 2.0 KB gzipped). Two fixes from the browser
    check: the strip canvas asks for `willReadFrequently` (Chrome moves a GPU canvas to the
    CPU after its first read, so strips 2+ rasterised differently), and pixel positions snap
    to 1/64 px before the strip's top is taken off (float rounding moved one fill edge by a
    unit). Strips then match a single pass byte for byte in Chrome and WebKit (6 × 9, 15
    strips). Labels use the page's Geist (`document.fonts.load` first).
  - The largest real cover is 8.27 × 11.69 in at 730 pages on cream (5585 × 3582 px, 20.0
    million pixels), larger than 8.5 × 11 at 550 on cream (5588 × 3375, 18.9 million). Both
    made in headless Chrome under an emulated 16.7 million pixel canvas cap (largest canvas
    4.0 million) in about 0.5–0.9 s, and in Playwright WebKit 27.2 (PNG on white, transparent
    PNG, PDF and SVG). Not tested on a real iPhone.
  - SVG: same list, transparent, viewBox in points with the size in inches on the root; about
    5 KB. File names `kdp-cover-template-<trim>-<pages>-pages-<paper>.pdf|png|svg`, with
    `-transparent` on the transparent PNG.
  - UI: `CoverTemplateDownloads` (shared): a titled block under the cover calculator's result
    (PDF, PNG on white, Transparent PNG, SVG; the PNG pixel size under them), and a disclosure
    "Download cover template (PDF / PNG)" in the builder's review (beside "Open the cover
    calculator for this book", from the report's final page count, trim and paper) and in the
    page count planner's results. The template code loads on click (`import('@lib/cover/export')`;
    tested in `pdf-chunk.test.ts`, checked in the browser); `saveFile` moved to its own module
    so the cover page doesn't pull the PDF client in.
  - Copy (`reviewed: false`): H1 "KDP cover calculator and template generator", title "KDP
    Cover Calculator and Cover Template Generator"; H2s "The KDP cover template generator"
    (H3 "What each colour means"), "Using the KDP book cover template in Canva" (keeps the old
    anchor), "A KDP paperback cover template in other apps", "Remove the template before you
    upload"; FAQs on getting a KDP book cover template, hardcovers and uploading the template.
    About 600 words net with the FAQs (the old Canva steps replaced), a little over the 300–500 asked. Canva's help pages
    answered our fetch with 403; the steps (Custom size in px, Transparency on the toolbar,
    Share → Download → PDF Print) come from its help pages through search results, and the
    rest stays general (no lock step, no size limit). JSON-LD WebApplication description names
    the template.
  - Measured (preview build): axe 0 violations on the cover calculator, builder and hub at
    375 and 1280 px, light and dark, disclosures open, no sideways scroll. Lighthouse at 375
    and 1280 px: 100/100/100, SEO 66 only for the pre-launch noindex. No CSP violations on
    any download (blob: downloads need no new source).
- T23 follow-ups (10 November 2026, before T24):
  - Canva in inches: Canva's help pages list custom sizes of 40 × 40 to 8000 × 3125 px, so a
    pixel-sized 8.5 × 11 in cover (3375 px tall at 300 DPI) is refused. The guide's Canva steps
    and the download block now say: create the design in inches at the full cover size the
    calculator shows, upload the 300 DPI PNG and stretch it to fill the page as the top layer.
    One link to Canva's custom size help page (`CANVA_SIZE_HELP_URL` in
    `CoverTemplateDownloads.tsx`, imported by the guide). The calculator's Pixels row no longer
    says the pixel size is for Canva. Not yet tried in Canva itself (owner, `docs/launch.md`),
    nor the largest PNG on a real iPhone (added to the phone test).
  - Post-build bundle check (`scripts/check-bundle.mjs`, `npm run check:bundle`, in CI after
    check:seo): for each built page, the scripts it loads before any interaction (island
    component and renderer URLs, module script src, inline module imports, modulepreloads)
    and their static imports, walked through dist/. Dynamic `import()` and `new Worker(new
    URL(...))` are not followed. Chunks are recognised by a string only that code holds
    (pdf-lib `PDFDocument`, fontkit `Unknown font format`, `pdf.worker-` by file name, the
    template's `GUIDE_NOTE`, the `kdp-cover-template-` file names, the PNG encoder's `IHDR`,
    the template PDF's subject line), not by chunk name, since Rolldown names a chunk after
    any of its modules and moves code between chunks. Each signature must match some built
    chunk, so a renamed string fails the check. Proved by a static import of
    `coverTemplatePdf` in `CoverTemplateDownloads`: 45 problems on 30 pages, with the same
    Rolldown move T23 found (`signals.module` → the cover-template chunk on every generator
    page); reverted. The vitest source walk (`pdf-chunk.test.ts`) stays: it catches the
    mistake before a build, this one catches the bundler.
- Book builder page-by-page preview (T24, 10 November 2026):
  - One drawing, two outputs: the renderers now draw on a `DrawSurface` (`src/lib/pdf/surface.ts`,
    no pdf-lib: `path` and `text`; lines, polylines, rectangles and fills moved there from
    `PdfPage` unchanged, so every surface gets the same calls). `PdfPage` extends it;
    `DisplayList` records calls and replays them; `svgPage` writes a list as SVG shapes. The
    book's per-page drawing moved from `render.ts` to `src/lib/book/page-drawing.ts`
    (`drawBookPage`, leaf imports only); `renderBook` records each page and replays it onto
    the PDF page. The PDF is unchanged: sha256 goldens for the seven render cases, recorded
    before the change, pass, as do every printable and maker golden. `template-mode.test`
    exempts `surface.ts` (it now holds the colour types), and the SVG writer refuses colour.
  - Agreement test (`page-drawing.test.ts`): five books (mixed sections with start-on-right
    blanks and solutions, large print with notes blanks and the credit, large-print compact
    answers, 6 × 6 and 4 × 4 sudoku with per-section numbers, no page numbers), every page:
    same size, same texts in order (font, size, shade, role, baseline to 0.01 pt), same
    paths in order (stroke, fill, role, bounds where no square caps or curves).
  - Puzzles: on demand, export-exact. A subset job gives the same puzzles because seeds
    follow labels, except two cases found reading `run-job.ts` and `bookOrder`: easiest-first
    sudoku sections (sorted by the whole section's ratings: any page needs all of it) and
    4 × 4 / 6 × 6 sudoku (the job remakes a repeat of an earlier one of its size, so the
    preview's job includes every earlier one of that size, cached or not, and the cache key
    hashes them). Proved with a 340-puzzle 4 × 4 section whose full job remakes some
    puzzles: the test fails without the rule. Consequence: rerolling a small-sudoku section
    also remakes later small-sudoku sections of the same size in the preview (their puzzles
    may truly change); every other reroll or setting change remakes only its own section.
  - Views in view first, the next view prefetched; a job for a view left behind is aborted
    (the client then starts a fresh worker). Items that fail (a word list still loading)
    are shown as "couldn't be made" for that key; a new key retries.
  - Layout: in the review, after the report. Spreads from 48rem (two 6 × 9 pages fit at
    768 px), single pages below. Toolbar of 6px tool buttons, a page field, "Show margins"
    switch, jump buttons. The overlay is its own SVG on top of the paper (outside the
    paper's grayscale filter, so its colours stay): black trim (paper ink, so it shows in
    dark mode too), dashed link content box, violet gutter labelled "Gutter", amber band,
    named in a legend. Page map: 24 × 32 px blocks (axe's 24 px target size), front matter
    link-soft, puzzles ink, solutions mute, blank hatched (`blank-hatch`), a gap between
    spreads, one tab stop, the page in view outlined. New tokens `paper-rule` (30%) and
    `paper-light` (15%) for the notes lines and light fills; icons chevronLeft,
    chevronsLeft, chevronsRight.
  - Loading: the preview's code (24.5 KB, 10.1 KB gzipped: the preview, page drawing,
    renderers and SVG writer not already on the page) loads when the review comes within
    800 px of the screen (`PreviewSlot`, IntersectionObserver; at once without it). First
    built into the island: +24.6 KB raw, +9.2 KB gzipped on the builder's first load and
    Lighthouse mobile 91 against the pre-T24 build's 93 on the same machine. Lazy: first
    load 212.8 KB / 87.1 KB gzipped (pre-T24 210.0 / 85.2), mobile 93–94, desktop 100.
    The page map isn't virtualised (at most 828 pages; one tab stop).
  - Measured (headless Chrome 1280, preview build, sample book plus a maze section, 120
    pages): first puzzle spread 64–83 ms from the jump, worker start included; a spread from
    cache 38–61 ms; the prefetched next spread 43–97 ms; the solutions spread 377–385 ms.
    Jobs counted through the Worker: front matter none; a jump to the maze section made
    its spread's 2 puzzles, then the next spread's 2; a reroll of section 2 made only
    `s2-v1-*` items. axe 0 violations at 375 and 1280 px, light and dark, margins on.
    Lighthouse /book-builder: 1280 100/100/100, 375 93–94/100/100 (the same machine gives
    the pre-T24 build 93; T23's 100 was another run), SEO 66 only for the pre-launch noindex.
- Pre-launch audit (2026-11-22, one read-only reviewer: build, browser flows, axe, CSP, PDFs).
  - Word search filler failures are seed luck: the large-print preset's puzzle 24 never
    exported. The engine throws `WordSearchFillError` for them and `runJob` retries from
    `deriveSeed(seed, 'repeat-N')`, as with sudoku repeats. Only items that used to fail
    change, so no golden or `outputVersion` moves. `presets-generate.test.ts` runs every
    preset and the sample book through `planJobs` + `runJobNow`: re-run it after a
    blocklist edit.
  - Spine and cover lengths show 4 decimals everywhere (`COVER_INCH_DECIMALS`,
    `formatCoverInches`, `formatCoverSize`); margins keep 3.
  - Every pages.dev host answers `X-Robots-Tag: noindex` (`_headers` host rules), because
    preview deployments stay reachable after launch.
  - `check:seo` fails on a `style="…"` attribute in built HTML (the CSP refuses it);
    `ProgressBar` sets its fill's `scale` through CSSOM.
- Pre-launch audit, owner decisions (2026-11-24).
  - Filler failures (item 2) get their own copy, never naming the word: `runJob` gives a
    `WordSearchFillError` left after every reseed the code `filler` (item error, and the fatal
    code when it stops the job), the book export carries it as `PdfExportError('filler')`
    with the puzzle's printed label (`puzzleLabel`: word search sections keep the generated
    order) and its section, and `toolError` says “Puzzle 24 kept hiding a word we keep out of
    puzzles. Press “New puzzles for this section” …” (title names the section) or, in a
    maker, “This puzzle kept hiding … Press “New puzzle” to try again.” The refill-cap error
    stays an `engine` error: no real blocklist reaches it.
  - Builder FAQ “Does it make the cover too?” (item 6): not the artwork; the review panel
    gives the full-wrap size and the cover template download, linked to
    `/kdp-cover-calculator#cover-template`.
  - Terms (item 7): the makers' “Made with” line is optional, the printable PDFs include it,
    and neither is a condition of use. Terms stay `reviewed: false`.
  - Content licence (item 9): `LICENSE-CONTENT` at the root is the official CC BY 4.0 legal
    code (creativecommons.org `legalcode.txt`, unchanged) under a header naming
    `src/content` and `data/wordlists`; the footer and the README link it, and
    `licences.test.ts` checks the file, its header and both links.
  - www (item 10): the bare domain is the one address; `www.<domain>` is a proxied DNS
    record plus a zone Redirect Rule (301, path and query kept) to it, not a Pages custom
    domain (`docs/launch.md`). `site.test.ts` refuses a `www.` domain.
- About, Contact and legal pages in the owner's Stockade style (2026-11-24).
  - House style for `src/content/info` (`PageLayout`): a small sentence-case `label` above the
    H1 ("About", "Contact" or "Legal"; the one place DESIGN.md allows a label over a heading),
    the H1, "Last updated: Month D, YYYY" on Legal pages only, an optional intro, then the
    body. The "In short" summary box is gone (Overview sections replace it). Breadcrumbs stay
    (BreadcrumbList JSON-LD). Wording follows the structure of Stockade's pages, rewritten for
    this site and checked against the code; all five stay `reviewed: false`.
  - Pages: `/about` (tagline H1, "About this project" with the honest limits: paperback only,
    three puzzle types, A–Z word searches, the template isn't artwork, big books are made on
    your device; "What the site gives you" as `InfoCards`; "Not affiliated with Amazon"; "Get
    in touch" pill to /contact), `/contact`, `/privacy` (absorbs `/cookies`: `public/_redirects`
    301s `/cookies` to `/privacy#cookies`, checked by `redirects.test.ts` and in
    `wrangler pages dev`), `/terms` ("Terms of service"), `/disclaimer` (new, an "Important"
    `Callout`; the KDP check dates come from `KDP_VALUES`). No page shows the owner's name any
    more (`site.test.ts`); `owner.name` is only the LICENSE copyright line.
  - `site.governingLaw` is removed: the Terms use Stockade's general "applicable laws" wording
    (launch.md: optionally name a jurisdiction after legal review). Placeholders that still
    block `indexable`: `owner.name`, `owner.email`, `domain`.
  - `site.feedbackFormUrl` (null): set, `/contact` embeds the Google Form (an iframe with a
    title plus an "Open the form in a new tab" link, `FeedbackForm.astro`), the CSP's
    `frame-src` gains `https://docs.google.com` (`siteFeatures.form`, `astroCsp`), and /privacy
    renders its Google Forms paragraph (`<SiteFeature when="form">`). Null: email and GitHub
    only, with "Email us" in place of "Prefer email?". Checked with a throwaway build.
  - Email obfuscation is ours: `ContactEmail` writes the address and its mailto as HTML
    character references (decimal and hex alternating, `obfuscate-email.ts`), so it works
    without JavaScript and never appears in plain text in the HTML. Cloudflare's Email
    Obfuscation must be off (it injects a script the CSP blocks); launch.md lists it with
    Email Routing for `hello@<domain>`.
  - Privacy: the ads sections (AdSense, Consent Mode, advertising cookies, Google's required
    disclosures, opt-outs, scope) render only with ads on and keep the `TODO(owner, AdSense)`
    marker until the consent tool is chosen. Usage data and the Cloudflare analytics section
    render only with the token set. Fonts are self-hosted, and the page says so.
  - Footer: Product (makers, builder, calculators, guides), Printables (kept, so the printable
    pages keep their site-wide links), Company (About, Contact, GitHub), Legal (Privacy, Terms,
    Disclaimer); the copyright line keeps the licences ("All rights reserved" would be untrue
    for open source), and the Amazon disclaimer is the bottom note. `nav.ts`: `companyNav` and
    `legalNav` replace `footerNav`.
  - Prose's h2/h3 rules now skip `.not-prose` content (through `:where`, so specificity is
    unchanged), as its link and list rules already did. The About cards needed it, and it also
    fixes EmbeddedTool's title, which Prose had been shrinking to body size with an 8-unit top
    margin.
  - Checks: axe 0 violations on all five pages at 375 and 1280 px, light and dark; Lighthouse
    mobile 100/100/100 on each, SEO 66 only for the pre-launch noindex.
- Company and legal pages without breadcrumbs; the owner's answers on the Stockade-style pages
  (2026-11-24).
  - `/about`, `/contact`, `/privacy`, `/terms` and `/disclaimer` (`PageLayout`) show no
    breadcrumbs and emit no BreadcrumbList JSON-LD, as on Stockade: the small label above the
    H1 ("About", "Contact", "Legal") does that job, and a one-step Home › Page trail on a
    page reached from the footer adds nothing. This replaces "Breadcrumbs stay" in the entry
    above; `PageLayout` lost its `link` prop. Every other page keeps both (tools, builder,
    guides, hubs, /guides, printables). `check:seo` enforces it: exempt rows have neither the
    `Breadcrumb` nav nor a BreadcrumbList, every other sitemap page but `/` has both.
  - Footer (item 1): the Printables column stays (the printable pages keep their site-wide
    links) and GitHub sits under Company, beside About and Contact, rather than in a column of
    its own.
  - Copyright line (item 3): no "All rights reserved". It would be untrue for an AGPL-3.0 app
    with MIT engines and CC BY 4.0 content; the line names the licences instead.
  - Privacy (item 4): the "Your rights" section (`/privacy#rights`) stays, though we hold no
    personal data from use of the site: it covers messages people send us and the EEA/UK right
    to complain to a data protection authority.
  - New owner tasks (in `docs/launch.md`, Before launch): create the feedback Google Form and
    set `feedbackFormUrl`; Cloudflare Email Routing for `hello@<domain>` before setting
    `owner.email`; turn off Cloudflare Email Obfuscation; the legal review notes (the Terms'
    general governing-law wording, the children's-privacy wording, AdSense's child-directed
    settings before ads).
- Stockade-style robots.txt (owner, 2026-11-24).
  - Generated from `src/config/indexing.ts`: `*` and the AI assistant and search crawlers
    (`ALLOWED_AI_CRAWLERS`: ClaudeBot, Claude-User, Claude-SearchBot) get `Allow: /` and
    `Disallow: /404`; the AI-training crawlers (`BLOCKED_AI_TRAINING_CRAWLERS`: Amazonbot,
    Applebot-Extended, Bytespider, CCBot, GPTBot, Google-Extended, meta-externalagent) get
    `Disallow: /`. Both lists are arrays there, to edit later. Applebot-Extended is added to
    Stockade's list; AI search and assistant crawlers stay allowed (they send visitors, and
    the puzzles are free to use anyway); training crawlers are blocked.
  - No `/500` line (no 500 page); paths without trailing slashes. /styleguide and /guides stay
    crawlable, since they rely on their noindex (T8b). Only the Sitemap line depends on
    `site.indexable`; it names `sitemap-index.xml` from `SITEMAP_FILENAME_BASE`, which
    astro.config.mjs passes to `@astrojs/sitemap` as `filenameBase`.
  - Tests and `check:seo` (on the built file): the exact output in both states, the Sitemap
    line naming the built index, and no Disallow in a non-training group covering a sitemap
    page or a noindex page (`hiddenPaths`, longest rule wins as in RFC 9309). Cloudflare's own
    AI crawler and managed robots.txt settings are an owner check in `docs/launch.md`.
- Owner details (owner, 2026-11-24): brand name **KDP Puzzle Maker** (`site.name`, the author and
  DESIGN.md; it was the placeholder "Puzzle Book Maker"), domain `kdppuzzlemaker.com`, contact
  `hello@kdppuzzlemaker.com`, the feedback Google Form's embed address (`viewform?embedded=true`).
  `owner.name` stays a placeholder for now. Every book PDF's goldens (`render.test.ts`) moved
  with the name: it is each book's Producer and Creator, and the copyright credit prints it with
  the host. `check:links` now decodes numeric character references, so ContactEmail's obfuscated
  `mailto:` is skipped like any other mailto link.
- Google Tag Manager and Google Analytics (owner, 2026-11-24): container `GTM-W444Q76B`
  (`site.googleTagManagerId`, feature `gtm`), next to the optional Cloudflare Web Analytics.
  - The owner's snippet (gtm.js by ID, the dataLayer, `gtag('js', …)`) runs in production only,
    after Google Consent Mode defaults (`src/config/gtm.ts`): with no cookie banner, every
    storage type is denied in the EEA, the UK and Switzerland (32 regions), analytics storage is
    granted elsewhere, and ad storage, ad user data and ad personalisation are denied everywhere.
    A consent banner is the later way to let EEA, UK and Swiss visitors opt in.
  - CSP: Google's published hosts for GTM and GA4 (`GOOGLE_TAG_MANAGER`: scripts from
    `*.googletagmanager.com`; connect and images to `*.google-analytics.com`,
    `*.analytics.google.com`, `*.googletagmanager.com`). The inline script's hash goes in by
    hand like ThemeScript's; still no 'unsafe-inline' or 'unsafe-eval', so Custom HTML tags and
    GTM's Preview mode are blocked.
  - /privacy: `gtm` sections for usage statistics, the Google services, the cookies (`_ga`,
    `_ga_<id>`, not set in the EEA, the UK and Switzerland) and rights; "no analytics" and "no
    cookies" show only with both analytics off. Its description no longer says "no cookies".
  - `check:seo`: the container loads on every built page exactly when the ID is set.
- Sitemap renamed (owner, 2026-11-24): the sitemap index is published as `sitemap.xml`, not
  `sitemap-index.xml`. `@astrojs/sitemap` can't name its index, so `launchFiles` (after the
  sitemap integration) renames `SITEMAP_INDEX_BUILT` to `SITEMAP_INDEX` in `astro:build:done`;
  the page lists stay `sitemap-0.xml`…. robots.txt, the `<link rel="sitemap">` and
  `docs/launch.md` follow `SITEMAP_INDEX`; `check:seo` fails if `sitemap-index.xml` is left in
  dist/. No redirect: the old name was never submitted (the site isn't indexable yet).
- One sitemap (owner, 2026-12-23): `sitemap.xml` lists the pages itself; there is no index and no
  `sitemap-0.xml`. Replaces the rename above, which published the index and left it pointing at
  `sitemap-0.xml`. `launchFiles` writes `sitemap-0.xml`'s content as `sitemap.xml` and deletes
  `sitemap-0.xml` and `sitemap-index.xml`; the build fails if the integration wrote more than
  one list (over 45,000 URLs). `check:seo` fails on any other `sitemap-*.xml` in dist/ or an
  index in `sitemap.xml`; `indexnow` reads `sitemap.xml` directly.
- robots.txt names the sitemap before launch too (owner, 2026-11-24): `robotsTxt({ origin })`
  always ends with `Sitemap: <origin>/sitemap.xml`, so robots.txt no longer depends on
  `site.indexable` (only the pages' noindex does). Replaces the T18b rule above that left the
  line out until launch; `check:seo` checks the line in both states.
- Indexing on (owner, 2026-11-24): `site.indexable = true` with `owner.name` still a
  placeholder. The name is only the copyright line of `src/lib/puzzles/LICENSE` (the future
  MIT package), never on the site, so `site.test.ts` now gates `indexable` on the domain and
  email only. Set the name before publishing that package. pages.dev hosts stay noindex via
  `X-Robots-Tag` in `_headers` (`headers.ts`).
- Titles, Tag Manager, contact form (owner, 2026-12-25; audit F-026, F-055, F-043): makers never
  write the title into the address; `?title=` in older links is read, then removed by a head
  script before Tag Manager (`src/config/link-title.ts`), so a reload doesn't keep it. `gtm.js`
  loads at the first tap, key press or scroll, or 4 s after `load` (`GTM_LOAD_DELAY_MS`); consent
  defaults are still queued at once, and a shorter visit with no interaction isn't counted.
  `/contact` loads the Google Form only when its button is pressed; without JavaScript, the link.

## Audit B9: theme subsets (F-020) and blocklist version 2 (F-015), 2026-12-25

Owner approved both. Themes: the whole list is tried first wherever the page takes it, so every
puzzle that could be made before is unchanged; only then 24, 22, 20, 18, 16, 14 or 12 words.
24 words alone fail on some seeds (nostalgia at 15 × 15), hence the steps. In the book builder the
seller's words per puzzle stays exact; only theme words longer than the grid are left out.
Blocklist: new words are grid-only (refilled, never refused) except FCK, FUQ and KYKE, which no
everyday word holds. Not added, for the owner to decide: SLAG, THOT, NIG, NIP, ABO. Left out as
ordinary or childish: HOE, PEE, POO, WEE and the like. Changed printable sets got `-v2` ids.
After verification: the maker's counts gained 10 and 8 (12 words still failed some seeds at 10 × 10
and 11 × 11); the size limit is still worked out for 12. Version 2 also got the disguised spellings
NIGA, NIGR, CNUT, PHAG, BICH, BOOB, PHUC, KUNT, FUX and JIZ, grid-only. Left for the owner as
well: COK, DIK, HORE, PEDO, KLAN, SHYT, PUSY.

## R01: Valentine’s Day printables (26 December 2026)

- Page `/valentines-word-search` (address approved by the owner), lead keyword “valentine word
  search”; first among the holiday pages in the nav.
- Lists `valentines` (48) and `valentines-kids` (25, at most 8 letters), `reviewed: false`.
- Sets (seeds 1957, 1478, 3761, 1413, 4555; date 2026-12-26): kids 12 × 12 (10), adults 15 × 15
  (16), hard 18 × 18 (22), large print 13 × 13 (12), pack of 10 from `valentines` only (puzzle
  headings are list titles, so the kids’ list would label pages “for Kids” in an all-ages pack).
  Seeds were chosen after review: the hard grid uses all eight directions, and no grid spells
  COK, DIK, HORE, PEDO, KLAN, SHYT or PUSY (tested); the pack still holds mild everyday strings such as DIE and WEE.
- Book preset `valentines`: 40 word searches, 15 × 15, seed 214.

## R02: St. Patrick’s Day printables (26 December 2026)

- Page `/st-patricks-word-search` (address approved by the owner), lead keyword “st. patrick’s
  day word search”; second among the holiday pages in the nav, after Valentine’s.
- Lists `st-patricks` (47) and `st-patricks-kids` (32, at most 8 letters), `reviewed: false`.
  No alcohol or ethnic stereotypes in either.
- Sets (seeds 8858, 635, 328, 309, 5801; date 2026-12-26): kids 12 × 12 (10), adults 15 × 15
  (16), hard 18 × 18 (22), large print 13 × 13 (12), pack of 10 from `st-patricks` only.
  Seeds chosen so the hard grid uses all eight directions, the adults’ grid slants both ways,
  and no grid spells the review strings, BEER, WINE, RUM, PUB, MICK, PADDY or TAIG (tested).
  The kids’ grid and the pack also avoid strings such as HOE, HATE and HELL (chosen, not tested).
  The book preset’s puzzles are not screened this way.
- Book preset `st-patricks`: 40 word searches, 15 × 15, seed 317.

## R11: replace one puzzle (27 December 2026)

- The choice is a per-section `replaced` list, not a spec version bump: nothing is written
  until the button is used.
- In an easiest-first section the replacement keeps the level and the position (sorted by the
  puzzle it replaced), so its score within the level may be out of order. The UI says so.
- Nothing done to another section may drop a replacement, so the fingerprint is the item
  alone; 4 × 4 answers stay distinct by taking them from the deck's far end, lapsing once
  the section's count reaches them, and a full section gets no replacement. Residual: a small
  section added or rerolled later can print a replacement's puzzle (rare; in the guide).
- Exchanging two puzzles' positions is not built (held for the owner).

## R03: Easter printables (26 December 2026)

- Page `/easter-word-search` (address approved by the owner), lead keyword “easter word search”;
  third among the holiday pages in the nav, after Valentine’s and St. Patrick’s.
- Lists `easter` (47) and `easter-kids` (29, at most 6 letters), `reviewed: false`. Religious and
  spring words; the kids’ list has no religious ones.
- Sets (seeds 121, 5887, 1856, 209, 103658; date 2026-12-26): kids 12 × 12 (10), adults 15 × 15
  (16), hard 18 × 18 (22), large print 13 × 13 (12), pack of 10 at 14 × 14 with 18 words. The
  pack is denser than other holiday packs: at 15 × 15 with 15 words no seed in about 50,000
  kept every grid free of the screened strings (filler spells HOE and CNT too often).
- Seeds: no grid spells the screened strings (listed in `printables.test.ts`) outside a listed
  word. Mild everyday strings (ALE, PEE, DIE, SIN, WEE, NUT) remain in the pack. The book
  preset’s puzzles are not screened.
- Book preset `easter`: 40 word searches, 15 × 15, seed 328.
- `BOOK_LIMITS.themes` raised from 20 to 40: with these lists there are 21, and choosing all of
  them in the builder was refused. Existing books are unchanged.

## R12: section title pages (27 December 2026)

- The title page is the section's first page: right-hand starts apply to it, puzzles follow on
  its back (no extra blank), no page number. None before the solutions. No contents page exists.
- `dividerPages` and `dividerLine` are omitted when unused; no spec or output version change.
- Title pages change no setting (puzzles and solutions per page included): auto-fit runs on the
  book without them, and what the added pages push out is a blocking issue that says so.

## R13: page borders and layout themes (27 December 2026)

- Four styles (single line, double line, bold corners, rounded grey) and None, one choice
  for the whole book, `pageStyle` omitted for none; no spec or output version change.
- The border uses the margin room the recommended profile adds, never the content box, so fit
  checks, grids, maze sizes and page counts are untouched by construction.
- With minimum margins (settings file only) the style is refused with a blocking issue rather
  than drawn outside KDP's margins or shrinking content.
- Heading marks go under the heading, not beside it: side marks fitted only some headings, so
  pages of one book differed. A mark narrower than the text fits every heading.

## R16: hidden message in word searches (27 December 2026)

- Extra unused cells: the message takes the first ones in reading order, ordinary filler the
  rest, and the puzzle page prints a blank per letter so the solver knows where it ends. Exact
  fit was rejected: the free count depends on the words and seed, so almost no phrase would fit.
- Book: a list of messages per section, used in turn (one line: every puzzle the same). Room is
  checked against the worst case (cells less the longest words) before anything is made.
- Grid, words and settings never change for a message: the maker's grid limit and the builder's
  limits and auto-fit ignore it, and a message that doesn't fit is reported.
- Blocklist: the message's letters are checked joined, in both directions, against both tiers;
  a hit that crosses typed words (or a strict word read forwards) refuses the message, naming
  the words. This also refuses some ordinary phrases ("Let it snow"), as filler spelling the
  same letters would be redrawn. A listed word inside the message, either way, is allowed and
  reported before export (maker warning, book note): refusing it would refuse phrases like
  "Reach for the star".
- No outputVersion change: without a message the engine draws exactly what it drew.

## R17: clue mode in word searches (27 December 2026)

- Clues never reach the engine: they are matched to the placed words when a page is laid out, so
  the grid, seeds and worker items are those of the word list. No outputVersion or spec change;
  `clues` is absent from specs and settings unless clue mode is on (present but empty is on).
- A clue belongs to its word by name ("word: clue" lines, matched by grid form), not by line
  position, so editing the word list can't move a clue to another word.
- Order: the order of the word list. Placement is random, so it says nothing about where a word
  is (a seller who types alphabetically gets alphabetical clues).
- Your own words only: theme lists ship without clues and none are written for them.
- Fit: the clue list takes the word bank's place at the word bank's sizes (solution thumbnails:
  7 pt, large print 16 pt), in up to three columns. Limits and auto-fit ignore clues, as they do
  hidden messages; what doesn't fit is refused with a change to make. A book's check before the
  puzzles exist takes the tallest entries any puzzle could draw, so a book that passes exports.
- Book solutions print word and clue under each grid, so they usually need fewer to a page.
- Nothing typed is dropped quietly: an import keeps the other clue lines (and names any it
  replaces or removes), the clue box keeps lines for unlisted words and notes, and clue or
  hidden-message lines over the limits stay in the spec (`SpecIssue.kept`), so drafts and
  settings files load them and the layout says what to shorten.


## R18: shaped word search grids (27 December 2026)

- Six original masks (heart, circle, star, diamond, tree, cross), drawn as geometry in
  `wordsearch/shapes.ts` and sampled per cell. Each is mirrored and touches all four edges, so
  the cell size is the square's and no fit check or limit changes.
- Smallest sizes, chosen by looking at every size: heart 11 (10 loses the notch), star 13 and
  tree 13 (smaller ones read as blobs), circle, diamond and cross 10. Smaller is refused by the
  engine, the maker and the book; the size is never changed for a shape.
- Cells outside the shape are '' in `grid`. `shape` is absent from specs and settings for a
  square; no outputVersion or spec version change, and a square draws the same RNG calls.
- Blocklist: besides ordinary readings, each line that leaves the shape and comes back is read
  as if it didn't (both directions, both tiers). Listed words are not: a word split by a gap is
  not a find.
- The frame is the shape's outline, on puzzles, answers and solution thumbnails.
- Whether words find room depends on placement. A theme list in a shape therefore takes fewer
  words, one at a time, until they fit (verify round: most presets failed to export otherwise).
  Only shaped theme puzzles: squares and the seller's own words are never changed. Never under 5
  words (the builder's smallest words per puzzle): a token word list isn't a sellable puzzle.
  When 5 don't fit, `runJob` redraws the words, which keeps every preset exportable.
- The builder makes the shaped puzzles after each change (the export's own items and seeds), so
  own words that find no room are refused at their field before export. A rule from letter counts
  would have refused lists that work and still missed some.

## R20: hexagon mazes (27 December 2026)

- A rectangular field of pointy-topped hexagons, not one large hexagon: it fills a portrait
  page, keeps the across and down sliders, and wastes no corners.
- Minimum passage: the opening between two hexagons (one side) is at least the audience's
  smallest square, so a cell is at least √3 times as wide. Kids' hexagon mazes therefore top
  out near 10 x 12 on Letter, one per page.
- Not combined with maze shapes: the masks are checked for square cells only. Refused at the
  field, in the engine, the maker and the book.
- Size and mazes per page are never changed for hexagons (maker effects and auto-fit skip
  them); refusals name only changes tried against the fit check.
- Walls are round-capped (they meet at 120°). Printable sets have no hexagons. The book's
  how-to-play example stays a square maze. No outputVersion or spec version change.

## R21: circular mazes (28 December 2026)

- A third "Cell shape", not a maze shape (the Circle shape is square cells in a round outline).
  Its own size, "Rings", so the squares' size is untouched and comes back.
- Ring depth is the audience's smallest square; a ring doubles its cells only when both halves
  stay that wide on the inner arc. Six cells round the centre cell.
- Start and Finish on the outer circle, as for other mazes. 'corners' reads "Top and bottom";
  'farthest' is limited to the lower half so the two labels never meet.
- Walls are Bézier arcs cut at quarter turns (so their control points stay inside the circle's
  box) and radial lines; the preview draws the same commands.
- Hexagon and circular refusals name two or three changes together when no single one works
  (before, they could name a mazes-per-page count that was disabled).

## R23: word scramble maker (28 December 2026)

- The builder section is the next release: `JobKind` is wider than the book's `PuzzleKind`, with
  generic defaults on the protocol types so book code is unchanged.
- Words are dealt from one seeded shuffle across puzzles; the note under "Words in each
  puzzle" says when words are left out or repeat.
- Hints are none (default), first letter, or the seller's clues (own words only; no built-in
  clues). Clues never reach the engine or the URL.
- No draft is saved on the device (a stored word list would need new privacy wording).
- Fit refusals name only changes that were checked to fit; nothing is changed for the visitor.
- A scramble may spell an unlisted ordinary word (there is no dictionary); the FAQ says so.

## R25: number fill-in maker (28 December 2026)

- Address `/number-fill-in-maker` (the keyword map had no row for it).
- The maker chooses the numbers with the grid; typed number lists are not offered, because a
  list can’t be promised a grid with one solution.
- Every puzzle is proved to have exactly one solution in the worker before it is shown.
- No difficulty setting: the grid size is what changes. No number is filled in for the
  solver; the longest number is the only one of its length, which gives the start.
- The builder section is the next release: `JobKind` includes `fillin`, `PuzzleKind` not yet.

## R30: crossword maker (28 December 2026)

- Freeform criss-cross, not a symmetrical blocked grid: a seller's own list cannot fill one.
- One box of “word, clue” lines (comma, colon or tab), so CSV files and spreadsheet cells paste
  as they are; every word needs a clue. No theme lists: they have no clues.
- Words that don’t fit are never dropped quietly: named, and nothing prints until the visitor
  chooses another layout or leaves them out.
- `JOB_KINDS` adds `crossword`; `PUZZLE_KINDS` (the book’s) waits for the book section release.

## R27: nonogram maker (29 December 2026)

- Uniqueness is proved by a line solver: forced moves only, so a finished grid has one solution and
  needs no guessing. Stricter than uniqueness, which is what a book buyer needs.
- Two sources: an original picture set (10, 15, 20) and mirrored random patterns. A set never
  repeats a picture: asking for more than exist is refused, with the count.
- Lines are capped at 4, 6 and 7 numbers, so the page is fitted from the grid size alone.
- Book builder section: a later release. `JOB_KINDS` adds `nonogram`, `PUZZLE_KINDS` does not.
