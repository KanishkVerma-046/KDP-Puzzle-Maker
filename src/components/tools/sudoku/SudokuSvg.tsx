import { PAPER_SVG, paperFill } from '@components/generator/paper';
import type { BuiltInFontId } from '@lib/pdf/fit';
import { previewFontFamily } from '@components/generator/preview-font';
import { cx } from '@components/ui/cx';
import { FONT_WEIGHTS } from '@lib/tools/page-fonts';
import type { SudokuPage } from '@lib/tools/sudoku-page';

export interface SudokuSvgProps {
  page: SudokuPage;
  /** Accessible name; leave out for a decorative copy (the printed pages). */
  label?: string;
  class?: string;
}

/** translate="no": page translation would rewrite the digits and labels. Preact types it as a boolean, HTML wants "no". */
export const NO_TRANSLATE = { translate: 'no' } as Record<string, string>;

/**
 * One printable sudoku page (one puzzle or a sheet) as SVG, drawn from the same layout as
 * the PDF: page size in points, ink on white paper in either theme, filled-in digits in
 * the answer grey, lines butt-capped under each frame.
 */
export function SudokuSvg({ page, label, class: className }: SudokuSvgProps) {
  const { width, height, lines, frames, texts } = page;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      class={cx('block h-auto w-full', PAPER_SVG, className)}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' })}
      focusable="false"
      {...NO_TRANSLATE}
    >
      <rect width={width} height={height} class="fill-paper" />
      <g class="stroke-paper-ink" fill="none" stroke-linecap="butt">
        {lines.map((l, i) => (
          <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke-width={l.width} />
        ))}
        {frames.map((f, i) => (
          <rect key={`f${i}`} x={f.x} y={f.y} width={f.width} height={f.height} stroke-width={f.strokeWidth} stroke-linejoin="miter" />
        ))}
      </g>
      <g class="tabular-nums [font-kerning:none]">
        {texts.map((t, i) => (
          <text
            key={i}
            x={t.x}
            y={t.y}
            font-size={t.size}
            font-weight={FONT_WEIGHTS[t.font as BuiltInFontId]}
            font-family={previewFontFamily(t.font)}
            text-anchor={t.anchor}
            class={paperFill(t.shade)}
          >
            {t.text}
          </text>
        ))}
      </g>
    </svg>
  );
}

export default SudokuSvg;
