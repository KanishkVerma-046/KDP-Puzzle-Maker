import { drawnText, type CoverTemplate } from './template';
import { templateDrawing, type Line, type TemplateOp } from './drawing';

/*
 * The template as an SVG file: the same drawing list as the PDF and PNG, in points
 * (viewBox) with the physical size in inches on the root, so design apps import it at
 * the cover's real size. Text names Geist first; apps without it use their sans-serif.
 */

export type TemplateBackground = 'white' | 'transparent';

const PT = 72;
/** Points, rounded to keep the file small (0.001 pt is far below a printer dot). */
const n = (inches: number) => String(Math.round(inches * PT * 1000) / 1000);
const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const strokeAttrs = (line: Line) =>
  ` stroke="${line.color.hex}" stroke-width="${line.width}"${line.dash ? ` stroke-dasharray="${line.dash.join(' ')}"` : ''}`;

function element(op: TemplateOp): string {
  switch (op.kind) {
    case 'rect': {
      const { x, y, width, height } = op.box;
      const fill = op.fill ? ` fill="${op.fill.color.hex}" fill-opacity="${op.fill.opacity}"` : ' fill="none"';
      const stroke = op.stroke ? strokeAttrs(op.stroke) : '';
      return `<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}"${fill}${stroke}/>`;
    }
    case 'line':
      return `<line x1="${n(op.x1)}" y1="${n(op.y1)}" x2="${n(op.x2)}" y2="${n(op.y2)}"${strokeAttrs(op.stroke)}/>`;
    case 'text': {
      const { label } = op;
      const anchor = label.anchor === 'middle' ? ' text-anchor="middle"' : '';
      const turn = label.vertical ? ` transform="rotate(90 ${n(label.x)} ${n(label.y)})"` : '';
      return `<text x="${n(label.x)}" y="${n(label.y)}" font-size="${label.size}" font-weight="${label.weight}" fill="${op.color.hex}"${anchor}${turn}>${esc(drawnText(label.text))}</text>`;
    }
  }
}

export function templateSvg(template: CoverTemplate, { background }: { background: TemplateBackground }): string {
  const w = n(template.width);
  const h = n(template.height);
  const body = templateDrawing(template).map(element).join('\n');
  const title = `KDP paperback cover template, ${template.trim.label}, ${template.pageCount} pages`;
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${template.width}in" height="${template.height}in" viewBox="0 0 ${w} ${h}" font-family="Geist, Arial, Helvetica, sans-serif">`,
    `<title>${esc(drawnText(title))}</title>`,
    background === 'white' ? `<rect width="${w}" height="${h}" fill="#ffffff"/>` : '',
    body,
    '</svg>',
    '',
  ]
    .filter(Boolean)
    .join('\n');
}
