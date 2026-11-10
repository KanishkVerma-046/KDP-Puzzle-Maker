import type { InkPaperId } from '@lib/kdp';
import { paperParam } from '@lib/tools/book';

/** The template downloads: a PDF, a 300 DPI PNG on white or transparent, and an SVG. */
export type TemplateFormat = 'pdf' | 'png-white' | 'png-transparent' | 'svg';

export const TEMPLATE_FORMATS: readonly TemplateFormat[] = ['pdf', 'png-white', 'png-transparent', 'svg'];

export interface TemplateBook {
  /** A trim id from @lib/kdp ("6x9"). */
  trim: string;
  /** The even page count KDP prints. */
  pageCount: number;
  paper: InkPaperId;
}

const EXTENSIONS: Record<TemplateFormat, string> = { pdf: 'pdf', 'png-white': 'png', 'png-transparent': 'png', svg: 'svg' };
export const TEMPLATE_MIME: Record<TemplateFormat, string> = {
  pdf: 'application/pdf',
  'png-white': 'image/png',
  'png-transparent': 'image/png',
  svg: 'image/svg+xml',
};

/** "kdp-cover-template-6x9-120-pages-white.pdf"; the transparent PNG adds "-transparent". */
export function templateFileName(format: TemplateFormat, { trim, pageCount, paper }: TemplateBook): string {
  const transparent = format === 'png-transparent' ? '-transparent' : '';
  return `kdp-cover-template-${trim}-${pageCount}-pages-${paperParam(paper)}${transparent}.${EXTENSIONS[format]}`;
}
