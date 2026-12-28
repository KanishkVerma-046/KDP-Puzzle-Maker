import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { nothingToPrint } from '@components/generator/output';
import PrintPages from '@components/generator/PrintPages';
import { BookPageSvg } from '@components/tools/builder/BookPageSvg';
import { NO_TRANSLATE } from '@components/tools/wordsearch/WordSearchSvg';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Switch } from '@components/ui/Switch';
import type { SvgPage } from '@lib/pdf/fit';
import type { ScrambleResult } from '@lib/puzzles';
import { scrambleSummary } from '@lib/tools/scramble';
import { scramblePages } from '@lib/tools/scramble-page';
import { announcement, clues, cluesError, fitError, generationError, init, moved, output, ready, runner, settings, start } from './state';

export interface ScramblePreviewProps {
  /** The page's build-time puzzle for the default settings: rendered before (and without) JS. */
  sample: ScrambleResult[];
  defaultWords: string[];
}

const nothingMissing = () => false;

const svg = (page: SvgPage, label: string, number: number) => (
  <BookPageSvg page={page} label={label} missing={[]} isFailed={nothingMissing} guides={null} number={number} side={number % 2 ? 'right' : 'left'} />
);

/**
 * Word scramble preview (island, preview slot): one page at a time as SVG, the PDF's own
 * drawing, with a Show answers switch for the answer pages, the puzzles as text for screen
 * readers, and the pages Print uses.
 */
function ScramblePreview({ sample, defaultWords }: ScramblePreviewProps) {
  init({ sample, defaultWords });
  useEffect(() => start('preview'), []);
  const showAnswers = useSignal(false);
  const at = useSignal(0);
  const results = runner.results.value ?? sample;
  const s = settings.value;
  const map = clues.value;
  const made = scramblePages({
    results,
    perPage: s.perPage,
    hint: s.hint,
    clues: map,
    answerLines: s.answerLines,
    answerPage: s.answerPage,
    largePrint: s.largePrint,
    pageSize: s.pageSize,
    title: s.title,
    credit: s.credit,
  });
  const set = made.ok ? (showAnswers.value ? made.pages.answer : made.pages.puzzle) : [];
  const index = Math.min(at.value, Math.max(0, set.length - 1));
  const first = index * s.perPage;
  const summary = scrambleSummary(results.slice(first, first + s.perPage), { first, total: results.length, answers: showAnswers.value, clues: map });
  const error = generationError.value;

  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" data-early-input>
        <Switch id="scramble-show-answers" label="Show answers" checked={showAnswers.value} onChange={(event) => (showAnswers.value = event.currentTarget.checked)} />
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
        <ol class="mt-3 flex flex-col gap-3 text-body" {...NO_TRANSLATE}>
          {results.map((result, i) => (
            <li key={i}>
              {results.length > 1 && <p class="text-ink">Puzzle {i + 1}</p>}
              <ol class="list-decimal pl-6 font-mono">
                {result.entries.map((entry) => (
                  <li key={entry.word} class="break-words">
                    {[...entry.scrambled].join(' ')}
                    {s.hint === 'letter' && ` (starts with ${entry.word[0]})`}
                    {map?.[entry.word] && ` (${map[entry.word]})`}
                    {showAnswers.value && `: ${entry.display}`}
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ol>
      </details>

      <p role="status" class="sr-only">
        {announcement.value}
      </p>

      <PrintPages width={made.ok ? made.pages.puzzle[0]!.width : 612} height={made.ok ? made.pages.puzzle[0]!.height : 792}>
        {output.value.kind === 'ready' && made.ok ? (
          [...made.pages.puzzle, ...(s.answerPage ? made.pages.answer : [])].map((page, i) => <div key={i}>{svg(page, `Page ${i + 1}`, i + 1)}</div>)
        ) : (
          <p class="p-12">{nothingToPrint(output.value, made.ok ? undefined : ((s.hint === 'clue' && cluesError.value) || made.error))}</p>
        )}
      </PrintPages>
    </div>
  );
}

export default patchIfLate(ScramblePreview, moved);
