import { useComputed, useSignal } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { nothingToPrint } from '@components/generator/output';
import PrintPages from '@components/generator/PrintPages';
import { BookPageSvg } from '@components/tools/builder/BookPageSvg';
import { NO_TRANSLATE } from '@components/tools/wordsearch/WordSearchSvg';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Switch } from '@components/ui/Switch';
import type { SvgPage } from '@lib/pdf/fit';
import type { CrosswordResult } from '@lib/puzzles';
import { CROSSWORD_LIMITS, crosswordSummary, FIT_LEAD, listOf } from '@lib/tools/crossword';
import { crosswordPages } from '@lib/tools/crossword-page';
import {
  acceptUnplaced,
  announcement,
  fitError,
  generationError,
  init,
  list,
  moved,
  newPuzzles,
  output,
  results,
  runner,
  settings,
  start,
  thin,
  unplaced,
  unplacedAccepted,
} from './state';

const nothingMissing = () => false;

const svg = (page: SvgPage, label: string, number: number) => (
  <BookPageSvg page={page} label={label} missing={[]} isFailed={nothingMissing} guides={null} number={number} side={number % 2 ? 'right' : 'left'} />
);

/**
 * Crossword preview (island, preview slot): one page at a time as SVG, the PDF's own
 * drawing, with a Show answers switch, the words no grid had room for, the puzzles as text
 * for screen readers, and the pages Print uses. `sample` is the build-time puzzle.
 */
function CrosswordPreview({ sample }: { sample: CrosswordResult[] }) {
  init({ sample });
  useEffect(() => start('preview'), []);
  const showAnswers = useSignal(false);
  const at = useSignal(0);
  const made = results.value;
  const s = settings.value;
  // Typing that leaves the clues as they are draws nothing again.
  const clueKey = useComputed(() => JSON.stringify(list.value.clues)).value;
  const pages = useMemo(
    () => crosswordPages({ results: made, clues: JSON.parse(clueKey) as Record<string, string>, perPage: s.perPage, largePrint: s.largePrint, pageSize: s.pageSize, title: s.title, credit: s.credit }),
    [made, clueKey, s.perPage, s.largePrint, s.pageSize, s.title, s.credit],
  );
  const clues = JSON.parse(clueKey) as Record<string, string>;
  const set = pages.ok ? (showAnswers.value ? pages.pages.answer : pages.pages.puzzle) : [];
  const index = Math.min(at.value, Math.max(0, set.length - 1));
  const first = index * s.perPage;
  const summary = crosswordSummary(made.slice(first, first + s.perPage), clues, { first, total: made.length, answers: showAnswers.value });
  const error = generationError.value;
  const left = unplaced.value;
  const ready = output.value.kind === 'ready';

  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" data-early-input>
        <Switch id="crossword-show-answers" label="Show answers" checked={showAnswers.value} onChange={(event) => (showAnswers.value = event.currentTarget.checked)} />
        <p class="text-body-sm text-mute" aria-hidden="true">
          {runner.busy.value ? 'Updating…' : showAnswers.value ? 'Answer page' : 'Puzzle page'}
        </p>
      </div>

      {error && (
        <Callout tone="error" title={error.title} live>
          {error.message}
        </Callout>
      )}
      {!error && (list.value.errors.length > 0 || fitError.value) && <p class="text-body-sm text-mute">Fix the settings to download or print these puzzles.</p>}

      {left.length > 0 && (
        <Callout tone="warning" title="Some words didn’t fit a grid" live>
          <ul class="break-words">
            {left.map(({ puzzle, words }) => (
              <li key={puzzle}>
                {made.length > 1 ? `Puzzle ${puzzle}: ` : ''}
                {listOf(words.map((w) => `“${w}”`), 'and')}
              </li>
            ))}
          </ul>
          {thin.value.length > 0 ? (
            <>
              <p class="mt-2">A puzzle needs at least {CROSSWORD_LIMITS.minWords} words in its grid. Try another layout or change the words.</p>
              <Button size="sm" class="mt-3" onClick={newPuzzles}>
                Try another layout
              </Button>
            </>
          ) : unplacedAccepted.value ? (
            <p class="mt-2">These words will be left out.</p>
          ) : (
            <>
              <p class="mt-2">Try another layout, change the words, or leave these out.</p>
              <div class="mt-3 flex flex-wrap gap-3">
                <Button size="sm" onClick={newPuzzles}>
                  Try another layout
                </Button>
                <Button size="sm" variant="secondary" onClick={acceptUnplaced}>
                  Leave them out
                </Button>
              </div>
            </>
          )}
        </Callout>
      )}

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
        {pages.ok ? (
          <div class="mx-auto max-w-[34rem] border border-border">{svg(set[index]!, `${showAnswers.value ? 'Answer page. ' : ''}${summary}`, index + 1)}</div>
        ) : (
          <Callout tone="warning" title="These puzzles don’t fit the page">
            {(fitError.value ?? pages.error).replace(`${FIT_LEAD} `, '')}
          </Callout>
        )}
      </div>

      <details class="text-body-md">
        <summary class="cursor-pointer rounded-sm text-ink focus-visible:focus-ring">Puzzles as text</summary>
        <ol class="mt-3 flex flex-col gap-4 text-body" {...NO_TRANSLATE}>
          {made.map((result, i) => (
            <li key={i}>
              {made.length > 1 && <p class="text-ink">Puzzle {i + 1}</p>}
              {(['across', 'down'] as const).map((direction) => (
                <div key={direction}>
                  <p class="text-ink">{direction === 'across' ? 'Across' : 'Down'}</p>
                  <ul>
                    {result.entries
                      .filter((e) => e.direction === direction)
                      .map((e) => (
                        <li key={e.word} class="break-words">
                          {e.number}. {clues[e.word]} ({e.word.length}){showAnswers.value && `: ${e.display}`}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </li>
          ))}
        </ol>
      </details>

      <p role="status" class="sr-only">
        {announcement.value}
      </p>

      <PrintPages width={pages.ok ? pages.pages.puzzle[0]!.width : 612} height={pages.ok ? pages.pages.puzzle[0]!.height : 792}>
        {ready && pages.ok ? (
          [...pages.pages.puzzle, ...(s.answerPage ? pages.pages.answer : [])].map((page, i) => <div key={i}>{svg(page, `Page ${i + 1}`, i + 1)}</div>)
        ) : (
          <p class="p-12">{nothingToPrint(output.value, pages.ok ? undefined : pages.error)}</p>
        )}
      </PrintPages>
    </div>
  );
}

export default patchIfLate(CrosswordPreview, moved);
