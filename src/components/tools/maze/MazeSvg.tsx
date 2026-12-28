import { PAPER_SVG, paperFill } from '@components/generator/paper';
import { previewFontFamily } from '@components/generator/preview-font';
import { cx } from '@components/ui/cx';
import type { BuiltInFontId, Point } from '@lib/pdf/fit';
import { FONT_WEIGHTS } from '@lib/tools/page-fonts';
import type { MazeLine, MazePage } from '@lib/tools/maze-page';

export interface MazeSvgProps {
  page: MazePage;
  /** Accessible name; leave out for a decorative copy (the printed pages). */
  label?: string;
  class?: string;
}

/** translate="no": page translation would rewrite Start and Finish. Preact types it as a boolean, HTML wants "no". */
export const NO_TRANSLATE = { translate: 'no' } as Record<string, string>;

/** All of a maze's walls as one path: they share a width and square caps. */
const wallPath = (walls: readonly MazeLine[]) => walls.map((w) => `M${w.x1} ${w.y1}L${w.x2} ${w.y2}`).join('');
const points = (ps: readonly Point[]) => ps.map((p) => `${p.x},${p.y}`).join(' ');

/**
 * One printable maze page (one maze or a sheet) as SVG, drawn from the same layout as the
 * PDF: page size in points, ink on white paper in either theme, the solution path in the
 * answer grey with round caps, walls square-capped, Start and Finish arrows.
 */
export function MazeSvg({ page, label, class: className }: MazeSvgProps) {
  const { width, height, mazes, texts } = page;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      class={cx('block h-auto w-full', PAPER_SVG, className)}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' })}
      focusable="false"
      {...NO_TRANSLATE}
    >
      <rect width={width} height={height} class="fill-paper" />
      {mazes.map((maze, i) => (
        <g key={i}>
          {maze.path?.d && (
            <path d={maze.path.d} fill="none" class="stroke-paper-mark" stroke-width={maze.path.width} stroke-linecap="round" stroke-linejoin="round" />
          )}
          {maze.path && !maze.path.d && (
            <polyline
              points={points(maze.path.points)}
              fill="none"
              class="stroke-paper-mark"
              stroke-width={maze.path.width}
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          )}
          <path d={wallPath(maze.walls) + (maze.arcs ?? '')} fill="none" class="stroke-paper-ink" stroke-width={maze.wallWidth} stroke-linecap={maze.wallCap ?? 'square'} />
          {maze.arrows.map((a, k) => (
            <g key={k}>
              <line x1={a.shaft.x1} y1={a.shaft.y1} x2={a.shaft.x2} y2={a.shaft.y2} class="stroke-paper-ink" stroke-width={a.shaft.width} stroke-linecap="butt" />
              <polygon points={points(a.head)} class="fill-paper-ink" />
            </g>
          ))}
        </g>
      ))}
      <g class="tabular-nums [font-kerning:none]">
        {texts.map((t, i) => (
          <text key={i} x={t.x} y={t.y} font-size={t.size} font-weight={FONT_WEIGHTS[t.font as BuiltInFontId]} font-family={previewFontFamily(t.font)} class={paperFill(t.shade)}>
            {t.text}
          </text>
        ))}
      </g>
    </svg>
  );
}

export default MazeSvg;
