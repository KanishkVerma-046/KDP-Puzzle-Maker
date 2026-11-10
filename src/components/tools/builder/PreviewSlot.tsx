import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';

/*
 * Where the page-by-page preview goes in the review (T24). The preview's code (the page
 * drawing, the renderers and the SVG writer) loads only when the review comes near the
 * screen, so it adds nothing to the builder's first load; until then this keeps its
 * heading and its place.
 */

export const PREVIEW_ID = 'builder-preview';
/** Start loading this far before the preview scrolls into view. */
const LOAD_MARGIN = '800px';

export function PreviewHeading() {
  return (
    <div class="flex flex-col gap-1">
      <h3 id={`${PREVIEW_ID}-title`} class="text-body-lg font-semibold text-ink">
        Page by page
      </h3>
      <p class="max-w-reading text-body-md text-body">
        Every page as it will print, facing pages side by side on a wide screen. Puzzles are made as you turn to them, the same ones the PDF gets.
      </p>
    </div>
  );
}

export function PreviewSlot() {
  const [Preview, setPreview] = useState<ComponentType | null>(null);
  const [failed, setFailed] = useState(false);
  const slot = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = slot.current;
    if (!el) return;
    let started = false;
    const load = () => {
      if (started) return;
      started = true;
      observer?.disconnect();
      import('./BookPreview')
        .then((module) => setPreview(() => module.BookPreview))
        .catch((error: unknown) => {
          console.error('[book preview] didn’t load', error);
          setFailed(true);
        });
    };
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && load(), { rootMargin: LOAD_MARGIN }) : null;
    if (observer) observer.observe(el);
    else load();
    return () => observer?.disconnect();
  }, []);

  if (Preview) return <Preview />;
  return (
    <section ref={slot} aria-labelledby={`${PREVIEW_ID}-title`} class="flex flex-col gap-4 border-t border-border pt-6" id={PREVIEW_ID}>
      <PreviewHeading />
      <div class="flex min-h-96 items-center justify-center rounded-md bg-border-soft p-6 text-body-md text-body">
        {failed ? 'The page preview didn’t load. Reload the page to try again.' : 'Loading the page preview…'}
      </div>
    </section>
  );
}
