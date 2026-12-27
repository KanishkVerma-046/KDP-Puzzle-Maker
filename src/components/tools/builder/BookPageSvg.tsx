import { PAPER_SVG } from '@components/generator/paper';
import { previewFontFamily } from '@components/generator/preview-font';
import { cx } from '@components/ui/cx';
import type { BookSlot } from '@lib/book/layout';
import { ANSWER_SHADE, SHADES } from '@lib/pdf/guards';
import { isSellerFont, sellerFont } from '@lib/pdf/seller-font';
import type { BuiltInFontId, SellerFontId } from '@lib/pdf/fit';
import type { SvgPage, SvgShape } from '@lib/pdf/svg-writer';
import type { GuideRect, MarginGuides } from '@lib/tools/book-preview';
import { FONT_WEIGHTS } from '@lib/tools/page-fonts';

/*
 * One book page in the preview: the page's display list as SVG (the PDF's drawing, in
 * paper inks on white in either theme), a placeholder in each slot whose puzzle is still
 * being made, and the "Show margins" overlay on top (in its own SVG, outside the paper's
 * grayscale filter, so its colours stay; each area is also named in the legend).
 */

/** translate="no": page translation would rewrite the puzzles' letters and labels. */
const NO_TRANSLATE = { translate: 'no' } as Record<string, string>;

const FILLS: Record<number, string> = {
  [SHADES.black]: 'fill-paper-ink',
  [ANSWER_SHADE]: 'fill-paper-mark',
  [SHADES.mid]: 'fill-paper-rule',
  [SHADES.light]: 'fill-paper-light',
};
const STROKES: Record<number, string> = {
  [SHADES.black]: 'stroke-paper-ink',
  [ANSWER_SHADE]: 'stroke-paper-mark',
  [SHADES.mid]: 'stroke-paper-rule',
  [SHADES.light]: 'stroke-paper-light',
};

function ink(table: Record<number, string>, shade: number): string {
  const found = table[shade];
  if (!found) throw new Error(`No paper ink for shade ${shade}.`);
  return found;
}

/** Text in the seller's font as its own outlines: exactly the glyphs and advances the PDF draws. */
function SellerText({ font, shape }: { font: SellerFontId; shape: Extract<SvgShape, { kind: 'text' }> }) {
  const { glyphs, unitsPerEm } = sellerFont(font);
  const scale = shape.size / unitsPerEm;
  let pen = 0;
  return (
    <g transform={`translate(${shape.x} ${shape.y}) scale(${scale} ${-scale})`} class={ink(FILLS, shape.shade)} data-text={shape.text}>
      {[...shape.text].map((ch, i) => {
        const { advance, d } = glyphs[ch]!;
        const x = pen;
        pen += advance;
        return d && <path key={i} d={d} transform={`translate(${x} 0)`} />;
      })}
    </g>
  );
}

function Shape({ shape }: { shape: SvgShape }) {
  if (shape.kind === 'text') {
    if (isSellerFont(shape.font)) return <SellerText font={shape.font} shape={shape} />;
    return (
      <text
        x={shape.x}
        y={shape.y}
        font-size={shape.size}
        font-weight={FONT_WEIGHTS[shape.font as BuiltInFontId]}
        font-family={previewFontFamily(shape.font)}
        class={ink(FILLS, shape.shade)}
        {...(shape.turned && { transform: `rotate(90 ${shape.x} ${shape.y})` })}
      >
        {shape.text}
      </text>
    );
  }
  const { stroke } = shape;
  return (
    <path
      d={shape.d}
      class={cx(shape.fill === null ? 'fill-none' : ink(FILLS, shape.fill), stroke && ink(STROKES, stroke.shade))}
      {...(stroke && {
        'stroke-width': stroke.width,
        'stroke-linecap': stroke.cap,
        'stroke-linejoin': stroke.join,
        ...(stroke.dash && { 'stroke-dasharray': stroke.dash }),
      })}
    />
  );
}

/** A PDF box (y up) in the SVG's coordinates (y down). */
const flip = (box: BookSlot['box'], height: number): GuideRect => ({ x: box.x, y: height - box.y - box.height, width: box.width, height: box.height });

function Placeholder({ slot, height, failed }: { slot: BookSlot; height: number; failed: boolean }) {
  const r = flip(slot.box, height);
  const size = Math.max(7, Math.min(12, r.width / 14));
  return (
    <g>
      <rect x={r.x} y={r.y} width={r.width} height={r.height} rx={4} class="fill-paper stroke-paper-rule" stroke-width={1} stroke-dasharray="4 3" />
      <text x={r.x + r.width / 2} y={r.y + r.height / 2} text-anchor="middle" dominant-baseline="middle" font-size={size} font-family="var(--font-sans)" class="fill-paper-mark">
        {failed ? `${slot.label} couldn’t be made` : `Making ${slot.label}…`}
      </text>
    </g>
  );
}

function Overlay({ guides, width, height }: { guides: MarginGuides; width: number; height: number }) {
  const { trim, content, gutter, band } = guides;
  const label = Math.max(7, Math.min(11, gutter.width * 0.45));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} class="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" focusable="false" data-overlay>
      <rect x={gutter.x} y={gutter.y} width={gutter.width} height={gutter.height} class="fill-accent-violet/20" data-guide="gutter" />
      <text
        x={gutter.x + gutter.width / 2}
        y={gutter.y + gutter.height / 2}
        text-anchor="middle"
        dominant-baseline="middle"
        font-size={label}
        font-family="var(--font-sans)"
        class="fill-accent-violet"
        transform={`rotate(-90 ${gutter.x + gutter.width / 2} ${gutter.y + gutter.height / 2})`}
      >
        Gutter
      </text>
      {band && <rect x={band.x} y={band.y} width={band.width} height={band.height} class="fill-accent-amber/30" data-guide="band" />}
      <rect x={content.x} y={content.y} width={content.width} height={content.height} class="fill-none stroke-link" stroke-width={1} stroke-dasharray="5 3" vector-effect="non-scaling-stroke" data-guide="content" />
      <rect x={trim.x} y={trim.y} width={trim.width} height={trim.height} class="fill-none stroke-paper-ink" stroke-width={1} vector-effect="non-scaling-stroke" data-guide="trim" />
    </svg>
  );
}

export interface BookPageSvgProps {
  page: SvgPage;
  /** Accessible name: "Page 7, right-hand page: Puzzle 1 (Word search)". */
  label: string;
  missing: readonly BookSlot[];
  isFailed: (slot: BookSlot) => boolean;
  guides: MarginGuides | null;
  /** The page number, for tests and browser checks. */
  number: number;
  side: 'left' | 'right';
}

export function BookPageSvg({ page, label, missing, isFailed, guides, number, side }: BookPageSvgProps) {
  const { width, height, shapes } = page;
  return (
    <div class="relative" data-page={number} data-side={side}>
      <svg viewBox={`0 0 ${width} ${height}`} class={cx('block h-auto w-full', PAPER_SVG)} role="img" aria-label={label} focusable="false" {...NO_TRANSLATE}>
        <rect width={width} height={height} class="fill-paper" />
        <g class="[font-kerning:none]">
          {shapes.map((shape, i) => (
            <Shape key={i} shape={shape} />
          ))}
        </g>
        {missing.map((slot) => (
          <Placeholder key={slot.label} slot={slot} height={height} failed={isFailed(slot)} />
        ))}
      </svg>
      {guides && <Overlay guides={guides} width={width} height={height} />}
    </div>
  );
}
