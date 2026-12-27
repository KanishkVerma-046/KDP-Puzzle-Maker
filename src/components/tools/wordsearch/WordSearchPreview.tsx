import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { nothingToPrint } from '@components/generator/output';
import PrintPages from '@components/generator/PrintPages';
import { Callout } from '@components/ui/Callout';
import { Switch } from '@components/ui/Switch';
import { clueEntries } from '@lib/pdf/fit';
import type { WordSearchResult } from '@lib/puzzles';
import { gridAsText, MAKER_ANSWER_STYLE, wordSearchSummary } from '@lib/tools/wordsearch';
import { wordSearchPage } from '@lib/tools/wordsearch-page';
import WordSearchSvg, { NO_TRANSLATE } from './WordSearchSvg';
import { announcement, clues, cluesError, generationError, init, ready, runner, settings, start, output, moved } from './state';

export interface WordSearchPreviewProps {
  /** The page’s build-time puzzle for the default settings: rendered before (and without) JS. */
  sample: WordSearchResult;
  defaultWords: string[];
}

/**
 * Word search preview (island, preview slot): the printable page as SVG, from the same
 * layout as the PDF, with a Show answers switch for the answer page, the grid as text
 * for screen readers, and the pages Print uses.
 */
function WordSearchPreview({ sample, defaultWords }: WordSearchPreviewProps) {
  init({ sample, defaultWords });
  useEffect(() => start('preview'), []);
  const showAnswers = useSignal(false);
  const result = runner.result.value ?? sample;
  const s = settings.value;
  const map = clues.value;
  const common = { pageSize: s.pageSize, largePrint: s.largePrint, title: s.title, credit: s.credit, answerStyle: MAKER_ANSWER_STYLE, ...(map && { clues: map }) };
  const puzzle = wordSearchPage(result, { ...common, mode: 'puzzle' });
  const answer = wordSearchPage(result, { ...common, mode: 'answer' });
  const shown = showAnswers.value ? answer : puzzle;
  const error = generationError.value;
  // In clue mode the field’s message says what to change; the box repeats it, in the same words.
  const misfit = (fitError: string) => (map && cluesError.value) || fitError;
  const summary = wordSearchSummary(result, { clues: map, answers: showAnswers.value });

  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" data-early-input>
        <Switch
          id="wordsearch-show-answers"
          label="Show answers"
          checked={showAnswers.value}
          onChange={(event) => (showAnswers.value = event.currentTarget.checked)}
        />
        <p class="text-body-sm text-mute" aria-hidden="true">
          {runner.busy.value ? 'Updating…' : showAnswers.value ? 'Answer page' : 'Puzzle page'}
        </p>
      </div>

      {error && (
        <Callout tone="error" title={error.title} live>
          {error.message}
          {error.items && error.items.length > 0 && (
            <ul class="mt-1 list-disc pl-5">
              {error.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </Callout>
      )}
      {!error && !ready.value && (
        <p class="text-body-sm text-mute">This is the last puzzle that could be made. Fix the settings to update it.</p>
      )}

      <div class="rounded-sm bg-canvas p-3 sm:p-6">
        {shown.ok ? (
          <WordSearchSvg
            page={shown.page}
            label={`${showAnswers.value ? 'Answer page. ' : ''}${summary}${showAnswers.value && result.settings.message ? ` Hidden message: ${result.settings.message}` : ''}`}
            class="mx-auto max-w-[34rem] border border-border"
          />
        ) : (
          <Callout tone="warning" title="This puzzle doesn’t fit the page">
            {misfit(shown.error)}
          </Callout>
        )}
      </div>

      <details class="text-body-md">
        <summary class="cursor-pointer text-ink focus-visible:focus-ring rounded-sm">Grid as text</summary>
        <div class="mt-3 flex flex-col gap-3">
          <ol class="font-mono text-body-md tracking-wider whitespace-pre text-ink" {...NO_TRANSLATE}>
            {gridAsText(result.grid).map((row, i) => (
              <li key={i} aria-label={`Row ${i + 1}: ${row}`}>
                {row}
              </li>
            ))}
          </ol>
          {map ? (
            <ol class="list-decimal pl-6 text-body">
              {clueEntries(result.placements.map((p) => p.display), map).map(({ word, clue }) => (
                <li key={word} class="break-words">
                  {word}: {clue}
                </li>
              ))}
            </ol>
          ) : (
            <p class="text-body">Words: {result.placements.map((p) => p.display).join(', ')}.</p>
          )}
        </div>
      </details>

      <p role="status" class="sr-only">
        {announcement.value}
      </p>

      <PrintPages width={puzzle.ok ? puzzle.page.width : 612} height={puzzle.ok ? puzzle.page.height : 792}>
        {output.value.kind === 'ready' && puzzle.ok ? (
          [<WordSearchSvg key="puzzle" page={puzzle.page} />, s.answerPage && answer.ok && <WordSearchSvg key="answer" page={answer.page} />]
        ) : (
          <p class="p-12">{nothingToPrint(output.value, puzzle.ok ? undefined : misfit(puzzle.error))}</p>
        )}
      </PrintPages>
    </div>
  );
}

export default patchIfLate(WordSearchPreview, moved);
