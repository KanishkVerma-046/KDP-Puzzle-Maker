import type { Units } from '@lib/tools/book';
import type { Box, Dimension, Label } from '@lib/tools/cover-diagram';
import type { MarginResult } from '@lib/tools/margins';
import {
  spreadDiagram,
  spreadDiagramDescription,
  type SpreadDiagram as Diagram,
  type SpreadPage,
} from '@lib/tools/spread-diagram';

interface Props {
  result: MarginResult;
  units: Units;
  /** Prefix for the SVG ids (title, description, patterns); unique per page. */
  id: string;
  /** The accessible name, e.g. "Margins on facing pages of 6 × 9 in". */
  title: string;
}

/**
 * Two facing pages drawn to scale from contentBox(): bleed (hatched) on the outside
 * edges when on, trim lines, the fold, the gutters (shaded) on the inside edges and the
 * live area (dashed). Renders both label layouts and lets a container query show one:
 * compact below 34rem, full (adds the live area size) above, as the cover diagram does.
 */
export function SpreadDiagram({ result, units, id, title }: Props) {
  const description = spreadDiagramDescription(result, units);
  return (
    <figure class="not-prose @container flex flex-col gap-4">
      <div class="@max-[34rem]:hidden">
        <DiagramSvg diagram={spreadDiagram(result, units, 'full')} id={`${id}-full`} title={title} description={description} />
      </div>
      <div class="@min-[34rem]:hidden">
        <DiagramSvg
          diagram={spreadDiagram(result, units, 'compact')}
          id={`${id}-compact`}
          title={title}
          description={description}
        />
      </div>
      <Legend id={id} bleed={result.bleed} />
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

      {d.bleed.map((strip) => (
        <rect {...box(strip)} fill={`url(#${hatch})`} />
      ))}
      {d.bleed.length > 0 && <rect {...box(d.spread)} fill="none" class="stroke-input" stroke-width="1" />}

      <Page page={d.left} />
      <Page page={d.right} />

      <line x1={d.fold} y1={d.left.trim.y} x2={d.fold} y2={d.left.trim.y + d.left.trim.height} class="stroke-mute" stroke-width="1" />

      <Text label={d.left.name} class="fill-ink" />
      <Text label={d.right.name} class="fill-ink" />

      {d.dimensions.map((dimension) => (
        <DimensionLine dimension={dimension} />
      ))}
    </svg>
  );
}

const box = ({ x, y, width, height }: Box) => ({ x, y, width, height });

function Page({ page }: { page: SpreadPage }) {
  return (
    <g>
      <rect {...box(page.trim)} class="fill-surface" />
      <rect {...box(page.gutter)} class="fill-border" />
      <rect {...box(page.live)} fill="none" class="stroke-body" stroke-width="1" stroke-dasharray="4 3" />
      <rect {...box(page.trim)} fill="none" class="stroke-ink" stroke-width="1.5" />
      {page.liveLabels.map((label, i) => (
        <Text label={label} class={i === 0 ? 'fill-mute' : 'fill-body'} />
      ))}
    </g>
  );
}

function Hatch({ id }: { id: string }) {
  return (
    <pattern id={id} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="5" class="stroke-input" stroke-width="1" />
    </pattern>
  );
}

function Text({ label, class: className }: { label: Label; class: string }) {
  return (
    <text x={label.x} y={label.y} text-anchor={label.anchor} class={`${className} tabular-nums`}>
      {label.text}
    </text>
  );
}

const TICK = 4;

function DimensionLine({ dimension: dim }: { dimension: Dimension }) {
  return (
    <g>
      <g class="stroke-mute" stroke-width="1">
        <line x1={dim.x1} y1={dim.y1} x2={dim.x2} y2={dim.y2} />
        <line x1={dim.x1} y1={dim.y1 - TICK} x2={dim.x1} y2={dim.y1 + TICK} />
        <line x1={dim.x2} y1={dim.y2 - TICK} x2={dim.x2} y2={dim.y2 + TICK} />
      </g>
      <Text label={dim.label} class="fill-body" />
    </g>
  );
}

/** What each mark means: visible text, so no mark relies on its look alone. */
function Legend({ id, bleed }: { id: string; bleed: boolean }) {
  const swatch = 'h-3.5 w-6 shrink-0';
  return (
    <figcaption>
      <ul class="grid gap-x-6 gap-y-2 text-body-sm text-body sm:grid-cols-2">
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <rect x="0.5" y="0.5" width="23" height="13" fill="none" class="stroke-body" stroke-dasharray="4 3" />
          </svg>
          Live area: keep puzzles and text inside
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <rect x="0.5" y="0.5" width="23" height="13" class="fill-border stroke-input" />
          </svg>
          Gutter, the inside margin at the fold
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <line x1="0" y1="7" x2="24" y2="7" class="stroke-ink" stroke-width="1.5" />
          </svg>
          Trim line, the edge of the printed page
        </li>
        <li class="flex items-center gap-2">
          <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
            <line x1="12" y1="0" x2="12" y2="14" class="stroke-mute" stroke-width="1" />
          </svg>
          Fold, where the pages meet the spine
        </li>
        {bleed && (
          <li class="flex items-center gap-2">
            <svg class={swatch} viewBox="0 0 24 14" aria-hidden="true">
              <defs>
                <Hatch id={`${id}-legend-hatch`} />
              </defs>
              <rect x="0.5" y="0.5" width="23" height="13" fill={`url(#${id}-legend-hatch)`} class="stroke-input" />
            </svg>
            Bleed, trimmed off after printing
          </li>
        )}
      </ul>
    </figcaption>
  );
}
