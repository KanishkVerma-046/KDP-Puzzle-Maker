import { PAPER_SVG, paperFill } from '@components/generator/paper';
import type { BuiltInFontId } from '@lib/pdf/fit';
import { previewFontFamily } from '@components/generator/preview-font';
import { FONT_WEIGHTS, type WordSearchPage } from '@lib/tools/wordsearch-page';
import { cx } from '@components/ui/cx';

export interface WordSearchSvgProps {
  page: WordSearchPage;
  /** Accessible name; leave out for a decorative copy (the printed pages). */
  label?: string;
  class?: string;
}

/** translate="no": page translation would rewrite the puzzle’s letters. Preact types it as a boolean, HTML wants "no". */
export const NO_TRANSLATE = { translate: 'no' } as Record<string, string>;

/**
 * One printable word search page as SVG, drawn from the same layout as the PDF: page
 * size in points, ink on white paper in either theme, answer marks under the letters.
 */
export function WordSearchSvg({ page, label, class: className }: WordSearchSvgProps) {
  const { width, height, frame, outline, marks, texts } = page;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      class={cx('block h-auto w-full', PAPER_SVG, className)}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' })}
      focusable="false"
      {...NO_TRANSLATE}
    >
      <rect width={width} height={height} class="fill-paper" />
      <g class="stroke-paper-mark" fill="none" stroke-linecap="round" stroke-linejoin="round">
        {marks.map((m, i) =>
          m.shape === 'line' ? (
            <line key={i} x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} stroke-width={m.width} />
          ) : (
            <path key={i} d={m.d} stroke-width={m.width} />
          ),
        )}
      </g>
      {outline ? (
        <path d={outline} fill="none" class="stroke-paper-ink" stroke-width={frame.strokeWidth} stroke-linejoin="round" />
      ) : (
        <rect x={frame.x} y={frame.y} width={frame.width} height={frame.height} fill="none" class="stroke-paper-ink" stroke-width={frame.strokeWidth} />
      )}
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

export default WordSearchSvg;
