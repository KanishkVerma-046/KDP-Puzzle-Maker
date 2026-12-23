---
version: alpha
name: KDP Puzzle Maker
description: The visual design system for KDP Puzzle Maker — a stark black-on-near-white tool aesthetic where a single ink tone carries every heading, CTA, and border, and the only decorative color is a multi-stop mesh gradient (cyan / blue / violet / magenta / amber) confined to the hero. Geist Sans drives tightly-tracked display type, Geist Mono sets technical values, and pill-shaped black buttons mark the main CTAs while 6px square buttons handle tool and nav chrome.

colors:
  primary: "#171717"
  on-primary: "#ffffff"
  ink: "#171717"
  body: "#4d4d4d"
  mute: "#6b6b6b"
  faint: "#a1a1a1"
  border: "#ebebeb"
  border-soft: "#f2f2f2"
  input: "#8a8a8a"
  input-hover: "#4d4d4d"
  canvas: "#fafafa"
  surface: "#ffffff"
  link: "#0068d6"
  link-deep: "#0057b7"
  link-soft: "#ebf5ff"
  success: "#107d32"
  success-soft: "#e9f9ee"
  warning: "#a35200"
  warning-soft: "#fff5db"
  error: "#d8000c"
  error-soft: "#ffebeb"
  info: "#0068d6"
  info-soft: "#ebf5ff"
  success-dark: "#4ccf74"
  success-soft-dark: "#17241b"
  warning-dark: "#f5a623"
  warning-soft-dark: "#282013"
  error-dark: "#ff6166"
  error-soft-dark: "#29191a"
  info-dark: "#52a8ff"
  info-soft-dark: "#182029"
  primary-dark: "#ededed"
  on-primary-dark: "#0a0a0a"
  ink-dark: "#ededed"
  body-dark: "#a1a1a1"
  mute-dark: "#8f8f8f"
  faint-dark: "#5c5c5c"
  border-dark: "#2e2e2e"
  border-soft-dark: "#1a1a1a"
  input-dark: "#707070"
  input-hover-dark: "#a1a1a1"
  canvas-dark: "#0a0a0a"
  surface-dark: "#111111"
  link-dark: "#52a8ff"
  link-deep-dark: "#7dbdff"
  link-soft-dark: "#0a1f3d"
  accent-violet: "#7928ca"
  accent-violet-soft: "#d8ccf1"
  accent-cyan: "#50e3c2"
  accent-cyan-soft: "#aaffec"
  accent-pink: "#ff0080"
  accent-magenta: "#eb367f"
  accent-amber: "#f5a623"
  gradient-blue-start: "#007cf0"
  gradient-blue-end: "#00dfd8"
  gradient-violet-start: "#7928ca"
  gradient-violet-end: "#ff0080"
  gradient-warm-start: "#ff4d4d"
  gradient-warm-end: "#f9cb28"

typography:
  display-xl:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 48px
    fontWeight: 600
    lineHeight: 48px
    letterSpacing: -2.4px
  heading-lg:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 32px
    fontWeight: 600
    lineHeight: 40px
    letterSpacing: -1.28px
  heading-md:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.4px
  label-sm:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: -0.28px
  body-lg:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0
  body-md:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0
  body-sm:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0
  button-lg:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 16px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0
  button-md:
    fontFamily: Geist, Arial, sans-serif
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0
  code:
    fontFamily: Geist Mono, ui-monospace, SFMono-Regular, Menlo, monospace
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0

rounded:
  none: 0px
  sm: 6px
  md: 12px
  lg: 16px
  pill-category: 64px
  pill: 100px
  full: 9999px

spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 40px
  3xl: 64px
  4xl: 96px
  section: 128px

sizing:
  button-sm: 32px
  button-md: 40px
  button-lg: 48px
  touch-target: 44px

components:
  nav-bar:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.body}"
    typography: "{typography.body-md}"
    borderColor: "{colors.border}"
    padding: "{spacing.sm} {spacing.lg}"
  nav-link:
    textColor: "{colors.body}"
    typography: "{typography.body-md}"
    rounded: "{rounded.full}"
    padding: "{spacing.xs} {spacing.sm}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-lg}"
    rounded: "{rounded.pill}"
    minHeight: "{sizing.button-md}"
    padding: "0px 14px"
  button-primary-lg:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-lg}"
    rounded: "{rounded.pill}"
    minHeight: "{sizing.button-lg}"
    padding: "0px 20px"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.border}"
    typography: "{typography.button-lg}"
    rounded: "{rounded.pill}"
    minHeight: "{sizing.button-md}"
    padding: "0px 14px"
  button-primary-sm:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-md}"
    rounded: "{rounded.sm}"
    minHeight: "{sizing.button-sm}"
    padding: "0px 10px"
  button-ghost-sm:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.border}"
    typography: "{typography.button-md}"
    rounded: "{rounded.sm}"
    minHeight: "{sizing.button-sm}"
    padding: "0px 10px"
  button-category-pill:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.button-md}"
    rounded: "{rounded.pill-category}"
    minHeight: "{sizing.button-sm}"
    padding: "0px 16px"
  button-icon-circular:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.border}"
    typography: "{typography.body-lg}"
    rounded: "{rounded.full}"
    size: "{sizing.button-md}"
    padding: "0px"
  text-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.input}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    minHeight: "{sizing.button-md}"
    padding: "{spacing.xs} {spacing.sm}"
  status-message:
    backgroundColor: "{colors.info-soft}"
    textColor: "{colors.info}"
    typography: "{typography.body-md}"
    rounded: "{rounded.sm}"
    padding: "{spacing.sm} {spacing.md}"
  feature-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.border}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  feature-card-elevated:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.border}"
    typography: "{typography.body-md}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.border}"
    typography: "{typography.body-md}"
    rounded: "{rounded.lg}"
    padding: "{spacing.xl}"
  code-block:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    borderColor: "{colors.border}"
    typography: "{typography.code}"
    rounded: "{rounded.md}"
    padding: "{spacing.md}"
  info-strip:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.mute}"
    typography: "{typography.body-md}"
    padding: "{spacing.xl} {spacing.lg}"
  hero-band:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.display-xl}"
    padding: "{spacing.section} {spacing.lg}"
  cta-band:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.display-xl}"
    padding: "{spacing.4xl} {spacing.lg}"
  footer:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.body}"
    typography: "{typography.body-md}"
    borderColor: "{colors.border}"
    padding: "{spacing.3xl} {spacing.lg}"

---


## Overview

This system is an exercise in subtraction. The style is inspired by Vercel's Geist design language. The page is a near-white sheet (`{colors.canvas}` — #fafafa) carrying near-black ink (`{colors.ink}` — #171717), and almost nothing else competes. Headings, body copy, primary buttons, and the thin 1px borders that define every card all draw from the same ink-and-grey ladder. The one place decorative color is allowed is the hero, where a soft multi-stop **mesh gradient** — cyan, blue, violet, magenta, amber — blooms behind or beside the headline. Everywhere else, restraint. (Status colors are functional, not decorative; see Semantic below.)

Typography does the heavy lifting. **Geist Sans** sets the display headline in tightly-tracked weight-600 (the hero h1 runs -2.4px letter-spacing), and **Geist Mono** sets technical values such as seeds and dimensions. Sections open with their heading alone: no eyebrow labels above headings. Buttons split into two shapes by context: the main CTAs are fully rounded black **pills** (`{rounded.pill}` — 100px, "Generate puzzle" / "Download PDF"), while nav and in-tool controls use a tight 6px square (`{rounded.sm}`, "Regenerate" / "Copy seed"). The contrast between the rounded CTA pill and the square tool button is itself a deliberate signal of which surface you're on.

Surfaces barely lift. Cards are white (`{colors.surface}`) on the #fafafa canvas, separated by a 1px border (`{colors.border}` — #ebebeb) and, at most, a whisper-soft layered shadow. Feature sections are built from precise grids of these bordered cards, often holding thin line illustrations (puzzle grids, page diagrams) rendered in the same ink-on-white palette. The page reads like documentation that happens to be a tool — engineered, exact, and confident enough to let a single gradient be the only flourish.

**Key Characteristics:**
- A single near-black ink (`{colors.ink}`) carries headings, body, primary CTAs, and borders on a near-white canvas (`{colors.canvas}`) — near-zero chromatic chrome.
- The multi-stop mesh gradient (cyan → blue → violet → magenta → amber) is the entire decorative system, confined to the hero.
- Two button shapes by context: rounded black **pills** (`{rounded.pill}`) for main CTAs, tight 6px squares (`{rounded.sm}`) for nav/tool controls.
- Geist Sans for tightly-tracked display type (`{typography.display-xl}` at -2.4px), Geist Mono for code and technical values (`{typography.code}`).
- Bordered white cards (`{colors.border}` on `{colors.surface}`) in precise grids; depth via 1px border + whisper shadow, never heavy elevation.
- Three two-stop gradients (blue, violet, warm) survive as a named accent system: `{colors.gradient-blue-start}`→end, violet, warm.
- Color-block page rhythm: white hero with mesh gradient → info strip → bordered feature-card grid → tool/preview band → guide cards → black-text CTA band → grey footer.

## Colors

### Brand & Accent
- **Ink** (`{colors.primary}` / `{colors.ink}` — #171717): the defining near-black. Headings, primary CTA fill, site name, and the darkest text tier. Paired with `{colors.on-primary}` (white).
- **Link** (`{colors.link}` — #0068d6): the link and accent blue — inline links, highlights, focus signals. Darker hover/press tone `{colors.link-deep}` (#0057b7), pale wash `{colors.link-soft}` (#ebf5ff). Passes AA on canvas, surface and its soft wash.
- **Accents** — violet (`{colors.accent-violet}` — #7928ca), cyan (`{colors.accent-cyan}` — #50e3c2), pink (`{colors.accent-pink}` — #ff0080), magenta (`{colors.accent-magenta}` — #eb367f), amber (`{colors.accent-amber}` — #f5a623): the chromatic accent family, used sparingly for illustration accents and as mesh-gradient stops, never as chrome fills or text.

### Surface
- **Canvas** (`{colors.canvas}` — #fafafa): the default page background — the near-white sheet everything sits on.
- **Surface** (`{colors.surface}` — #ffffff): pure white for cards, buttons, inputs, and code blocks lifted off the canvas.
- **Border-Soft Surface** (`{colors.border-soft}` — #f2f2f2): the faintest grey fill for subtle alternating panels and inset wells.

### Text
- **Ink** (`{colors.ink}` — #171717): primary headings and high-emphasis text.
- **Body** (`{colors.body}` — #4d4d4d): standard paragraph and secondary copy, nav links.
- **Mute** (`{colors.mute}` — #6b6b6b): lower-emphasis captions, metadata, placeholders. Darkened from #8f8f8f so it passes AA (5.1:1 on canvas, 4.8:1 on `{colors.border-soft}`).
- **Faint** (`{colors.faint}` — #a1a1a1): disabled labels only. It fails AA, which WCAG allows for disabled controls; never use it for readable text.

### Borders
- **Border** (`{colors.border}` — #ebebeb): the 1px border on every card, button, and divider — the structural workhorse of the system. It is decorative (1.2:1), so it never outlines a control on its own.
- **Input** (`{colors.input}` — #8a8a8a): the 1px border of text inputs, selects and textareas, 3.45:1 on the surface and 3.31:1 on the canvas (WCAG 1.4.11 asks 3:1 for the edge of a control). Hover darkens it to **Input hover** (`{colors.input-hover}` — #4d4d4d); focus adds the 2px link ring. Disabled controls fall back to `{colors.border}`.

### Semantic (status)
Each status has a foreground (text and icon) and a soft background, in light and dark mode. Every foreground passes WCAG AA (4.5:1) on the canvas, the surface and its own soft background. Dark-mode values are checked against the dark canvas #0a0a0a and dark surface #111111.

| Status | Light fg | Light soft bg | Light ratios (canvas / surface / soft) | Dark fg | Dark soft bg | Dark ratios (canvas / surface / soft) |
|---|---|---|---|---|---|---|
| Success | `{colors.success}` #107d32 | `{colors.success-soft}` #e9f9ee | 5.0 / 5.3 / 4.8 | `{colors.success-dark}` #4ccf74 | `{colors.success-soft-dark}` #17241b | 9.9 / 9.4 / 8.0 |
| Warning | `{colors.warning}` #a35200 | `{colors.warning-soft}` #fff5db | 5.3 / 5.6 / 5.1 | `{colors.warning-dark}` #f5a623 | `{colors.warning-soft-dark}` #282013 | 9.8 / 9.3 / 7.9 |
| Error | `{colors.error}` #d8000c | `{colors.error-soft}` #ffebeb | 5.1 / 5.4 / 4.7 | `{colors.error-dark}` #ff6166 | `{colors.error-soft-dark}` #29191a | 6.7 / 6.4 / 5.7 |
| Info | `{colors.info}` #0068d6 (= link) | `{colors.info-soft}` #ebf5ff | 5.1 / 5.3 / 4.8 | `{colors.info-dark}` #52a8ff | `{colors.info-soft-dark}` #182029 | 7.9 / 7.6 / 6.6 |

In dark mode the soft grounds are 10% tints of the status colour over the dark surface (#111111), not saturated fills: the tint only hints at the tone, and the icon, title and outline carry it. Body text (`{colors.body}`) reads at ≥ 7.4:1 on every light soft ground and ≥ 6.2:1 on every dark one.

**Rule: status is never shown by color alone.** Every status message, field error, badge or warning pairs its color with an icon and/or text that names the state ("Error:", "Warning:", a check or alert icon with an accessible label). A red border on an invalid input also gets an error message below it.

### Dark mode
Dark mode follows the system by default; a light / dark / system toggle in the header overrides it (`data-theme` on `<html>`). Every colour token has one light and one dark value: the light value is the default custom property in `src/styles/global.css`, and the dark value overrides it under `[data-theme="dark"]` and, for the system setting, under `prefers-color-scheme: dark`. The ink-and-grey ladder inverts; the accents, gradients and their roles stay the same. In dark mode the primary CTA is a light pill (`{colors.primary-dark}`) with dark text.

| Token | Light | Dark | Dark ratios (canvas #0a0a0a / surface #111111 / border-soft #1a1a1a) |
|---|---|---|---|
| canvas | #fafafa | `{colors.canvas-dark}` #0a0a0a | — |
| surface | #ffffff | `{colors.surface-dark}` #111111 | — |
| border-soft | #f2f2f2 | `{colors.border-soft-dark}` #1a1a1a | — |
| border | #ebebeb | `{colors.border-dark}` #2e2e2e | decorative (1.5 / 1.4 / 1.3) |
| input | #8a8a8a | `{colors.input-dark}` #707070 | 4.0 / 3.8 / — (non-text, 3:1 needed) |
| input-hover | #4d4d4d | `{colors.input-hover-dark}` #a1a1a1 | 7.7 / 7.3 / — |
| ink / primary | #171717 | `{colors.ink-dark}` #ededed | 16.9 / 16.1 / 14.9 |
| body | #4d4d4d | `{colors.body-dark}` #a1a1a1 | 7.7 / 7.3 / 6.7 |
| mute | #6b6b6b | `{colors.mute-dark}` #8f8f8f | 6.1 / 5.8 / 5.4 |
| faint (disabled only) | #a1a1a1 | `{colors.faint-dark}` #5c5c5c | 3.0 / 2.8 / 2.6 |
| link / info | #0068d6 | `{colors.link-dark}` #52a8ff | 7.9 / 7.6 / 7.0 (6.6 on link-soft) |
| link-deep | #0057b7 | `{colors.link-deep-dark}` #7dbdff | 10.0 / 9.5 / 8.8 |
| link-soft | #ebf5ff | `{colors.link-soft-dark}` #0a1f3d | — |
| on-primary | #ffffff | `{colors.on-primary-dark}` #0a0a0a | 16.9 on the primary pill |

The hero mesh gradient runs at 60% opacity in dark mode so it glows rather than floods.

### Brand Gradient
Three named two-stop gradients serve as illustration and accent washes:
- **Blue**: `{colors.gradient-blue-start}` (#007cf0) → `{colors.gradient-blue-end}` (#00dfd8) — blue to cyan.
- **Violet**: `{colors.gradient-violet-start}` (#7928ca) → `{colors.gradient-violet-end}` (#ff0080) — violet to pink.
- **Warm**: `{colors.gradient-warm-start}` (#ff4d4d) → `{colors.gradient-warm-end}` (#f9cb28) — red to amber.
These, blended together, form the hero's multi-stop mesh. Never put text directly on a gradient without a solid backing.

## Typography

### Font Family
The system runs entirely on **Geist** (SIL Open Font License, so it can also be embedded in generated PDFs). **Geist Sans** (with an `Arial` system fallback) sets all UI and prose; **Geist Mono** sets code and inline technical tokens (seeds, dimensions). There is no third face. Geist Sans is a clean geometric-humanist sans; substitute **Inter** if Geist is unavailable, and **JetBrains Mono** or **IBM Plex Mono** for Geist Mono.

### Hierarchy

| Token | Size | Weight | Line Height | Letter Spacing | Use |
|---|---|---|---|---|---|
| `{typography.display-xl}` | 36–48px (fluid) | 600 | 1 | -0.05em (-2.4px at 48px) | Hero headline |
| `{typography.heading-lg}` | 32px | 600 | 40px | -1.28px | Major section headings |
| `{typography.heading-md}` | 20px | 600 | 28px | -0.4px | Sub-section / card headings |
| `{typography.label-sm}` | 14px | 500 | 20px | -0.28px | Strong labels, nav emphasis |
| `{typography.body-lg}` | 16px | 400 | 24px | 0 | Lead paragraphs, large body |
| `{typography.body-md}` | 14px | 400 | 20px | 0 | Default body, nav links, table cells |
| `{typography.body-sm}` | 12px | 400 | 16px | 0 | Captions, footnotes, metadata |
| `{typography.button-lg}` | 16px | 500 | 20px | 0 | CTA pill button labels |
| `{typography.button-md}` | 14px | 500 | 20px | 0 | Nav / tool button labels |
| `{typography.code}` | 14px | 400 | 20px | 0 | Code blocks, inline code (Geist Mono) |

### Principles
- Display type is defined by tight negative tracking — the larger the heading, the tighter (-2.4px at hero scale, -1.28px at section scale). Body type sits at neutral spacing.
- Three weights only: 600 for headings, 500 for buttons and labels, 400 for everything else. There is no light or black weight, and no italic.
- Geist Mono is reserved for code and technical values (seeds, dimensions, page counts). It is never used for decorative labels, and sections have no eyebrow labels above their headings. One exception, the owner’s house style: the About, Contact and legal pages carry a small sentence-case page label (“About”, “Contact”, “Legal”) above their H1 (`PageLayout`).

### Note on Font Substitutes
Geist Sans and Geist Mono are free and open-source (SIL OFL, via Google Fonts and the Geist repository). If unavailable, **Inter** (sans) and **JetBrains Mono** (mono) are the closest open substitutes; keep heading weight at 600 and preserve the negative display tracking.

## Layout

### Spacing System
- **Base unit**: 4px. The scale steps 4 → 8 → 12 → 16 → 24 → 32 → 40 → 64 → 96 → 128px.
- **Tokens**: `{spacing.xxs}` 4px · `{spacing.xs}` 8px · `{spacing.sm}` 12px · `{spacing.md}` 16px · `{spacing.lg}` 24px · `{spacing.xl}` 32px · `{spacing.2xl}` 40px · `{spacing.3xl}` 64px · `{spacing.4xl}` 96px · `{spacing.section}` 128px.
- **Card interiors** sit at `{spacing.lg}`–`{spacing.xl}` (24–32px); **section bands** run `{spacing.4xl}`–`{spacing.section}` (96–128px) of vertical rhythm.
- **Button padding** is horizontal-only — pills run `0px 14px` (`0px 20px` large), small square buttons `0px 10px`. Height is set explicitly with `min-height` (see Button Sizes), never by line-height or vertical padding, and the label is centered with flex alignment.

### Button Sizes
| Size | Token | Height | Use |
|---|---|---|---|
| Small | `{sizing.button-sm}` | 32px | Nav buttons, tool toolbars, category pills (`{components.button-primary-sm}`, `{components.button-ghost-sm}`) |
| Default | `{sizing.button-md}` | 40px | Most buttons and inputs (`{components.button-primary}`, `{components.button-secondary}`, `{components.text-input}`, `{components.button-icon-circular}` as a 40px circle) |
| Large | `{sizing.button-lg}` | 48px | Hero and CTA-band buttons (`{components.button-primary-lg}`) |

**Tool action bar.** The actions under a tool's settings (Generate, Download PDF, Print) are all Default (40px) pills: one shape, one size. The primary action comes first, the others are secondary. Large buttons stay out of tools.

Set the height with `min-height: <token>` so a label that wraps or a larger user font size can grow the button instead of clipping it.

### Grid & Container
- Centered max-width container (~1200px) with comfortable gutters; the hero and CTA bands center their content.
- Feature sections use 2-up, 3-up, and 4-up bordered-card grids that collapse toward 1-up on narrow widths.
- Tool pages use a settings column beside a live preview; guide pages a single readable column (~70ch).

### Whitespace Philosophy
Whitespace is structural. The near-white canvas and generous section padding do the separating work; cards are grouped by thin borders rather than heavy backgrounds. The page breathes — large vertical gaps between bands, tight internal rhythm inside cards.

### Responsive Strategy

#### Breakpoints
| Name | Width | Key Changes |
|---|---|---|
| Mobile | ≤ 640px | Single-column stacks; nav → menu trigger; hero type scales down; pill CTAs go full-width |
| Tablet | 768px | 2-up card grids; condensed nav |
| Laptop | 1024px | 3–4-up grids; full nav row |
| Desktop | 1200px+ | Centered max-width container, full multi-column grids |

#### Touch Targets
Visual sizes stay at 32 / 40 / 48px on every device. On touch devices (`@media (pointer: coarse)`), any control whose visual box is smaller than 44×44px gets an invisible hit area of at least `{sizing.touch-target}` (44×44px): an absolutely positioned `::before` pseudo-element centered on the control (`position: relative` on the control; `::before` with `min-width: 44px; min-height: 44px; width: 100%; height: 100%; inset: 50% auto auto 50%; translate: -50% -50%`), or extra transparent padding offset by a negative margin. The visual size and layout do not change. Keep at least 8px between adjacent touch targets so expanded hit areas do not overlap. A checkbox, switch or radio's hit area is itself an empty `<label>` of the control, laid over it (`TouchArea`; a tap on any other element toggles nothing), and its row gets 10px of padding above and below on touch screens. Where a pseudo-element is not possible or neighbours would overlap, the box itself grows to 44px on touch screens: text inputs, number inputs, selects, footer links and on-this-page links.

#### Collapsing Strategy
The nav row collapses behind a menu trigger; multi-column card grids reflow to a single column; puzzle previews scale to the column width rather than shrink illegibly; tool settings stack above the preview.

#### Image Behavior
The hero mesh gradient is a CSS/SVG composition that scales fluidly. Illustrations (puzzle grids, page diagrams) are vector/HTML, ink-on-white, scaling crisply. No heavy raster photography.

## Elevation & Depth

| Level | Treatment | Use |
|---|---|---|
| 0 — Flat | 1px border (`{colors.border}`), no shadow | Default feature cards, inputs, dividers, the canvas |
| 1 — Whisper | Border + `0px 1px 1px rgba(0,0,0,0.04)` micro-shadow | Lightly-raised cards |
| 2 — Floating | Layered soft shadow (`0px 2px 2px` + `0px 8px 16px -4px` low-alpha black) + inset border | Menus, popovers, tooltips |

Depth is deliberately minimal. The system prefers a crisp 1px border plus the near-white-on-white surface step to a shadow; when a surface floats, it uses a finely-layered, very-low-alpha shadow stack rather than a single heavy drop.

### Decorative Depth
The hero **mesh gradient** is the only atmospheric element — a soft multi-stop bloom of the accent colors against the white canvas. Illustrations add a sense of product depth without color. No glows, no heavy gradients elsewhere.

## Shapes

### Border Radius Scale

| Token | Value | Use |
|---|---|---|
| `{rounded.none}` | 0px | Full-bleed bands, dividers |
| `{rounded.sm}` | 6px | Nav / tool buttons, inputs, status messages |
| `{rounded.md}` | 12px | Feature cards, code blocks |
| `{rounded.lg}` | 16px | Panels (tool settings, larger containers) |
| `{rounded.pill-category}` | 64px | Category-tab pills (Word search / Sudoku / Mazes) |
| `{rounded.pill}` | 100px | CTA pills |
| `{rounded.full}` | 9999px | Circular icon buttons, nav ghost links |

The radius language is bimodal: tight 6px squares for functional chrome, full pills for CTAs and category tabs, with 12–16px on content cards in between.

### Geometry
Cards are rectangles at 12–16px radius; CTA buttons and category tabs are full pills; icon buttons are circular. Illustrations are line-weight vector graphics in ink on white.

## Components

> Every interactive component has a visible focus ring (2px `{colors.link}` outline, 2px offset). Hover: primary buttons fade to 85% opacity; secondary and tertiary buttons and nav links take a `{colors.border-soft}` fill; text inputs, selects and textareas darken their border from `{colors.input}` to `{colors.input-hover}`. Disabled: `{colors.border-soft}` fill and `{colors.faint}` text. The components are built in `src/components/ui/` and shown in every state at `/styleguide`.

### Navigation

**`nav-bar`** — top navigation
- Background `{colors.canvas}`, bottom border `{colors.border}`, text `{colors.body}`, type `{typography.body-md}`, padding `{spacing.sm} {spacing.lg}`. Holds the site name (KDP Puzzle Maker) in ink, ghost nav links, and a small "Open book builder" button at right.

**`nav-link`** — individual nav item
- Body-grey text `{colors.body}`, type `{typography.body-md}`, fully rounded hit area `{rounded.full}`, padding `{spacing.xs} {spacing.sm}`. Transparent until interacted.

### Buttons

**`button-primary`** — the black CTA pill ("Generate puzzle")
- Background `{colors.primary}`, text `{colors.on-primary}`, type `{typography.button-lg}`, fully rounded `{rounded.pill}` (100px), min-height 40px, padding `0px 14px`.

**`button-primary-lg`** — the large black CTA pill ("Download PDF")
- As `button-primary`, min-height 48px, padding `0px 20px`.

**`button-secondary`** — the white CTA pill ("Print")
- Background `{colors.surface}`, text `{colors.ink}`, 1px border `{colors.border}`, type `{typography.button-lg}`, rounded `{rounded.pill}`, min-height 40px, padding `0px 14px`. Same pill shape as primary, inverted fill.

**`button-primary-sm`** — the compact black tool button ("Regenerate")
- Background `{colors.primary}`, text `{colors.on-primary}`, type `{typography.button-md}`, tight square `{rounded.sm}` (6px), min-height 32px, padding `0px 10px`.

**`button-ghost-sm`** — the white nav/tool button ("Copy seed", "Reset")
- Background `{colors.surface}`, text `{colors.ink}`, 1px border `{colors.border}`, type `{typography.button-md}`, rounded `{rounded.sm}`, min-height 32px, padding `0px 10px`.

**`button-category-pill`** — the category-tab pill ("Word search", "Sudoku", "Mazes")
- Background `{colors.surface}`, text `{colors.ink}`, type `{typography.button-md}`, rounded `{rounded.pill-category}` (64px), min-height 32px, padding `0px 16px`.

**`button-icon-circular`** — circular icon control
- Background `{colors.surface}`, text `{colors.ink}`, 1px border `{colors.border}`, type `{typography.body-lg}`, rounded `{rounded.full}`, 40×40px, no padding. Always has an accessible label.

All buttons smaller than 44px get the touch hit-area extension (see Touch Targets).

### Inputs & Forms

**`text-input`** — default form field
- Background `{colors.surface}`, ink text `{colors.ink}`, 1px border `{colors.input}` (hover `{colors.input-hover}`), type `{typography.body-md}`, rounded `{rounded.sm}`, min-height 40px, padding `{spacing.xs} {spacing.sm}`. Selects and textareas share the look. Invalid state: `{colors.error}` border plus an error message with an icon below the field.

**Choice controls** — checkbox, radio, switch, segmented control
- Checkbox (18px box) and radio (18px circle): `{colors.surface}` with a 1px `{colors.mute}` outline (≥ 3:1 against the surface), filled with `{colors.primary}` when on. The label's click area reaches back to the box.
- Switch (36×20px): outlined track with a `{colors.mute}` knob when off; `{colors.primary}` track with an `{colors.on-primary}` knob on the right when on. For settings that apply at once.
- Segmented control: a `{colors.surface}` strip with a 1px `{colors.border}` and 2px inset; the chosen segment is filled with `{colors.primary}`. Segments are 32 or 40px (44px on touch screens), `{typography.button-md}`.
- Required fields show the word "Required" in `{typography.body-sm}` `{colors.mute}` beside the label.

**`progress-bar`** — 8px `{colors.border}` track, `{colors.primary}` fill, fully rounded; label at left and "37 of 120 puzzles" in `{colors.mute}` at right, optional small Cancel button. Indeterminate: the whole track fills with 45° `{colors.mute}` stripes that drift sideways, beside the pending text ("Preparing pages…"). A still frame, or reduced motion (the stripes stand still), still reads as "working", never as a nearly empty bar.

**`status-message`** — inline notice (success, warning, error, info)
- Soft status background (e.g. `{colors.warning-soft}`; a subtle tint in dark mode), a 1px outline in the status colour at 35%, status-coloured icon and title (e.g. `{colors.warning}`), body text in `{colors.body}`, type `{typography.body-md}`, rounded `{rounded.sm}`, padding `{spacing.sm} {spacing.md}`. Always starts with an icon and a state word or clear sentence, never color alone. Errors use `role="alert"`; others `role="status"`.

### Cards & Containers

**`feature-card`** — flat bordered content card
- Background `{colors.surface}`, 1px border `{colors.border}`, ink text `{colors.ink}`, type `{typography.body-md}`, rounded `{rounded.md}`, padding `{spacing.lg}`. The workhorse grid tile, often holding a puzzle illustration.

**`feature-card-elevated`** — lifted card variant
- Same chrome as `feature-card` with the Level-2 floating shadow for menus / featured tiles.

**`panel`** — larger container (tool settings, book builder steps)
- Background `{colors.surface}`, 1px border `{colors.border}`, ink text `{colors.ink}`, type `{typography.body-md}`, rounded `{rounded.lg}`, padding `{spacing.xl}`.

**`code-block`** — code / technical value surface
- Background `{colors.surface}`, ink text `{colors.ink}`, 1px border `{colors.border}`, monospace `{typography.code}`, rounded `{rounded.md}`, padding `{spacing.md}`.

### Bands

**`info-strip`** — short facts band ("Free for commercial use · No sign-up · Runs in your browser")
- Background `{colors.canvas}`, mute text `{colors.mute}`, type `{typography.body-md}`, padding `{spacing.xl} {spacing.lg}`.

**`hero-band`** — full-width hero section
- Background `{colors.canvas}` with the mesh gradient, ink text `{colors.ink}`, display type `{typography.display-xl}`, padding `{spacing.section} {spacing.lg}`.

**`cta-band`** — end-of-page call-to-action band ("Make your first puzzle book")
- Background `{colors.canvas}`, ink text `{colors.ink}`, display type `{typography.display-xl}`, padding `{spacing.4xl} {spacing.lg}`, with a `{components.button-primary-lg}` pill ("Generate puzzle").

### Footer

**`footer`** — site footer
- Background `{colors.canvas}`, top border `{colors.border}`, body-grey text `{colors.body}`, type `{typography.body-md}`, padding `{spacing.3xl} {spacing.lg}`. Multi-column link groups (Generators, Calculators, Guides, About) under the site name.

## Print

Paper previews (the generators' pages and the book builder's page-by-page preview) draw the PDF's own inks on `paper` white in both themes: `paper-ink` (black), `paper-mark` (the 60% answer grey), and for the book's notes lines and light fills `paper-rule` (30%) and `paper-light` (15%). The book preview's "Show margins" overlay is an illustration on top of the paper: a black trim line, a dashed `link` content box, a violet-tinted gutter labelled "Gutter" and an amber page-number band, each also named in a legend.

Printed pages carry content only: the header, footer, navigation, ads, theme toggle and anything marked `.no-print` are hidden, and text prints pure black (#000) on white whatever the theme, so puzzles print at full contrast. `.print-only` content appears only on paper. Single-page puzzle generators rely on this to print just the puzzle.

## Do's and Don'ts

### Do
- Keep the canvas near-white (`{colors.canvas}`) and let near-black ink (`{colors.ink}`) carry headings, CTAs, and borders — the system is a black-and-white duet.
- Confine decorative color to the hero mesh gradient and small illustration accents; reserve `{colors.link}` for links and focus, and status colors for status.
- Use the two button shapes by context: black pill (`{components.button-primary}`) for main CTAs, 6px square (`{components.button-primary-sm}`) for nav/tool controls.
- Set button heights with `min-height` from the sizing scale (32 / 40 / 48px) and extend hit areas to 44×44px on coarse pointers.
- Pair every status color with an icon or text.
- Define cards and inputs with a 1px border (`{colors.border}`) before any shadow — flat is the default.
- Set display headings in Geist Sans 600 with tight negative tracking; let the heading introduce its section, with no eyebrow label above it.
- Step the grey text ladder deliberately: `{colors.ink}` → `{colors.body}` → `{colors.mute}`; `{colors.faint}` is for disabled labels only.

### Don't
- Don't fill large surfaces with the accent colors — violet/cyan/pink/blue live in the gradient and illustrations, not as chrome.
- Don't mix the button shapes within one context — CTAs stay pills, tool/nav controls stay 6px squares.
- Don't rely on line-height or vertical padding for button height.
- Don't show status by color alone.
- Don't pile on shadows — depth is a 1px border plus, at most, a finely-layered low-alpha shadow stack.
- Don't set body copy in pure black (`#000000`) — the ink is #171717 and body steps to `{colors.body}`.
- Don't add a second decorative system — the mesh gradient is the only flourish; everything else is ink on white.
- Don't loosen the display tracking — large Geist headings carry tight negative letter-spacing by design.
- Don't use any third-party logo or wordmark, and never word a mention as an endorsement or partnership. Naming a third-party tool as a plain fact ("Canva and other design apps work in pixels") is fine in guide copy and helper notes.
