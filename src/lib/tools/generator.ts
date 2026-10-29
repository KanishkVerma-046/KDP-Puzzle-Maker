import { formatDimensions, getTrim, PAPERBACK_TRIMS } from '@lib/kdp';
import { isHomeSize, type PrintablePageSize } from '@lib/pdf/fit';

/*
 * Settings helpers every puzzle maker shares: seeds, page sizes, on/off URL values and
 * file names. Each maker's own logic lives in src/lib/tools/<tool>.ts.
 */

export const MAX_SEED = 0xffffffff;

const WHOLE = /^\d+$/;

/** A seed from text: a whole number 0–4294967295, else null. */
export function parseSeed(text: string): number | null {
  const t = text.trim();
  if (!WHOLE.test(t) || t.length > 10) return null;
  const n = Number(t);
  return n <= MAX_SEED ? n : null;
}

/** 'on' → true, 'off' → false, anything else → null. */
export const onOff = (value: string | null): boolean | null => (value === 'on' ? true : value === 'off' ? false : null);

const TRIM_IDS = new Set(PAPERBACK_TRIMS.trims.map((t) => t.id));
export const isPageSize = (value: string): boolean => isHomeSize(value) || TRIM_IDS.has(value);

export function pageSizeLabel(pageSize: PrintablePageSize): string {
  if (pageSize === 'letter') return 'Letter';
  if (pageSize === 'a4') return 'A4';
  return getTrim(pageSize).label;
}

export type PageSizeOption = { value: string; label: string } | { label: string; options: { value: string; label: string; disabled?: boolean }[] };

/** Letter, A4, then every KDP trim under "KDP book sizes". */
export function pageSizeOptions(): PageSizeOption[] {
  return [
    { value: 'letter', label: `Letter (${formatDimensions(8.5, 11, 'in')})` },
    { value: 'a4', label: `A4 (${formatDimensions(210, 297, 'mm')})` },
    { label: 'KDP book sizes', options: PAPERBACK_TRIMS.trims.map((t) => ({ value: t.id, label: t.label })) },
  ];
}

/** Lower-case ASCII words joined by hyphens: "Café Puzzles!" → "cafe-puzzles". */
export const slugify = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
