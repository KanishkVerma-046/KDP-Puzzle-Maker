import { useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { nothingToPrint } from '@components/generator/output';
import PrintPages from '@components/generator/PrintPages';
import { BookPageSvg } from '@components/tools/builder/BookPageSvg';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Switch } from '@components/ui/Switch';
import type { SvgPage } from '@lib/pdf/fit';
import type { NonogramResult } from '@lib/puzzles';
import { clueLines, nonogramSummary, shadedLines } from '@lib/tools/nonogram';
import { nonogramPages } from '@lib/tools/nonogram-page';
import { announcement, fitError, generationError, init, moved, output, ready, runner, settings, start } from './state';

export interface NonogramPreviewProps {
  /** The page's build-time puzzle for the default settings: rendered before (and without) JS. */
  sample: NonogramResult[];
}

const nothingMissing = () => false;

const svg = (page: SvgPage, label: string, number: number) => (
  <BookPageSvg page={page} label={label} missing={[]} isFailed={nothingMissing} guides={null} number={number} side={number % 2 ? 'right' : 'left'} />
);

/**
 * Nonogram preview (island, preview slot): one page at a time as SVG, the PDF's own
 * drawing, with a Show answers switch for the answer pages, the puzzles as text for screen
 * readers, and the pages Print uses.
 */
function NonogramPreview({ sample }: NonogramPreviewProps) {
  init({ sample });
  useEffect(() => start('preview'), []);
  const showAnswers = useSignal(false);
  const at = useSignal(0);
  const results = runner.results.value ?? sample;
  const s = settings.value;
  // Drawn once per change of puzzles or settings: turning a page or showing answers redraws nothing.
  const made = useMemo(() => nonogramPages({ results, perPage: s.perPage, largePrint: s.largePrint, pageSize: s.pageSize, title: s.title, credit: s.credit }), [results, s]);
  const set = made.ok ? (showAnswers.value ? made.pages.answer : made.pages.puzzle) : [];
  const index = Math.min(at.value, Math.max(0, set.length - 1));
  const first = index * s.perPage;
  const summary = nonogramSummary(results.slice(first, first + s.perPage), { first, total: results.length, answers: showAnswers.value });
  const error = generationError.value;
  const state = output.value;
  const printPages = useMemo(
    () => (
      <PrintPages width={made.ok ? made.pages.puzzle[0]!.width : 612} height={made.ok ? made.pages.puzzle[0]!.height : 792}>
        {state.kind === 'ready' && made.ok ? (
          [...made.pages.puzzle, ...(s.answerPage ? made.pages.answer : [])].map((page, i) => <div key={i}>{svg(page, `Page ${i + 1}`, i + 1)}</div>)
        ) : (
          <p class="p-12">{nothingToPrint(state, made.ok ? undefined : made.error)}</p>
        )}
      </PrintPages>
    ),
    [made, state, s.answerPage],
  );

  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" data-early-input>
        <Switch id="nonogram-show-answers" label="Show answers" checked={showAnswers.value} onChange={(event) => (showAnswers.value = event.currentTarget.checked)} />
        <p class="text-body-sm text-mute" aria-hidden="true">
          {runner.busy.value ? 'Updating…' : showAnswers.value ? 'Answer page' : 'Puzzle page'}
        </p>
      </div>

      {error && (
        <Callout tone="error" title={error.title} live>
          {error.message}
        </Callout>
      )}
      {!error && !ready.value && <p class="text-body-sm text-mute">These are the last puzzles that could be made. Fix the settings to update them.</p>}

      {set.length > 1 && (
        <div class="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" disabled={index === 0} onClick={() => (at.value = index - 1)}>
            Previous page
          </Button>
          <p class="text-body-sm text-ink tabular-nums" role="status">
            Page {index + 1} of {set.length}
          </p>
          <Button size="sm" variant="secondary" disabled={index === set.length - 1} onClick={() => (at.value = index + 1)}>
            Next page
          </Button>
        </div>
      )}

      <div class="rounded-sm bg-canvas p-3 sm:p-6">
        {made.ok ? (
          <div class="mx-auto max-w-[34rem] border border-border">{svg(set[index]!, `${showAnswers.value ? 'Answer page. ' : ''}${summary}`, index + 1)}</div>
        ) : (
          <Callout tone="warning" title="These puzzles don’t fit the page">
            {(fitError.value ?? made.error).replace(/^These puzzles don’t fit the page\. /, '')}
          </Callout>
        )}
      </div>

      <details class="text-body-md">
        <summary class="cursor-pointer rounded-sm text-ink focus-visible:focus-ring">Puzzles as text</summary>
        <ol class="mt-3 flex flex-col gap-4 text-body">
          {results.slice(first, first + s.perPage).map((result, i) => (
            <li key={first + i}>
              {results.length > 1 && <p class="text-ink">Puzzle {first + i + 1}</p>}
              <ul>
                {[...clueLines('Row', result.rowClues), ...clueLines('Column', result.colClues)].map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              {showAnswers.value && (
                <>
                  <p class="mt-2 text-ink">{result.name ? `Answer: ${result.name}` : 'Answer'}</p>
                  <ul>
                    {shadedLines(result).map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </>
              )}
            </li>
          ))}
        </ol>
      </details>

      <p role="status" class="sr-only">
        {announcement.value}
      </p>

      {printPages}
    </div>
  );
}

export default patchIfLate(NonogramPreview, moved);
