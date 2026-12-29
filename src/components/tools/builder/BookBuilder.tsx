import ErrorAnnouncer from '@components/generator/ErrorAnnouncer';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Checkbox } from '@components/ui/Checkbox';
import { Field } from '@components/ui/Field';
import { Icon } from '@components/ui/Icon';
import { RadioGroup } from '@components/ui/RadioGroup';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { Textarea } from '@components/ui/Textarea';
import { TextInput } from '@components/ui/TextInput';
import { copyrightCreditText } from '@lib/book/front-matter';
import type { PageStyle } from '@lib/book/page-style';
import type { FrontMatter } from '@lib/book/plan';
import type { WordLists } from '@lib/book/sections';
import { BOOK_LIMITS, copyrightParagraphs, DEFAULT_COPYRIGHT_TEXT } from '@lib/book/spec';
import { formatCoverInches, formatPages, INK_PAPERS, withUnit, type InkPaperId } from '@lib/kdp';
import { LARGE_PRINT_MIN_FONT_PT } from '@lib/pdf/fit';
import { SELLER_FONT_MAX_BYTES } from '@lib/pdf/seller-font';
import { builderId, PART_IDS, trimOptions } from '@lib/tools/builder';
import type { WordListInfo } from '@lib/wordlists';
import type { PuzzleKind } from '@lib/workers/protocol';
import { focusById } from './fields';
import { ImportWords } from './ImportPanel';
import { SectionCard } from './SectionCard';
import { ReviewPart } from './ReviewPart';
import { state, UNDO_MS } from './state';

export interface BookBuilderProps {
  themes: WordListInfo[];
  /** The sample book's word lists, so the first render (server and client) lays it out in full. */
  initialLists: WordLists;
  /** The year the page was built: the copyright preview's first {year}, the same on server and client. */
  buildYear: number;
}

const paperOptions = INK_PAPERS.types.map((type) => ({ value: type.id, label: type.label }));
const ADD_TYPES: { type: PuzzleKind; label: string }[] = [
  { type: 'wordsearch', label: 'Word search' },
  { type: 'sudoku', label: 'Sudoku' },
  { type: 'maze', label: 'Maze' },
  { type: 'scramble', label: 'Word scramble' },
  { type: 'fillin', label: 'Number fill-in' },
  { type: 'crossword', label: 'Crossword' },
];
const FRONT_PAGES: { key: keyof FrontMatter; label: string; hint?: string }[] = [
  { key: 'title', label: 'Title page' },
  { key: 'copyright', label: 'Copyright page' },
  { key: 'belongsTo', label: '“This book belongs to” page' },
  { key: 'howToPlay', label: 'How-to-play pages', hint: 'One for each puzzle type, with a worked example.' },
];

/**
 * The book builder (one island): four parts on one page (the book, its sections, front
 * matter and solutions, review and export) and a summary bar with the page count, spine,
 * issues and Export. The bar is first in the DOM and sticky: shown at the top of the editor
 * on wide screens, and at the foot of the screen on phones (last in the flex order), so it
 * stays inside the builder and never sits over the ad below it. Focused fields scroll clear
 * of it (scroll padding in global.css). State and timing: ./state.ts; logic:
 * @lib/tools/builder and @lib/book.
 */
/** A preset link over a draft of the visitor's own: open the preset, or keep the draft (no browser dialog). */
/** The page styles, as the visitor chooses them. */
const PAGE_STYLE_OPTIONS: { value: PageStyle | 'none'; label: string; hint: string }[] = [
  { value: 'none', label: 'None', hint: 'Plain pages.' },
  { value: 'line', label: 'Single line', hint: 'A thin frame, with a short rule under headings.' },
  { value: 'double', label: 'Double line', hint: 'A heavy and a thin frame, with a double rule under headings.' },
  { value: 'corners', label: 'Bold corners', hint: 'A fine frame with heavy corners, with a diamond under headings.' },
  { value: 'rounded', label: 'Rounded grey', hint: 'A rounded dark grey frame, with a dot under headings.' },
];

function PresetNotice() {
  const preset = state.pendingPreset.value;
  if (!preset) return null;
  const name = preset.name.replace(/^the /, '');
  return (
    <Callout tone="info" title={`Replace your book with the ${name}?`} live>
      <p>You followed a link to the {name}. Opening it replaces the book you were working on; download your settings first if you want to keep them.</p>
      <div class="mt-3 flex flex-wrap gap-3">
        <Button id="builder-use-preset" size="sm" onClick={state.acceptPreset}>
          Open the {name}
        </Button>
        <Button size="sm" variant="secondary" onClick={state.declinePreset}>
          Keep my book
        </Button>
      </div>
    </Callout>
  );
}

export default function BookBuilder({ themes, initialLists, buildYear }: BookBuilderProps) {
  state.init({ themes, initialLists, buildYear });
  // The page holds the builder inert until it has started (see inert-until-started.js):
  // a control changed earlier could not be applied over a saved book safely.
  const root = useRef<HTMLDivElement>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    state.start();
    setStarted(true);
  }, []);
  // After the render that shows the saved book.
  useLayoutEffect(() => {
    if (started) root.current!.inert = false;
  }, [started]);

  // Focus what the last change asked for, once its render is in the DOM (see the planner's note).
  const focusTarget = state.pendingFocus.value;
  useEffect(() => {
    if (!focusTarget) return;
    state.pendingFocus.value = null;
    focusById(focusTarget);
  }, [focusTarget]);

  return (
    <div class="builder flex flex-col gap-6" onFocusIn={state.warm} onPointerDown={state.warm} ref={root} data-builder>
      <ErrorAnnouncer />
      <SummaryBar />
      <PresetNotice />
      <BookPart />
      <SectionsPart />
      <FrontPart />
      <ReviewPart />
      <p role="status" class="sr-only">
        {state.status.value}
      </p>
      <p role="status" class="sr-only">
        {state.pageStatus.value}
      </p>
    </div>
  );
}

function SummaryBar() {
  const report = state.report.value;
  const blocking = state.blocking.value;
  const exporting = state.exporting.value;
  const progress = state.progress.value;
  const unfinished = [...state.invalid.value.keys()];
  const count = unfinished.length + blocking.length;
  const goToFirst = () => (unfinished.length > 0 ? (state.pendingFocus.value = unfinished[0]!) : state.goToIssue(blocking[0]!));
  const spine = report?.spine ? formatCoverInches(report.spine.width) : null;
  return (
    <div
      role="region"
      aria-label="Book summary"
      class="builder-summary no-print sticky bottom-3 z-30 order-last rounded-lg border border-border bg-surface shadow-float lg:top-3 lg:bottom-auto lg:order-first"
    >
      {exporting && (
        <div class="h-0.5 overflow-hidden rounded-t-lg bg-border" aria-hidden="true">
          <div class="h-full origin-left bg-primary transition-transform duration-(--duration-base) ease-out" style={{ transform: `scaleX(${progress?.fraction ?? 0})` }} />
        </div>
      )}
      <div class="flex items-center justify-between gap-3 px-4 py-2.5 lg:px-5 lg:py-3">
        <div class="flex min-w-0 flex-col gap-0.5 lg:flex-row lg:items-baseline lg:gap-6">
          {exporting ? (
            <p class="truncate text-label-sm text-ink tabular-nums">{progress?.message ?? 'Starting…'}</p>
          ) : (
            <>
              <p class="text-label-sm text-ink tabular-nums">
                {report ? formatPages(report.pages.total) : ''}
                {spine && <span class="hidden font-normal text-body sm:inline"> with a {spine} spine</span>}
              </p>
              {count === 0 && state.checking.value ? (
                <p class="text-body-sm text-body lg:text-body-md">Checking the shapes…</p>
              ) : count === 0 ? (
                <p class="flex items-center gap-1.5 text-body-sm text-success lg:text-body-md">
                  <Icon name="success" size={16} />
                  Ready to export
                </p>
              ) : (
                <button type="button" class="flex items-center gap-1.5 rounded-sm text-left text-body-sm text-error underline underline-offset-2 focus-visible:focus-ring lg:text-body-md" onClick={goToFirst}>
                  <Icon name="error" size={16} />
                  {count === 1 ? '1 issue to fix' : `${count} issues to fix`}
                </button>
              )}
            </>
          )}
        </div>
        {exporting ? (
          <Button variant="secondary" onClick={state.cancelExport}>
            Cancel
          </Button>
        ) : (
          <Button leadingIcon="download" onClick={() => void state.exportPdf()} disabled={count > 0 || state.fontBusy.value} class="shrink-0">
            Export PDF
          </Button>
        )}
      </div>
    </div>
  );
}

/** A part of the builder: a panel with its heading (focusable, so "go to" can land on it). */
function Part({ id, title, intro, children }: { id: string; title: string; intro?: string; children: preact.ComponentChildren }) {
  return (
    <section aria-labelledby={id} class="builder-part rounded-lg border border-border bg-surface p-5 sm:p-8">
      <h2 id={id} tabIndex={-1} class="rounded-sm text-heading-md text-ink focus-visible:focus-ring">
        {title}
      </h2>
      {intro && <p class="mt-2 max-w-reading text-body-md text-body">{intro}</p>}
      <div class="mt-6">{children}</div>
    </section>
  );
}

function BookPart() {
  const spec = state.spec.value;
  const err = state.fieldError;
  return (
    <Part id={PART_IDS.book} title="Book" intro="What goes on the title page, and the page size KDP prints.">
      <div class="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <Field id={builderId('title')} label="Title" error={err(builderId('title'))}>
          <TextInput name="title" autoComplete="off" value={spec.title} maxLength={BOOK_LIMITS.title} onInput={(e) => state.update({ title: e.currentTarget.value })} />
        </Field>
        <Field id={builderId('subtitle')} label="Subtitle" error={err(builderId('subtitle'))}>
          <TextInput name="subtitle" autoComplete="off" value={spec.subtitle} maxLength={BOOK_LIMITS.subtitle} onInput={(e) => state.update({ subtitle: e.currentTarget.value })} />
        </Field>
        <Field id={builderId('author')} label="Author" hint="Your name or imprint, on the title and copyright pages." error={err(builderId('author'))}>
          <TextInput name="author" autoComplete="off" value={spec.author} maxLength={BOOK_LIMITS.author} onInput={(e) => state.update({ author: e.currentTarget.value })} />
        </Field>
        <Field id={builderId('trim')} label="Trim size" hint="The size of the printed page." error={err(builderId('trim'))}>
          <Select name="trim" options={trimOptions()} value={spec.trim} onChange={(e) => state.update({ trim: e.currentTarget.value })} />
        </Field>
        <Field id={builderId('paper')} label="Ink and paper" hint="Sets KDP’s page limits and the spine width." error={err(builderId('paper'))}>
          <Select name="paper" options={paperOptions} value={spec.paper} onChange={(e) => state.update({ paper: e.currentTarget.value as InkPaperId })} />
        </Field>
        <div class="flex flex-col gap-4">
          <Switch
            id={builderId('largePrint')}
            label="Large print"
            hint={`Our large-print standard: letters and words at ${withUnit(LARGE_PRINT_MIN_FONT_PT, 'pt')} or larger, in Atkinson Hyperlegible${spec.titleFont ? ' (titles and headings in your own font)' : ''}. Compact answer grids and the credit line can be smaller.`}
            checked={spec.largePrint}
            onChange={(e) => state.update({ largePrint: e.currentTarget.checked })}
          />
          {spec.largePrint && (
            <SegmentedControl<'compact' | 'full'>
              name={builderId('largePrintAnswers')}
              legend="Solutions in large print"
              options={[
                { value: 'compact', label: 'Compact' },
                { value: 'full', label: 'Full size' },
              ]}
              value={spec.largePrintAnswers}
              onChange={(largePrintAnswers) => state.update({ largePrintAnswers })}
              hint={`Compact answer grids may go down to 12 pt so more fit a page; full size keeps ${withUnit(LARGE_PRINT_MIN_FONT_PT, 'pt')}.`}
              fullWidth
            />
          )}
        </div>
      </div>
      <TitleFont />
    </Part>
  );
}

/** The seller's own font for titles and headings (R14). The file stays in this browser's memory. */
function TitleFont() {
  const spec = state.spec.value;
  const id = builderId('titleFont');
  const busy = state.fontBusy.value;
  const font = state.bookFont();
  const missing = spec.titleFont && !font ? spec.titleFont : null;
  const error = state.fontError.value;
  const off = busy || state.exporting.value;
  const input = useRef<HTMLInputElement>(null);
  const notes = state.issues.value.filter((i) => i.code === 'font-not-used');
  return (
    <div class="mt-6 flex max-w-reading flex-col gap-3 border-t border-border pt-5">
      <div class="flex flex-col gap-1.5">
        <p id={`${id}-label`} class="text-label-sm text-ink">
          Your own font for titles and headings
        </p>
        <p id={`${id}-hint`} class="text-body-sm text-mute">
          Optional: one TTF or OTF file, up to {withUnit(SELLER_FONT_MAX_BYTES / 1024 / 1024, 'MB')}. It sets{' '}
          {spec.largePrint ? 'titles and headings (in large print the other text stays in Atkinson Hyperlegible)' : 'titles, headings and front matter text'}; puzzles, word lists, answers and page numbers keep the book’s own fonts. The file stays on your device and nothing is uploaded. Use only a font whose licence lets you embed it in a printed book you sell. Some fonts look much smaller than others at the same size, so check the preview. It isn’t saved with your book or settings file: after a reload, or on another computer, choose it again.
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-3">
        <Button id={id} variant="secondary" size="sm" leadingIcon="upload" disabled={off} aria-describedby={`${id}-hint`} onClick={() => input.current?.click()}>
          Choose a font file (.ttf or .otf)
        </Button>
        <input
          ref={input}
          type="file"
          accept=".ttf,.otf,.ttc,.woff,.woff2"
          class="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          data-font-file
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            // Cleared, so choosing the same file again is a change too.
            event.currentTarget.value = '';
            if (file) void state.chooseFont(file);
          }}
        />
        {spec.titleFont && (
          <Button variant="tertiary" size="sm" disabled={off} onClick={state.removeFont}>
            Remove font
          </Button>
        )}
      </div>
      {error && (
        <div class="wrap-anywhere">
          <Callout tone="error" title={error} live />
        </div>
      )}
      {busy && <p class="text-body-sm text-body">Reading the font…</p>}
      {missing && (
        <Callout tone="warning" title="Choose your font again">
          <p class="wrap-anywhere">
            This book uses “{missing}” for titles and headings. The font file isn’t saved with the book, so choose it again above, or remove it to use the book’s own font. Export waits until you do.
          </p>
        </Callout>
      )}
      {notes.map((note) => (
        <p key={note.message} class="text-body-sm text-body wrap-anywhere">
          {note.message}
        </p>
      ))}
      {font && (
        <p class="text-body-md text-ink wrap-anywhere">
          Using {font.name} ({font.fileName}).
        </p>
      )}
    </div>
  );
}

function SectionsPart() {
  const spec = state.spec.value;
  const sections = spec.sections;
  const limits = state.limits.value;
  const removed = state.removed.value;
  const full = sections.length >= BOOK_LIMITS.sections;
  const cards = sections.map((section, index) => (
    <SectionCard key={section.id} section={section} index={index} count={sections.length} limits={limits?.sections[index]} />
  ));
  if (removed) cards.splice(Math.min(removed.index, cards.length), 0, <UndoNotice key="undo" />);

  return (
    <Part id={PART_IDS.sections} title="Sections" intro="Puzzles in book order. The solutions follow in the same order.">
      <ol key={state.version.value} class="flex flex-col gap-4">
        {cards}
      </ol>
      <div class="mt-5 flex flex-col gap-2">
        <p id="builder-add-label" class="text-label-sm text-ink">
          Add a section
        </p>
        <div class="flex flex-wrap items-center gap-3" role="group" aria-labelledby="builder-add-label">
          {ADD_TYPES.map(({ type, label }) => (
            <Button key={type} id={`builder-add-${type}`} variant="secondary" size="sm" leadingIcon="plus" disabled={full} onClick={() => state.addSection(type)}>
              {label}
            </Button>
          ))}
        </div>
        <p class="text-body-sm text-mute">
          Up to {BOOK_LIMITS.sections} sections of up to {BOOK_LIMITS.puzzlesPerSection} puzzles each.{full ? ' This book has the most sections it can.' : ''}
        </p>
      </div>
      <ImportWords />
    </Part>
  );
}

/** "Section removed. Undo", in the removed section's place, for UNDO_MS; it waits while it has focus or the pointer. */
function UndoNotice() {
  const removed = state.removed.value!;
  return (
    <li
      data-undo
      class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-border-soft px-4 py-3"
      onFocusIn={() => state.holdUndo(true)}
      onFocusOut={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) state.holdUndo(false);
      }}
      onPointerEnter={() => state.holdUndo(true)}
      onPointerLeave={() => state.holdUndo(false)}
    >
      <p class="text-body-md text-ink">
        {removed.section.title} section removed, {removed.section.count} puzzles.
      </p>
      <div class="flex gap-2">
        <Button id="builder-undo" variant="secondary" size="sm" onClick={state.undoRemove}>
          Undo
        </Button>
        <Button variant="tertiary" size="sm" onClick={state.dismissUndo} aria-label={`Dismiss, the undo closes by itself after ${UNDO_MS / 1000} seconds`}>
          Dismiss
        </Button>
      </div>
    </li>
  );
}

function FrontPart() {
  const spec = state.spec.value;
  const err = state.fieldError;
  const limits = state.limits.value;
  const year = state.year.value;
  const allowed = limits?.solutionsPerPage ?? [];
  const solutionOptions = Array.from({ length: 9 }, (_, i) => i + 1)
    .filter((n) => allowed.includes(n) || n === spec.solutions.perPage)
    .map((n) => ({ value: String(n), label: String(n) }));
  const setFront = (key: keyof FrontMatter, on: boolean) => state.update({ frontMatter: { ...spec.frontMatter, [key]: on } });
  const preview = copyrightParagraphs(spec, year);

  return (
    <Part id={PART_IDS.front} title="Front matter and solutions" intro="The pages before the puzzles, the solutions after them, and how pages are numbered.">
      <div class="grid items-start gap-8 lg:grid-cols-2">
        <fieldset class="flex min-w-0 flex-col gap-4">
          <legend class="mb-3 text-body-lg font-semibold text-ink">Pages before the puzzles</legend>
          {FRONT_PAGES.map(({ key, label, hint }) => (
            <Checkbox
              key={key}
              id={builderId(`frontMatter.${key}`)}
              label={label}
              hint={hint}
              error={err(builderId(`frontMatter.${key}`))}
              checked={spec.frontMatter[key]}
              onChange={(e) => setFront(key, e.currentTarget.checked)}
            />
          ))}
        </fieldset>

        <div class="flex min-w-0 flex-col gap-4">
          <h3 class="text-body-lg font-semibold text-ink">Copyright page</h3>
          {spec.frontMatter.copyright ? (
            <>
              <Field
                id={builderId('copyrightText')}
                label="Copyright text"
                hint="{year}, {title} and {author} are filled in for you. A line break starts a new paragraph. A starting point, not legal advice."
                error={err(builderId('copyrightText'))}
              >
                <Textarea name="copyrightText" rows={4} value={spec.copyrightText} maxLength={BOOK_LIMITS.copyrightText} onInput={(e) => state.update({ copyrightText: (e.currentTarget as HTMLTextAreaElement).value })} />
              </Field>
              <div class="rounded-sm bg-border-soft px-3 py-2">
                <p class="text-body-sm text-mute">Prints as</p>
                {preview.length > 0 ? (
                  preview.map((p) => (
                    <p key={p} class="text-body-md text-ink">
                      {p}
                    </p>
                  ))
                ) : (
                  <p class="text-body-md text-body">Nothing yet.</p>
                )}
                {spec.copyrightCredit && <p class="text-body-md text-ink">{copyrightCreditText()}</p>}
              </div>
              {spec.copyrightText !== DEFAULT_COPYRIGHT_TEXT && (
                <Button variant="tertiary" size="sm" class="self-start" onClick={() => state.update({ copyrightText: DEFAULT_COPYRIGHT_TEXT })}>
                  Use the default text
                </Button>
              )}
              <Switch
                id={builderId('copyrightCredit')}
                label="Credit this site"
                hint={`Adds “${copyrightCreditText()}” under your text. Never required.`}
                checked={spec.copyrightCredit}
                onChange={(e) => state.update({ copyrightCredit: e.currentTarget.checked })}
              />
            </>
          ) : (
            <p class="text-body-md text-body">The copyright page is off.</p>
          )}
        </div>

        <div class="flex min-w-0 flex-col gap-4">
          <h3 class="text-body-lg font-semibold text-ink">Solutions</h3>
          <Switch
            id={builderId('solutions.include')}
            label="Solutions at the back"
            hint="Every answer, in the same order as the puzzles."
            checked={spec.solutions.include}
            onChange={(e) => state.update({ solutions: { ...spec.solutions, include: e.currentTarget.checked } })}
          />
          {spec.solutions.include && (
            <Field
              id={builderId('solutions.perPage')}
              label="Solutions per page"
              hint={allowed.length > 0 && allowed.at(-1)! < 9 ? `Up to ${allowed.at(-1)} fit a page with these puzzles.` : undefined}
              error={err(builderId('solutions.perPage'))}
            >
              <Select
                name="solutionsPerPage"
                options={solutionOptions}
                value={String(spec.solutions.perPage)}
                onChange={(e) => state.update({ solutions: { ...spec.solutions, perPage: Number(e.currentTarget.value) } })}
              />
            </Field>
          )}
        </div>

        <div class="flex min-w-0 flex-col gap-5">
          <h3 class="text-body-lg font-semibold text-ink">Numbering and layout</h3>
          <SegmentedControl<'global' | 'per-section'>
            name={builderId('numbering')}
            legend="Puzzle numbers"
            options={[
              { value: 'global', label: 'Across the book' },
              { value: 'per-section', label: 'Per section' },
            ]}
            value={spec.numbering}
            onChange={(numbering) => state.update({ numbering })}
            hint={spec.numbering === 'global' ? '“Puzzle 37”, counting through the whole book.' : '“Sudoku 12”: each section from 1, under its name.'}
            fullWidth
          />
          <Switch
            id={builderId('startOnRight')}
            label="Start sections on a right-hand page"
            hint="Each section, and the solutions, begins on an odd page. A blank page goes before it when needed."
            checked={spec.startOnRight}
            onChange={(e) => state.update({ startOnRight: e.currentTarget.checked })}
          />
          <Switch
            id={builderId('dividerPages')}
            label="Title page before each section"
            hint="Shows the section name, and a line of your own if you add one under Sections. It has no page number, and the section’s puzzles start on the next page."
            checked={spec.dividerPages ?? false}
            onChange={(e) => state.setDividerPages(e.currentTarget.checked)}
          />
          <RadioGroup<PageStyle | 'none'>
            name={builderId('pageStyle')}
            legend="Page style"
            hint="A black and grey border in the margin of every page except blank ones, with a matching mark under page headings. Your puzzles, page count and settings stay the same."
            options={PAGE_STYLE_OPTIONS}
            value={spec.pageStyle ?? 'none'}
            onChange={(style) => state.setPageStyle(style)}
            error={err(builderId('pageStyle'))}
          />
          <Switch
            id={builderId('pageNumbers.show')}
            label="Page numbers"
            checked={spec.pageNumbers.show}
            onChange={(e) => state.update({ pageNumbers: { ...spec.pageNumbers, show: e.currentTarget.checked } })}
          />
          {spec.pageNumbers.show && (
            <>
              <SegmentedControl<'outside' | 'centre'>
                name={builderId('pageNumbers.position')}
                legend="Page number position"
                options={[
                  { value: 'outside', label: 'Outside edge' },
                  { value: 'centre', label: 'Centre' },
                ]}
                value={spec.pageNumbers.position}
                onChange={(position) => state.update({ pageNumbers: { ...spec.pageNumbers, position } })}
                fullWidth
              />
              <Switch
                id={builderId('frontMatterNumbers')}
                label="Number the front matter too"
                hint="Copyright, belongs-to and how-to-play pages show their numbers. The title page never does."
                checked={spec.frontMatterNumbers}
                onChange={(e) => state.update({ frontMatterNumbers: e.currentTarget.checked })}
              />
            </>
          )}
          <SegmentedControl<'blank' | 'notes'>
            name={builderId('blankPageStyle')}
            legend="Blank pages"
            options={[
              { value: 'blank', label: 'Leave blank' },
              { value: 'notes', label: 'Notes pages' },
            ]}
            value={spec.blankPageStyle}
            onChange={(blankPageStyle) => state.update({ blankPageStyle })}
            hint="Notes pages get a heading and writing lines. KDP may count them as blank pages."
            fullWidth
          />
        </div>
      </div>
    </Part>
  );
}
