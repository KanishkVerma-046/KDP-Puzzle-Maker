import { useEffect } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Checkbox } from '@components/ui/Checkbox';
import { CopyButton } from '@components/ui/CopyButton';
import { Field } from '@components/ui/Field';
import { IconButton } from '@components/ui/IconButton';
import { NumberInput } from '@components/ui/NumberInput';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { PUZZLES_PER_PAGE, SOLUTIONS_PER_PAGE, type BookPlan, type FrontMatter, type PuzzlesPerPage } from '@lib/book/plan';
import { formatPages, getTrim, INK_PAPERS, inkPaperPhrase, type InkPaperId } from '@lib/kdp';
import { formatWidth, otherUnit, type Units } from '@lib/tools/book';
import {
  BLANK_PAGES_NOTE,
  blockText,
  calculatorLinks,
  countField,
  PLANNER_LIMITS,
  plannerSummary,
  PUZZLE_TYPES,
  type PlannerSection,
} from '@lib/tools/planner';
import type { PuzzleKind } from '@lib/workers/protocol';
import { TrimField, UnitsField } from '../shared/BookFields';
import { CoverTemplateDownloads } from '../shared/CoverTemplateDownloads';
import { sectionIds, state } from './state';

const PREFIX = 'plan';

const typeOptions = (Object.keys(PUZZLE_TYPES) as PuzzleKind[]).map((type) => ({ value: type, label: PUZZLE_TYPES[type].label }));
const perPageOptions = PUZZLES_PER_PAGE.map((n) => ({ value: String(n), label: String(n) }));
const solutionOptions = Array.from({ length: SOLUTIONS_PER_PAGE.max - SOLUTIONS_PER_PAGE.min + 1 }, (_, i) => {
  const n = SOLUTIONS_PER_PAGE.min + i;
  return { value: String(n), label: String(n) };
});
const paperOptions = INK_PAPERS.types.map((type) => ({ value: type.id, label: type.label }));

const FRONT_MATTER: { key: keyof FrontMatter; label: string; hint?: string }[] = [
  { key: 'title', label: 'Title page' },
  { key: 'copyright', label: 'Copyright page' },
  { key: 'belongsTo', label: '“This book belongs to” page' },
  { key: 'howToPlay', label: 'How-to-play pages', hint: 'One for each puzzle type in the book.' },
];

/**
 * Page count planner (one island, embedded in the /kdp-calculators hub): the puzzle
 * sections as an ordered list (add, remove, move up and down, all buttons, so it works by
 * keyboard), the book settings and front matter, then the plan directly below them, inside
 * the hub's EmbeddedTool card. Two polite live regions: one for changes to the list, one
 * for a short summary of the plan once the input settles.
 */
export default function PagePlanner() {
  useEffect(state.startUrlSync, []);
  // After the list changes, focus the control the change asked for (see state.ts). The
  // target is read during render, so only the effect of the render that drew the change
  // acts on it: an earlier render's effect running late would find the old DOM, where
  // the button may still be disabled, and drop the focus.
  const focusTarget = state.pendingFocus.value;
  useEffect(() => {
    if (!focusTarget) return;
    state.pendingFocus.value = null;
    document.getElementById(focusTarget)?.focus();
  }, [focusTarget]);

  const sections = state.sections.value;
  const current = state.shown.value;

  return (
    <div class="flex flex-col gap-8">
      <section aria-labelledby="plan-sections-title" class="flex flex-col gap-3">
        <div>
          <h4 id="plan-sections-title" class="text-label-sm text-ink">
            Puzzle sections
          </h4>
          <p class="mt-1 text-body-md text-body">In book order. The solutions follow in the same order.</p>
        </div>
        <ol class="flex flex-col border-y border-border">
          {sections.map((section, index) => (
            <SectionRow key={section.id} section={section} index={index} count={sections.length} />
          ))}
        </ol>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon="plus"
            onClick={state.add}
            disabled={sections.length >= PLANNER_LIMITS.sections}
          >
            Add section
          </Button>
          <p class="text-body-sm text-mute">Up to {PLANNER_LIMITS.sections} sections.</p>
        </div>
        <p role="status" class="sr-only">
          {state.listMessage.value}
        </p>
      </section>

      <div class="grid items-start gap-5 sm:grid-cols-2">
        <TrimField state={state} prefix={PREFIX} hint="Sets KDP’s page limits." />
        <Field id={`${PREFIX}-paper`} label="Ink and paper" hint="Sets the page limits and the spine width.">
          <Select
            name="paper"
            options={paperOptions}
            value={state.paper.value}
            onChange={(event) => state.setPaper(event.currentTarget.value as InkPaperId)}
          />
        </Field>
        <UnitsField state={state} prefix={PREFIX} />
      </div>

      <fieldset class="flex flex-col gap-4">
        <legend class="text-label-sm text-ink">Front matter and layout</legend>
        <div class="mt-3 grid gap-4 sm:grid-cols-2">
          {FRONT_MATTER.map(({ key, label, hint }) => (
            <Checkbox
              id={`${PREFIX}-front-${key}`}
              label={label}
              hint={hint}
              checked={state.frontMatter.value[key]}
              onChange={(event) => state.setFront(key, event.currentTarget.checked)}
            />
          ))}
        </div>
        <Switch
          id={`${PREFIX}-right`}
          label="Start sections on a right-hand page"
          hint="Each puzzle section, and the solutions, begins on an odd page. A blank page is added before it when needed."
          checked={state.startOnRight.value}
          onChange={(event) => state.setStartOnRight(event.currentTarget.checked)}
        />
      </fieldset>

      <div class="flex flex-col gap-6 border-t border-border pt-6">
        {current.ok ? (
          <ResultView plan={current.plan} units={state.units.value} />
        ) : (
          <Callout tone="warning" title="No page count yet">
            {current.message}
          </Callout>
        )}
        <p role="status" class="sr-only">
          {state.announcement.value}
        </p>
      </div>
    </div>
  );
}

/** The current error for a section's count, once input has settled. */
function countError(section: PlannerSection): string | undefined {
  const outcome = state.outcome.value;
  return state.settled.value && !outcome.ok && outcome.field === countField(section) ? outcome.message : undefined;
}

function SectionRow({ section, index, count }: { section: PlannerSection; index: number; count: number }) {
  const ids = sectionIds(section.id);
  const n = index + 1;
  const set = (patch: Partial<Omit<PlannerSection, 'id'>>, typing = false) =>
    state.setSection(section.id, patch, { typing });

  return (
    <li id={ids.row} class="flex flex-col gap-4 border-border py-4 not-first:border-t">
      <div class="flex items-center justify-between gap-3">
        <h5 id={`${ids.row}-title`} class="text-label-sm text-ink">
          Section {n}
        </h5>
        <div class="flex gap-2">
          <IconButton
            id={ids.up}
            icon="arrowUp"
            aria-label={`Move section ${n} up`}
            disabled={index === 0}
            onClick={() => state.move(section.id, -1)}
          />
          <IconButton
            id={ids.down}
            icon="arrowDown"
            aria-label={`Move section ${n} down`}
            disabled={index === count - 1}
            onClick={() => state.move(section.id, 1)}
          />
          <IconButton
            id={ids.remove}
            icon="trash"
            aria-label={`Remove section ${n}`}
            disabled={count === 1}
            onClick={() => state.remove(section.id)}
          />
        </div>
      </div>
      <div role="group" aria-labelledby={`${ids.row}-title`} class="grid items-start gap-4 sm:grid-cols-2">
        <Field id={ids.type} label="Puzzle type">
          <Select
            name={`${ids.row}-type`}
            options={typeOptions}
            value={section.type}
            onChange={(event) => set({ type: event.currentTarget.value as PuzzleKind })}
          />
        </Field>
        <Field id={ids.count} label="Puzzles" error={countError(section)}>
          <NumberInput
            name={`${ids.row}-count`}
            value={section.count}
            min={1}
            max={PLANNER_LIMITS.puzzlesPerSection}
            unit="puzzles"
            onInput={(event) => set({ count: event.currentTarget.value }, true)}
            onBlur={state.settle}
          />
        </Field>
        <SegmentedControl
          name={ids.perPage}
          legend="Puzzles per page"
          options={perPageOptions}
          value={String(section.perPage)}
          onChange={(value) => set({ perPage: Number(value) as PuzzlesPerPage })}
          fullWidth
        />
        <Field id={ids.solutions} label="Solutions per page">
          <Select
            name={`${ids.row}-solutions`}
            options={solutionOptions}
            value={String(section.solutionsPerPage)}
            onChange={(event) => set({ solutionsPerPage: Number(event.currentTarget.value) })}
          />
        </Field>
      </div>
    </li>
  );
}

function ResultView({ plan, units: u }: { plan: BookPlan; units: Units }) {
  const settings = state.settings.value;
  const trim = getTrim(settings.trim);
  const links = calculatorLinks(plan, settings);
  const issue = plan.issues[0];

  return (
    <>
      <div class="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div class="min-w-0">
          <p class="text-display-xl whitespace-nowrap text-ink tabular-nums">{formatPages(plan.totalPages)}</p>
          <p class="mt-2 text-body-md text-body">
            {trim.label}, {inkPaperPhrase(settings.paper)}.{' '}
            {plan.spineWidth !== null && (
              <span class="tabular-nums">
                Spine width <span class="whitespace-nowrap">{formatWidth(plan.spineWidth, u)}</span>, also{' '}
                <span class="whitespace-nowrap">{formatWidth(plan.spineWidth, otherUnit(u))}</span>.
              </span>
            )}
          </p>
        </div>
        <CopyButton
          text={() =>
            plannerSummary(plan, settings, `${window.location.origin}${window.location.pathname}`, window.location.search)
          }
        />
      </div>

      {issue && (
        <Callout tone="warning" title="KDP can’t print this page count">
          {issue.message}
        </Callout>
      )}

      <div class="flex flex-col gap-1">
        <p class="text-body-md text-ink">
          {plan.blankPages === 0 ? 'No blank pages.' : `${plan.blankPages} blank ${plan.blankPages === 1 ? 'page' : 'pages'}.`}
          {plan.pagesBeforeRounding !== plan.totalPages &&
            ` The content fills ${formatPages(plan.pagesBeforeRounding)}; KDP prints an even number, so one blank page ends the book.`}
        </p>
        {plan.blankPages > 0 && <p class="text-body-md text-body">{BLANK_PAGES_NOTE}</p>}
      </div>

      <section aria-labelledby="plan-breakdown-title">
        <h4 id="plan-breakdown-title" class="text-heading-md text-ink">
          Page by page
        </h4>
        <ol class="mt-3 flex flex-col border-y border-border">
          {plan.blocks.map((block) => {
            const { pages, label } = blockText(block, settings.sections);
            return (
              <li class="grid gap-0.5 border-border py-2.5 not-first:border-t sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-6">
                <span class="text-body-md text-mute tabular-nums">{pages}</span>
                <span class={block.kind === 'blank' ? 'text-body-md text-body' : 'text-body-md text-ink'}>{label}</span>
              </li>
            );
          })}
        </ol>
      </section>

      {!issue && (
        <div class="flex flex-col gap-4">
          <div class="flex flex-wrap gap-3">
            <Button href={links.spine} variant="secondary">
              Open in the spine calculator
            </Button>
            <Button href={links.cover} variant="secondary">
              Open in the cover calculator
            </Button>
          </div>
          <CoverTemplateDownloads id="planner-cover-template" variant="disclosure" book={{ trim: settings.trim, pageCount: plan.totalPages, paper: settings.paper }} />
        </div>
      )}
    </>
  );
}
