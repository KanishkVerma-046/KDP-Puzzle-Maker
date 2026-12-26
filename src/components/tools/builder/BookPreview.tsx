import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { loadPreviewFont } from '@components/generator/preview-font';
import { Button } from '@components/ui/Button';
import { cx } from '@components/ui/cx';
import { Icon } from '@components/ui/Icon';
import { Switch } from '@components/ui/Switch';
import type { BookLayout, BookPage, BookSlot } from '@lib/book/layout';
import { bookPageList, bookPageSize } from '@lib/book/page-drawing';
import { inToPt, INTERIOR } from '@lib/kdp';
import { svgPage } from '@lib/pdf/svg-writer';
import {
  itemsForPages,
  jumpTargets,
  marginGuides,
  PAGE_MAP_NAMES,
  pageAnnouncement,
  pageMapKind,
  pageTitle,
  type PageMapKind,
} from '@lib/tools/book-preview';
import { BookPageSvg } from './BookPageSvg';
import { focusById } from './fields';
import { createBookPreview } from './preview';
import { ReplacePanel } from './ReplacePanel';
import { PREVIEW_ID, PreviewHeading } from './PreviewSlot';
import { state } from './state';

/*
 * The book builder's page-by-page preview (T24), in the review: every page as it will
 * print, drawn from the same display lists as the PDF (no pdf-lib here). Spreads on wide
 * screens (page 1 alone on the right), one page on phones; a navigator, jump buttons, a
 * "Show margins" overlay and a page map. Puzzles are made on demand (./preview).
 */

export const preview = createBookPreview({ layout: state.layout, lists: state.lists });

/** Spreads from this width; single pages below it. */
const WIDE_QUERY = '(min-width: 48rem)';
const ID = PREVIEW_ID;

const MAP_CLASSES: Record<PageMapKind, string> = {
  front: 'bg-link-soft border-link',
  puzzle: 'bg-ink border-ink',
  solutions: 'bg-mute border-mute',
  blank: 'bg-surface border-input blank-hatch',
};

/** One drawn page, or why it couldn't be drawn. */
function PageView({ layout, page }: { layout: BookLayout; page: BookPage }) {
  const puzzle = preview.puzzleFor.value;
  const failed = preview.failed.value;
  const year = state.year.value;
  const showMargins = preview.margins.value;
  const drawn = useMemo(() => {
    try {
      const { list, missing } = bookPageList(layout, page, { year, puzzle });
      return { ok: true as const, svg: svgPage(list), missing };
    } catch (error) {
      console.error('[book preview] page failed', { page: page.number, error });
      return { ok: false as const, message: error instanceof Error ? error.message : String(error) };
    }
  }, [layout, page, year, puzzle]);
  const guides = useMemo(() => (showMargins ? marginGuides(page, bookPageSize(layout.spec), layout.spec.bleed ? inToPt(INTERIOR.bleed) : 0) : null), [showMargins, layout, page]);
  const isFailed = (slot: BookSlot) => {
    const plan = preview.plan.value;
    if (!plan) return false;
    const keys = preview.keys.value;
    return itemsForPages(plan, [{ slots: [slot] }]).some((i) => failed.has(keys[i]!));
  };
  const side = page.side === 'right' ? 'right-hand' : 'left-hand';
  const title = pageTitle(layout, page);
  return (
    <figure class="flex min-w-0 flex-1 flex-col gap-2">
      {drawn.ok ? (
        <div class="border border-border shadow-whisper">
          <BookPageSvg page={drawn.svg} label={`Page ${page.number}, ${side} page: ${title}`} missing={drawn.missing} isFailed={isFailed} guides={guides} number={page.number} side={page.side} />
        </div>
      ) : (
        <div class="flex aspect-[2/3] items-center justify-center border border-border bg-surface p-4 text-body-sm text-body" data-page={page.number}>
          Page {page.number} can’t be drawn: {drawn.message}
        </div>
      )}
      <figcaption class="text-body-sm text-mute tabular-nums">
        Page {page.number} ({page.side}): {title}
      </figcaption>
    </figure>
  );
}

function PageMap({ layout }: { layout: BookLayout }) {
  const shown = preview.shown.value;
  const [focused, setFocused] = useState<number | null>(null);
  const [readout, setReadout] = useState<number | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const current = shown[0] ?? 1;
  const tabStop = focused ?? current;

  // Keep the current page's block in view as pages turn.
  useEffect(() => {
    const block = strip.current?.querySelector<HTMLElement>(`[data-map-page="${current}"]`);
    if (!block || !strip.current) return;
    const { offsetLeft, offsetWidth } = block;
    const { scrollLeft, clientWidth } = strip.current;
    if (offsetLeft < scrollLeft || offsetLeft + offsetWidth > scrollLeft + clientWidth) strip.current.scrollLeft = offsetLeft - clientWidth / 2;
  }, [current]);

  const focusBlock = (n: number) => {
    const target = Math.min(Math.max(n, 1), layout.pageCount);
    setFocused(target);
    setReadout(target);
    strip.current?.querySelector<HTMLElement>(`[data-map-page="${target}"]`)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const n = focused ?? current;
    const moves: Record<string, number> = { ArrowRight: n + 1, ArrowDown: n + 1, ArrowLeft: n - 1, ArrowUp: n - 1, Home: 1, End: layout.pageCount };
    const to = moves[event.key];
    if (to === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    focusBlock(to);
  };

  const kinds = new Set(layout.pages.map((p) => pageMapKind(p)));
  const about = readout ? layout.pages[readout - 1] : undefined;

  return (
    <div class="flex flex-col gap-2">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h4 id={`${ID}-map-title`} class="text-body-md font-semibold text-ink">
          Page map
        </h4>
        <p class="min-h-6 text-body-sm text-body tabular-nums" aria-hidden="true">
          {about ? `Page ${about.number}: ${pageTitle(layout, about)}` : 'Point at or focus a page to see what it is.'}
        </p>
      </div>
      <div
        ref={strip}
        role="group"
        aria-labelledby={`${ID}-map-title`}
        aria-describedby={`${ID}-map-help`}
        class="flex overflow-x-auto pb-2 pt-1"
        onKeyDown={onKeyDown}
        onPointerLeave={() => setReadout(focused)}
      >
        {layout.pages.map((p) => {
          const kind = pageMapKind(p);
          const isShown = shown.includes(p.number);
          return (
            <button
              key={p.number}
              type="button"
              data-map-page={p.number}
              data-map-kind={kind}
              tabIndex={p.number === tabStop ? 0 : -1}
              aria-label={`Page ${p.number}: ${pageTitle(layout, p)}`}
              aria-current={isShown ? 'page' : undefined}
              title={`Page ${p.number}: ${pageTitle(layout, p)}`}
              // A gap after each right-hand page separates the spreads.
              class={cx('relative h-8 w-6 shrink-0 rounded-[2px] border focus-visible:focus-ring', MAP_CLASSES[kind], p.number % 2 === 1 ? 'mr-2' : 'mr-0.5', isShown ? 'outline-2 outline-offset-2 outline-ink' : 'hover:outline-1 hover:outline-offset-2 hover:outline-input-hover')}
              onClick={() => {
                setFocused(p.number);
                preview.goTo(p.number);
              }}
              onFocus={() => {
                setFocused(p.number);
                setReadout(p.number);
              }}
              onPointerEnter={() => setReadout(p.number)}
            />
          );
        })}
      </div>
      <p id={`${ID}-map-help`} class="sr-only">
        Arrow keys move between pages; Enter shows the page.
      </p>
      <ul class="flex flex-wrap gap-x-5 gap-y-2 text-body-sm text-body">
        {(['front', 'puzzle', 'solutions', 'blank'] as const)
          .filter((k) => kinds.has(k))
          .map((k) => (
            <li key={k} class="flex items-center gap-2">
              <span class={cx('inline-block h-4 w-3 rounded-[2px] border', MAP_CLASSES[k])} aria-hidden="true" />
              {PAGE_MAP_NAMES[k]}
              {k === 'blank' && ' (hatched)'}
            </li>
          ))}
        <li class="flex items-center gap-2">
          <span class="inline-block h-4 w-3 rounded-[2px] border border-border outline-2 outline-offset-1 outline-ink" aria-hidden="true" />
          In view (outlined)
        </li>
      </ul>
    </div>
  );
}

function MarginsLegend({ bleed }: { bleed: boolean }) {
  return (
    <ul class="flex flex-wrap gap-x-5 gap-y-2 text-body-sm text-body" data-margins-legend>
      <li class="flex items-center gap-2">
        <span class="inline-block h-3 w-5 border border-ink bg-paper" aria-hidden="true" />
        {bleed ? 'Trim line (the bleed is outside it)' : 'Trim (the page edge)'}
      </li>
      <li class="flex items-center gap-2">
        <span class="inline-block h-3 w-5 border border-dashed border-link" aria-hidden="true" />
        Content box: everything prints inside it
      </li>
      <li class="flex items-center gap-2">
        <span class="inline-block h-3 w-5 bg-accent-violet/30" aria-hidden="true" />
        Gutter: the inside margin, by the spine
      </li>
      <li class="flex items-center gap-2">
        <span class="inline-block h-3 w-5 bg-accent-amber/40" aria-hidden="true" />
        Page-number band
      </li>
    </ul>
  );
}

export function BookPreview() {
  const layout = state.layout.value;
  const shown = preview.shown.value;
  const count = preview.pageCount.value;
  const wide = preview.wide.value;
  const [announcement, setAnnouncement] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const announced = useRef<string | null>(null);

  useEffect(() => {
    const media = window.matchMedia(WIDE_QUERY);
    const sync = () => (preview.wide.value = media.matches);
    sync();
    media.addEventListener('change', sync);
    preview.start();
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (layout?.spec.largePrint) void loadPreviewFont();
  }, [layout?.spec.largePrint]);

  // Announce page turns (not the first render, nor a settings change on the same pages).
  const key = shown.join(',');
  useEffect(() => {
    if (!layout) return;
    if (announced.current === null) {
      announced.current = key;
      return;
    }
    if (announced.current === key) return;
    announced.current = key;
    setAnnouncement(shown.map((n) => pageAnnouncement(layout, layout.pages[n - 1]!)).join('. '));
  }, [key, layout]);

  if (!layout || count === 0) return null;
  const pages = shown.map((n) => layout.pages[n - 1]!).filter(Boolean);
  const atStart = shown[0] === 1;
  const atEnd = shown.at(-1) === count;
  const targets = jumpTargets(layout);

  // At either end the pressed button is disabled: keep focus on the other one.
  const press = (action: () => void, other: string) => () => {
    action();
    queueMicrotask(() => {
      const active = document.activeElement as HTMLButtonElement | null;
      if (active?.disabled) focusById(other);
    });
  };

  const onStageKey = (event: KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowRight: preview.next,
      PageDown: preview.next,
      ArrowLeft: preview.previous,
      PageUp: preview.previous,
      Home: preview.first,
      End: preview.last,
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const commitDraft = () => {
    if (draft === null) return;
    const n = Number(draft);
    if (Number.isFinite(n) && draft.trim() !== '') preview.goTo(n);
    setDraft(null);
  };

  return (
    <section aria-labelledby={`${ID}-title`} class="flex flex-col gap-4 border-t border-border pt-6" id={ID}>
      <PreviewHeading />

      <div class="flex flex-wrap items-center gap-x-3 gap-y-3">
        <div class="flex flex-wrap items-center gap-2" role="group" aria-label="Turn pages">
          <Button id={`${ID}-first`} variant="secondary" size="sm" aria-label="First page" disabled={atStart} onClick={press(preview.first, `${ID}-next`)}>
            <Icon name="chevronsLeft" size={16} />
          </Button>
          <Button id={`${ID}-previous`} variant="secondary" size="sm" leadingIcon="chevronLeft" disabled={atStart} onClick={press(preview.previous, `${ID}-next`)}>
            Previous
          </Button>
          <label class="flex items-center gap-2 text-body-md text-body tabular-nums" for={`${ID}-page`}>
            Page
            <input
              id={`${ID}-page`}
              name="page"
              autocomplete="off"
              type="number"
              inputMode="numeric"
              min={1}
              max={count}
              value={draft ?? String(preview.page.value > count ? count : preview.page.value)}
              aria-describedby={`${ID}-of`}
              class="min-h-button-sm pointer-coarse:min-h-touch w-16 rounded-sm border border-input bg-surface px-2 text-body-md text-ink hover:border-input-hover focus-visible:focus-ring"
              onInput={(event) => setDraft(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitDraft();
                }
              }}
              onBlur={commitDraft}
            />
            <span id={`${ID}-of`}>of {count}</span>
          </label>
          <Button id={`${ID}-next`} variant="secondary" size="sm" trailingIcon="chevronRight" disabled={atEnd} onClick={press(preview.next, `${ID}-previous`)}>
            Next
          </Button>
          <Button id={`${ID}-last`} variant="secondary" size="sm" aria-label="Last page" disabled={atEnd} onClick={press(preview.last, `${ID}-previous`)}>
            <Icon name="chevronsRight" size={16} />
          </Button>
        </div>
        <Switch id={`${ID}-margins`} label="Show margins" checked={preview.margins.value} onChange={(event) => (preview.margins.value = event.currentTarget.checked)} class="sm:ml-auto" />
      </div>

      <div class="flex flex-wrap gap-2" role="group" aria-label="Go to">
        {targets.map((t) => (
          <Button key={t.id} variant="secondary" size="sm" onClick={() => preview.goTo(t.page)} aria-current={shown.includes(t.page) ? 'page' : undefined}>
            {t.label}
          </Button>
        ))}
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="Book pages. Left and right arrow keys turn pages."
        aria-describedby={`${ID}-status`}
        class="rounded-md bg-border-soft p-3 focus-visible:focus-ring sm:p-6"
        onKeyDown={onStageKey}
        data-preview-stage
      >
        <div class={cx('mx-auto flex items-start', wide ? 'max-w-4xl' : 'max-w-sm')}>
          {wide && pages.length === 1 && pages[0]!.side === 'right' && <div class="flex-1" aria-hidden="true" />}
          {pages.map((p) => (
            <PageView key={p.number} layout={layout} page={p} />
          ))}
          {wide && pages.length === 1 && pages[0]!.side === 'left' && <div class="flex-1" aria-hidden="true" />}
        </div>
      </div>
      <p id={`${ID}-status`} role="status" class="sr-only">
        {announcement}
      </p>

      <ReplacePanel preview={preview} pages={pages} />

      {preview.margins.value && <MarginsLegend bleed={layout.spec.bleed} />}
      <PageMap layout={layout} />
    </section>
  );
}
