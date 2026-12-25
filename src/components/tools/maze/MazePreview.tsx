import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { patchIfLate } from '@components/generator/late-island';
import { nothingToPrint } from '@components/generator/output';
import PrintPages from '@components/generator/PrintPages';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { ProgressBar } from '@components/ui/ProgressBar';
import { Switch } from '@components/ui/Switch';
import type { MazeResult } from '@lib/puzzles';
import { levelLabel, mazeFacts, mazeSummary } from '@lib/tools/maze';
import { mazePage } from '@lib/tools/maze-page';
import MazeSvg from './MazeSvg';
import { announcement, cancel, generationError, init, minCellSizeIn, ready, retry, runner, settings, start, output, moved } from './state';

export interface MazePreviewProps {
  /** The page's build-time maze for the default settings: rendered before (and without) JS. */
  sample: MazeResult[];
}

/**
 * Maze preview (island, preview slot): the printable page as SVG, from the same layout and
 * drawing as the PDF, with a Show solution switch for the answer page; progress for slow
 * runs (with Stop); each maze's size, solution, turns and dead ends; and the pages Print
 * uses. Mazes have no useful text form, so the page says so instead of offering one.
 */
function MazePreview({ sample }: MazePreviewProps) {
  init({ sample });
  useEffect(() => start('preview'), []);
  const showSolution = useSignal(false);
  const results = runner.results.value ?? sample;
  const s = settings.value;
  const common = { pageSize: s.pageSize, title: s.title, credit: s.credit, minCellSizeIn: minCellSizeIn.value, difficultyLabel: levelLabel(s.difficulty) };
  const puzzle = mazePage(results, { ...common, mode: 'puzzle' });
  const answer = mazePage(results, { ...common, mode: 'answer' });
  const shown = showSolution.value ? answer : puzzle;
  const error = generationError.value;
  const several = results.length > 1;
  const showProgress = runner.busy.value && runner.slow.value;

  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2" data-early-input>
        <Switch id="maze-show-solution" label="Show solution" checked={showSolution.value} onChange={(event) => (showSolution.value = event.currentTarget.checked)} />
        <p class="text-body-sm text-mute" aria-hidden="true">
          {runner.busy.value ? 'Updating…' : showSolution.value ? 'Answer page' : 'Puzzle page'}
        </p>
      </div>

      {showProgress && <ProgressBar id="maze-progress" label="Making mazes" progress={runner.progress.value} unit="mazes" onCancel={cancel} cancelLabel="Stop" />}
      {runner.stopped.value && (
        <Callout tone="info" title="Stopped" live>
          <p>The preview shows the last mazes made.</p>
          <Button size="sm" variant="secondary" class="mt-3" onClick={retry}>
            Make the mazes
          </Button>
        </Callout>
      )}
      {error && (
        <Callout tone="error" title={error.title} live>
          {error.message}
        </Callout>
      )}
      {!error && !ready.value && <p class="text-body-sm text-mute">These are the last mazes that could be made. Fix the settings to update them.</p>}

      <div class="rounded-sm bg-canvas p-3 sm:p-6">
        {shown.ok ? (
          <MazeSvg
            page={shown.page}
            label={`${showSolution.value ? 'Answer page, solution drawn in grey. ' : ''}${mazeSummary(results, s.difficulty)}`}
            class="mx-auto max-w-[34rem] border border-border"
          />
        ) : (
          <Callout tone="warning" title="These mazes don’t fit the page">
            {shown.error}
          </Callout>
        )}
      </div>

      {several ? (
        <ol class="flex flex-col gap-2 text-body-md text-body">
          {results.map((m, i) => (
            <li key={i}>
              <span class="text-ink">Puzzle {i + 1}:</span> {mazeFacts(m)}
            </li>
          ))}
        </ol>
      ) : (
        <p class="text-body-md text-body">{mazeFacts(results[0]!)}</p>
      )}
      <p class="text-body-sm text-mute">
        A maze is a picture puzzle with no useful text version, so there isn’t one here. Screen readers hear its size, where Start and Finish are, and the solution’s length.
      </p>

      <p role="status" class="sr-only">
        {announcement.value}
      </p>

      <PrintPages width={puzzle.ok ? puzzle.page.width : 612} height={puzzle.ok ? puzzle.page.height : 792}>
        {output.value.kind === 'ready' && puzzle.ok ? (
          [<MazeSvg key="puzzle" page={puzzle.page} />, s.answerPage && answer.ok && <MazeSvg key="answer" page={answer.page} />]
        ) : (
          <p class="p-12">{nothingToPrint(output.value, puzzle.ok ? undefined : puzzle.error)}</p>
        )}
      </PrintPages>
    </div>
  );
}

export default patchIfLate(MazePreview, moved);
