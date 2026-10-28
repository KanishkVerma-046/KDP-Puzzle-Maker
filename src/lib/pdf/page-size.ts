import { inToPt, interiorPageSize, type TrimSize } from '@lib/kdp';

/** A PDF page size: a KDP trim, exactly, or with bleed on the top, bottom and outside edge. */
export interface PageSize {
  trim: TrimSize;
  bleed: boolean;
}

/** Page width and height in points. */
export function pageSizePt({ trim, bleed }: PageSize): { width: number; height: number } {
  const size = interiorPageSize(trim, { bleed });
  return { width: inToPt(size.width), height: inToPt(size.height) };
}
