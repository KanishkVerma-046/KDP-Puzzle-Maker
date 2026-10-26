import type { CoverLayout } from '@lib/kdp';
import type { Units } from '@lib/tools/book';
import {
  coverDiagram,
  coverDiagramDescription,
  type Box,
  type CoverDiagram as Diagram,
  type Dimension,
  type Label,
} from '@lib/tools/cover-diagram';

interface Props {
  layout: CoverLayout;
  units: Units;
  /** Prefix for the SVG ids (title, description, hatch pattern); unique per page. */
  id: string;
  /** The accessible name, e.g. "Cover layout for 6 × 9 in, 120 pages". */
  title: string;
}

/**
 * The full-wrap cover drawn to scale from coverSize(): bleed (hatched), trim line,
 * fold lines, panels, dashed safe zones, the spine text area and KDP's barcode box.
 * Renders both label layouts and lets a container query show one: compact below 34rem,
 * full (adds the panel widths) above. Static HTML on its own; live inside an island.
 * `not-prose` keeps the guide's list styles off the legend.
 */
export function CoverDiagram({ layout, units, id, title }: Props) {
  const description = coverDiagramDescription(layout, units);
  return (
    <figure class="not-prose @container flex flex-col gap-4">
      <div class="@max-[34rem]:hidden">
        <DiagramSvg diagram={coverDiagram(layout, units, 'full')} id={`${id}-full`} title={title} description={description} />
      </div>
      <div class="@min-[34rem]:hidden">
        <DiagramSvg
          diagram={coverDiagram(layout, units, 'compact')}
          id={`${id}-compact`}
          title={title}
          description={description}
        />
      </div>
      <Legend id={id} spineText={layout.safeZones.spine !== null} />
    </figure>
  );
}

function DiagramSvg({ diagram: d, id, title, description }: { diagram: Diagram; id: string; title: string; description: string }) {
  const hatch = `${id}-hatch`;
  return (
    <svg
      viewBox={`0 0 ${d.width} ${d.height}`}
      role="img"
      aria-labelledby={`${id}-title ${id}-desc`}
      class={d.variant === 'full' ? 'mx-auto block h-auto w-full max-w-3xl' : 'mx-auto block h-auto w-full max-w-104'}
      font-size={d.font}
    >
      <title id={`${id}-title`}>{title}</title>
      <desc id={`${id}-desc`}>{description}</desc>
      <defs>
        <Hatch id={hatch} />
      </defs>

      {/* Bleed: everything outside the trim line is cut off. */}
      <rect {...box(d.cover)} fill={`url(#${hatch})`} class="stroke-input" stroke-width="1" />
      <rect {...box(d.trim)} class="fill-surface" />

      {d.safe.spine && <rect {...box(d.safe.spine)} class="fill-border-soft stroke-body" stroke-width="1" stroke-dasharray="3 2" />}
      <rect {...box(d.safe.back)} fill="none" class="stroke-body" stroke-width="1" stroke-dasharray="4 3" />
      <rect {...box(d.safe.front)} fill="none" class="stroke-body" stroke-width="1" stroke-dasharray="4 3" />

      {d.folds.map((x) => (
        <line x1={x} y1={d.trim.y} x2={x} y2={d.trim.y + d.trim.height} class="stroke-mute" stroke-width="1" />
      ))}
      <rect {...box(d.trim)} fill="none" class="stroke-ink" stroke-width="1.5" />

      <Barcode box={d.barcode} />

      <Text label={d.panelLabels.back} class="fill-mute" />
      <Text label={d.panelLabels.front} class="fill-mute" />

      <line
        x1={d.spineLabel.x}
        y1={d.spineLabel.leader.y1}
        x2={d.spineLabel.x}
        y2={d.spineLabel.leader.y2}
        class="stroke-body"
        stroke-width="1"
      />
      <Text label={d.spineLabel} class="fill-ink" />

      {d.dimensions.map((dimension) => (
        <DimensionLine dimension={dimension} />
      ))}
    </svg>
  );
}

const box = ({ x, y, width, height }: Box) => ({ x, y, width, height });

function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="5" class="stroke-input" stroke-width="1" />
    </pattern>
  );
}

function Text({ label, class: className }: { label: Label; class: string }) {
  return (
    <text
      x={label.x}
      y={label.y}
      text-anchor={label.anchor}
      transform={label.vertical ? `rotate(-90 ${label.x} ${label.y})` : undefined}
      class={`${className} tabular-nums`}
    >
      {label.text}
    </text>
  );
}

const TICK = 4;

function DimensionLine({ dimension: dim }: { dimension: Dimension }) {
  const vertical = dim.x1 === dim.x2;
  const tick = (x: number, y: number) =>
    vertical ? <line x1={x - TICK} y1={y} x2={x + TICK} y2={y} /> : <line x1={x} y1={y - TICK} x2={x} y2={y + TICK} />;
  return (
    <g>
      <g class="stroke-mute" stroke-width="1">
        <line x1={dim.x1} y1={dim.y1} x2={dim.x2} y2={dim.y2} />
        {tick(dim.x1, dim.y1)}
        {tick(dim.x2, dim.y2)}
      </g>
      <Text label={dim.label} class="fill-body" />
    </g>
  );
}

/** KDP's barcode box: a white box with a few bars, so it reads as a barcode at any size. */
function Barcode({ box: b }: { box: Box }) {
  const bars = [0, 0.09, 0.15, 0.27, 0.34, 0.46, 0.55, 0.61, 0.73, 0.82, 0.9];
  const widths = [2, 1, 3, 1, 2, 3, 1, 2, 1, 3, 2];
  const unit = b.width / 70;
  return (
    <g>
      <rect {...box(b)} class="fill-canvas stroke-ink" stroke-width="1" />
      <g class="fill-ink">
        {bars.map((at, i) => (
          <rect x={b.x + b.width * (0.12 + at * 0.76)} y={b.y + b.height * 0.2} width={widths[i] * unit} height={b.height * 0.6} />
        ))}
      </g>
    </g>
  );
}

/** What each mark means: visible text, so no mark relies on its look alone. */
function Legend({ id, spineText }: { id: string; spineText: boolean }) {
  const swatch = 'h-3.5 w-6 shrink-0';
  return (
    <figcaption>
      <ul class="grid gap-x-6 gap-y-2 text-body-sm text-body sm:grid-cols-2">
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <defs>
              <Hatch id={`${id}-legend-hatch`} />
            </defs>
            <rect x="0.5" y="0.5" width="23" height="13" fill={`url(#${id}-legend-hatch)`} class="stroke-input" />
          </svg>
          Bleed, trimmed off after printing
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <line x1="0" y1="7" x2="24" y2="7" class="stroke-ink" stroke-width="1.5" />
          </svg>
          Trim line, the edge of the printed book
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <line x1="12" y1="0" x2="12" y2="14" class="stroke-mute" stroke-width="1" />
          </svg>
          Fold lines at the spine edges
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <rect x="0.5" y="0.5" width="23" height="13" fill="none" class="stroke-body" stroke-dasharray="4 3" />
          </svg>
          Safe zone: keep text and logos inside
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <rect x="0.5" y="0.5" width="23" height="13" class="fill-border-soft stroke-body" stroke-dasharray="3 2" />
          </svg>
          {spineText ? 'Spine text area' : 'Spine text area (none on this book)'}
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <rect x="0.5" y="0.5" width="23" height="13" class="fill-canvas stroke-ink" />
            <g class="fill-ink">
              <rect x="5" y="3" width="1.5" height="8" />
              <rect x="8" y="3" width="1" height="8" />
              <rect x="10.5" y="3" width="2" height="8" />
              <rect x="14" y="3" width="1" height="8" />
              <rect x="16.5" y="3" width="2" height="8" />
            </g>
          </svg>
          Barcode box (KDP sets the exact spot)
        </li>
      </ul>
    </figcaption>
  );
}
