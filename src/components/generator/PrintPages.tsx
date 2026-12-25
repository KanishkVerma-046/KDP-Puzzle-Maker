import type { ComponentChildren } from 'preact';
import { createPortal } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { printPagesUp } from './output';

export interface PrintPagesProps {
  /** Page size in points: printing uses it for @page, each page fills it. */
  width: number;
  height: number;
  /** One child per printed page. */
  children: ComponentChildren;
}

/**
 * The pages a generator prints, mounted straight under <body> as `.print-pages`. On
 * screen they are hidden; when printing, global.css hides everything else, and @page
 * takes the page size with no margin, since each page already holds its own margins.
 * The @page rule goes in through the CSSOM (a constructed stylesheet): the CSP blocks
 * <style> elements made at run time, not stylesheets built in script.
 */
export function PrintPages({ width, height, children }: PrintPagesProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!mounted) return;
    printPagesUp.value = true;
    return () => void (printPagesUp.value = false);
  }, [mounted]);
  useEffect(() => {
    if (!('adoptedStyleSheets' in document)) return;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`@media print { @page { size: ${width}pt ${height}pt; margin: 0; } }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet);
    };
  }, [width, height]);
  if (!mounted) return null;
  const pages = Array.isArray(children) ? children.filter(Boolean) : [children];
  return createPortal(
    <div class="print-pages" aria-hidden="true">
      {pages.map((page, i) => (
        <div key={i} class="print-page" style={{ width: `${width}pt`, height: `${height}pt` }}>
          {page}
        </div>
      ))}
    </div>,
    document.body,
  );
}

export default PrintPages;
