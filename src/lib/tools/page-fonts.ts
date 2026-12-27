import type { BuiltInFontId, PdfFontId } from '@lib/pdf/fit';

/** CSS font weight for each PDF font (previews set every font in Geist or Atkinson). */
export const FONT_WEIGHTS: Record<BuiltInFontId, number> = {
  'geist-regular': 400,
  'geist-medium': 500,
  'geist-semibold': 600,
  'atkinson-regular': 400,
  'atkinson-bold': 700,
};

export const isLargePrintFont = (font: PdfFontId): boolean => font.startsWith('atkinson');
