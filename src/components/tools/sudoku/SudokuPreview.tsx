import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { nothingToPrint } from '@components/generator/output';
import PrintPages from '@components/generator/PrintPages';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { ProgressBar } from '@components/ui/ProgressBar';
import { Switch } from '@components/ui/Switch';
import type { SudokuResult } from '@lib/puzzles';
import { gridSizeLabel, hardestTechnique, levelLabel, sheetSummary, sudokuAsText, techniquesUsed } from '@lib/tools/sudoku';
import { sudokuPage } from '@lib/tools/sudoku-page';
import SudokuSvg, { NO_TRANSLATE } from './SudokuSvg';
import { announcement, cancel, generationError, init, ready, retry, runner, settings, start, output, moved } from './state';

export interface SudokuPreviewProps {
  /** The page's build-time puzzles for the default settings: rendered before (and without) JS. */
  sample: SudokuResult[];
}

/** Difficulty, clues and techniques of one puzzle, in a sentence. */
function PuzzleFacts({ result }: { result: SudokuResult }) {
  const { rating } = result;
  const used = techniquesUsed(rating);
  const size = result.settings.size;
  return (
    <>
      <span class="text-ink">
        {levelLabel(rating.difficulty)}
        {size ? ` ${gridSizeLabel(size)}` : ''}, {rating.clueCount} clues.
      </span>{' '}
      Hardest step: {hardestTechnique(rating)?.name ?? 'none'}. Techniques used, easiest first: {used.map((t) => t.name).join(', ')}.
    </>
  );
}

/**
 * Sudoku preview (island, preview slot): the printable page as SVG, from the same layout
 * as the PDF, with a Show solution switch for the answer page; progress for slow runs (with
 * Stop); each puzzle's difficulty and techniques; the grids as text for screen readers;
 * and the pages Print uses.
 */
function SudokuPreview({ sample }: SudokuPreviewProps) {
  init({ sample });
  useEffect(() => start('preview'), []);
  const showSolution = useSignal(false);
  const results = runner.results.value ?? sample;
  const s = settings.value;
  const common = { pageSize: s.pageSize, largePrint: s.largePrint, title: s.title, credit: s.credit };
  const puzzle = sudokuPage(results, { ...common, mode: 'puzzle' });
  const answer = sudokuPage(results, { ...common, mode: 'answer' });
  const shown = showSolution.value ? answer : puzzle;
  const error = generationError.value;
  const several = results.length > 1;
  const showProgress = runner.busy.value && runner.slow.value;

  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" data-early-input>
        <Switch
          id="sudoku-show-solution"
          label="Show solution"
          checked={showSolution.value}
          onChange={(event) => (showSolution.value = event.currentTarget.checked)}
        />
        <p class="text-body-sm text-mute" aria-hidden="true">
          {runner.busy.value ? 'Updating…' : showSolution.value ? 'Answer page' : 'Puzzle page'}
        </p>
      </div>

      {showProgress && (
        <ProgressBar id="sudoku-progress" label="Making puzzles" progress={runner.progress.value} unit="puzzles" onCancel={cancel} cancelLabel="Stop" />
      )}
      {runner.stopped.value && (
        <Callout tone="info" title="Stopped" live>
          <p>The preview shows the last puzzles made.</p>
          <Button size="sm" variant="secondary" class="mt-3" onClick={retry}>
            Make the puzzles
          </Button>
        </Callout>
      )}
      {error && (
        <Callout tone="error" title={error.title} live>
          {error.message}
        </Callout>
      )}
      {!error && !ready.value && <p class="text-body-sm text-mute">These are the last puzzles that could be made. Fix the settings to update them.</p>}

      <div class="rounded-sm bg-canvas p-3 sm:p-6">
        {shown.ok ? (
          <SudokuSvg
            page={shown.page}
            label={`${showSolution.value ? 'Answer page. ' : ''}${sheetSummary(results)}`}
            class="mx-auto max-w-[34rem] border border-border"
          />
        ) : (
          <Callout tone="warning" title="These puzzles don’t fit the page">
            {shown.error}
          </Callout>
        )}
      </div>

      {several ? (
        <details class="text-body-md text-body">
          <summary class="cursor-pointer rounded-sm text-ink focus-visible:focus-ring">Difficulty and techniques, puzzle by puzzle</summary>
          <ol class="mt-3 flex flex-col gap-2">
            {results.map((r, i) => (
              <li key={i}>
                <span class="text-ink">Puzzle {i + 1}:</span> <PuzzleFacts result={r} />
              </li>
            ))}
          </ol>
        </details>
      ) : (
        <p class="text-body-md text-body">
          <PuzzleFacts result={results[0]!} />
        </p>
      )}

      <details class="text-body-md">
        <summary class="cursor-pointer rounded-sm text-ink focus-visible:focus-ring">Puzzle as text</summary>
        <div class="mt-3 flex flex-col gap-4">
          <p class="text-body">Each row left to right; a dot is a blank square.</p>
          {results.map((r, i) => (
            <div key={i} class="flex flex-col gap-1">
              {several && <p class="text-label-sm text-ink">Puzzle {i + 1}</p>}
              <ol class="font-mono text-body-md tracking-wider text-ink" {...NO_TRANSLATE}>
                {sudokuAsText(r.puzzle).map((row, k) => (
                  <li key={k} aria-label={`Row ${k + 1}: ${row.replaceAll('.', 'blank')}`}>
                    {row}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </details>

      <p role="status" class="sr-only">
        {announcement.value}
      </p>

      <PrintPages width={puzzle.ok ? puzzle.page.width : 612} height={puzzle.ok ? puzzle.page.height : 792}>
        {output.value.kind === 'ready' && puzzle.ok ? (
          [<SudokuSvg key="puzzle" page={puzzle.page} />, s.answerPage && answer.ok && <SudokuSvg key="answer" page={answer.page} />]
        ) : (
          <p class="p-12">{nothingToPrint(output.value, puzzle.ok ? undefined : puzzle.error)}</p>
        )}
      </PrintPages>
    </div>
  );
}

export default patchIfLate(SudokuPreview, moved);
