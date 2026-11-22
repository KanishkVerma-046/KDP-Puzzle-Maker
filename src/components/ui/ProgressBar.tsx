import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RunCallbacks } from '@lib/workers';
import { Button } from './Button';
import { cx } from './cx';

/** What createPuzzleClient's onProgress reports: `{ done, total }`. */
export type Progress = Parameters<NonNullable<RunCallbacks['onProgress']>>[0];

export interface ProgressBarProps {
  /** Base for the label id (see Field for why ids are explicit). */
  id: string;
  /** Visible label and accessible name, e.g. "Generating puzzles". */
  label: ComponentChildren;
  /**
   * Pass the object from onProgress as it is (`onProgress: (p) => (progress.value = p)`).
   * null, undefined or total 0 shows the indeterminate bar.
   */
  progress?: Progress | null;
  /** Plural noun for the count: "37 of 120 puzzles". */
  unit?: string;
  /** Shown and announced while indeterminate. */
  pendingText?: string;
  /** Replaces the "37 of 120 puzzles" text, e.g. a phase of a longer job ("Building pages 12 of 228"). */
  valueText?: string | undefined;
  /** Minimum time between screen reader announcements, in ms. */
  announceEvery?: number;
  /** Shows a Cancel button. Wire it to the job's AbortController. */
  onCancel?: () => void;
  cancelLabel?: string;
  class?: string;
}

/** "37 of 120 puzzles", or the pending text while there is no count yet. */
export function progressText(progress: Progress | null | undefined, unit = 'items', pendingText = 'Starting…') {
  if (!progress || progress.total <= 0) return pendingText;
  return `${progress.done} of ${progress.total} ${unit}`;
}

/**
 * Determinate or indeterminate progress (role="progressbar"), with an optional Cancel
 * button. A polite status region repeats the count at most every `announceEvery` ms,
 * always including the latest value and the moment the job completes.
 */
export function ProgressBar({
  id,
  label,
  progress,
  unit = 'items',
  pendingText = 'Starting…',
  valueText,
  announceEvery = 5000,
  onCancel,
  cancelLabel = 'Cancel',
  class: className,
}: ProgressBarProps) {
  const determinate = Boolean(progress && progress.total > 0);
  const text = (determinate && valueText) || progressText(progress, unit, pendingText);
  const ratio = determinate ? Math.min(1, Math.max(0, progress!.done / progress!.total)) : 0;
  const complete = determinate && progress!.done >= progress!.total;

  // Set through CSSOM, not a style attribute: the CSP refuses style="…" in server HTML.
  const fill = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (fill.current) fill.current.style.scale = `${ratio} 1`;
  }, [ratio, determinate]);
  const [announcement, setAnnouncement] = useState('');
  const lastAnnounced = useRef(0);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const now = Date.now();
    const wait = announceEvery - (now - lastAnnounced.current);
    clearTimeout(pending.current);
    if (complete || wait <= 0) {
      lastAnnounced.current = now;
      setAnnouncement(text);
    } else {
      // Trailing update: the latest count is announced once the interval has passed.
      pending.current = setTimeout(() => {
        lastAnnounced.current = Date.now();
        setAnnouncement(text);
      }, wait);
    }
  }, [text, complete, announceEvery]);

  useEffect(() => () => clearTimeout(pending.current), []);

  return (
    <div class={cx('flex flex-col gap-2', className)}>
      <div class="flex items-baseline justify-between gap-4">
        <span id={`${id}-label`} class="text-label-sm text-ink">
          {label}
        </span>
        <span class="text-body-md text-mute tabular-nums" aria-hidden="true">
          {text}
        </span>
      </div>
      <div class="flex items-center gap-3">
        <div
          id={id}
          role="progressbar"
          aria-labelledby={`${id}-label`}
          aria-valuemin={determinate ? 0 : undefined}
          aria-valuemax={determinate ? progress!.total : undefined}
          aria-valuenow={determinate ? progress!.done : undefined}
          aria-valuetext={text}
          class="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-border"
        >
          {determinate ? (
            <div
              ref={fill}
              class="absolute inset-0 origin-left scale-x-0 rounded-full bg-primary transition-transform duration-(--duration-base) ease-out"
            />
          ) : (
            // Full-width moving stripes: reads as "working" in a still frame and with reduced motion.
            <div class="progress-stripes absolute inset-y-0 -left-4 right-0 animate-progress-stripes" />
          )}
        </div>
        {onCancel && (
          <Button variant="secondary" size="sm" onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
      </div>
      <p role="status" class="sr-only">
        {announcement}
      </p>
    </div>
  );
}

export default ProgressBar;
