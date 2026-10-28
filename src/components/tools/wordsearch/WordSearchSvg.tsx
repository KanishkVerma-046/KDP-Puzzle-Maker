import { PREVIEW_ATKINSON_FAMILY } from '@components/generator/preview-font';
import { FONT_WEIGHTS, isLargePrintFont, type WordSearchPage } from '@lib/tools/wordsearch-page';
import { cx } from '@components/ui/cx';

export interface WordSearchSvgProps {
  page: WordSearchPage;
  /** Accessible name; leave out for a decorative copy (the printed pages). */
  label?: string;
  class?: string;
}

/** translate="no": page translation would rewrite the puzzle’s letters. Preact types it as a boolean, HTML wants "no". */
export const NO_TRANSLATE = { translate: 'no' } as Record<string, string>;

// Large print shows Atkinson Hyperlegible once its preview woff2 has loaded (fetched when
// large print is switched on); Geist stands in until then. Letters and positions are the PDF's.
const family = (font: Parameters<typeof isLargePrintFont>[0]) =>
  isLargePrintFont(font) ? `"${PREVIEW_ATKINSON_FAMILY}", var(--font-sans)` : 'var(--font-sans)';

/**
 * One printable word search page as SVG, drawn from the same layout as the PDF: page
 * size in points, ink on white paper in either theme, answer marks under the letters.
 */
export function WordSearchSvg({ page, label, class: className }: WordSearchSvgProps) {
  const { width, height, frame, marks, texts } = page;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      class={cx('block h-auto w-full', className)}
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
      <rect x={frame.x} y={frame.y} width={frame.width} height={frame.height} fill="none" class="stroke-paper-ink" stroke-width={frame.strokeWidth} />
      <g class="fill-paper-ink" style={{ fontKerning: 'none', fontVariantNumeric: 'tabular-nums' }}>
        {texts.map((t, i) => (
          <text
            key={i}
            x={t.x}
            y={t.y}
            font-size={t.size}
            font-weight={FONT_WEIGHTS[t.font]}
            font-family={family(t.font)}
            text-anchor={t.anchor}
          >
            {t.text}
          </text>
        ))}
      </g>
    </svg>
  );
}

export default WordSearchSvg;
