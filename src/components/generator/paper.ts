import { ANSWER_SHADE, SHADES } from '@lib/pdf/fit';

/*
 * Paper previews (the printed page as SVG) in the PDF's inks: black, and the answer grey
 * (`paper-mark`, 60%). The page models carry each item's PDF shade, so a preview can't
 * colour anything the PDF doesn't.
 */

/** The fill class for a PDF shade; any other shade is a bug in the page model. */
export function paperFill(shade: number): 'fill-paper-ink' | 'fill-paper-mark' {
  if (shade === SHADES.black) return 'fill-paper-ink';
  if (shade === ANSWER_SHADE) return 'fill-paper-mark';
  throw new Error(`No paper ink for shade ${shade}.`);
}

/**
 * Classes for a paper SVG on screen: grayscale, as the PDF is DeviceGray. Windows'
 * sub-pixel text smoothing otherwise fringes small preview text (the 8 pt credit line)
 * red and blue. Off in print, where a filter can make the browser rasterize the page.
 */
export const PAPER_SVG = 'grayscale print:filter-none';
