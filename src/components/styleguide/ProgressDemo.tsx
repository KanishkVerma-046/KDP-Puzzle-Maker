import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { ProgressBar, progressText, type Progress } from '@components/ui/ProgressBar';

const TOTAL = 120;
const STEP_MS = 80;
const WARMUP_MS = 900;

/**
 * Style guide island (client:visible): a fake 120-puzzle job that feeds ProgressBar
 * exactly as createPuzzleClient's onProgress would, `{ done, total }`, with a short
 * indeterminate warm-up, a Cancel button and the Generate button's loading state.
 */
export default function ProgressDemo() {
  const progress = useSignal<Progress | null>(null);
  const running = useSignal(false);
  const outcome = useSignal<'done' | 'cancelled' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);

  const tick = (done: number) => {
    progress.value = { done, total: TOTAL };
    if (done >= TOTAL) {
      running.value = false;
      outcome.value = 'done';
      return;
    }
    timer.current = setTimeout(() => tick(done + 1), STEP_MS);
  };

  const start = () => {
    stop();
    running.value = true;
    outcome.value = null;
    progress.value = null;
    timer.current = setTimeout(() => tick(0), WARMUP_MS);
  };

  const cancel = () => {
    stop();
    running.value = false;
    outcome.value = 'cancelled';
  };

  return (
    <div class="flex flex-col gap-5">
      <div>
        <Button
          size="md"
          leadingIcon="refresh"
          loading={running.value}
          loadingText="Generating puzzles…"
          onClick={start}
        >
          Generate {TOTAL} puzzles
        </Button>
      </div>
      {(running.value || outcome.value) && (
        <ProgressBar
          id="demo-progress"
          label="Generating puzzles"
          progress={progress.value}
          unit="puzzles"
          announceEvery={3000}
          onCancel={running.value ? cancel : undefined}
        />
      )}
      {outcome.value === 'done' && (
        <Callout tone="success" title={`${TOTAL} puzzles generated`} live>
          In a real tool, the preview and Download PDF would be ready now.
        </Callout>
      )}
      {outcome.value === 'cancelled' && (
        <Callout tone="info" title="Generation cancelled" live>
          Stopped at {progress.value ? progressText(progress.value, 'puzzles') : 'the start'}. Nothing was kept.
        </Callout>
      )}
    </div>
  );
}
