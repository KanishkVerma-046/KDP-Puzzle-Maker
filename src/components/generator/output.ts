import { effect, signal, type ReadonlySignal } from '@preact/signals';
import type { RequestStatus } from './puzzle-runner';

/*
 * Whether a maker may hand out its puzzles. Download, Print and the print pages use only
 * results made from the settings on screen: `ready`. While they are being made it is
 * `pending` (a click waits for them); `blocked` says why there is nothing to hand out.
 */

export type Output = { kind: 'ready' } | { kind: 'pending' } | { kind: 'blocked'; reason: string };

export const blocked = (reason: string): Output => ({ kind: 'blocked', reason });

export const SEED_INVALID = blocked('Fix the seed to download or print.');
export const SETTINGS_INVALID = blocked('Fix the settings to download or print.');

export function runOutput(status: RequestStatus, noun: 'puzzle' | 'puzzles' | 'mazes'): Output {
  if (status === 'shown') return { kind: 'ready' };
  if (status === 'failed') return blocked(`These settings made no ${noun} to download or print. The preview says why.`);
  if (status === 'stopped') return blocked(`Stopped before the ${noun} were made, so there is nothing to download or print yet.`);
  return { kind: 'pending' };
}

export const blockedReason = (output: Output): string | null => (output.kind === 'blocked' ? output.reason : null);

/** What the print pages say instead of puzzles (Ctrl+P prints them whatever the buttons say). */
export function nothingToPrint(output: Output, pageProblem?: string): string {
  const why = output.kind === 'blocked' ? output.reason : (pageProblem ?? 'The page is still being made: try again in a moment.');
  return `Nothing to print yet. ${why}`;
}

/** Resolves once nothing is pending: true when there is something to hand out. */
export function whenDecided(output: ReadonlySignal<Output>): Promise<boolean> {
  return new Promise((resolve) => {
    let dispose: (() => void) | undefined;
    let done = false;
    dispose = effect(() => {
      const { kind } = output.value;
      if (done || kind === 'pending') return;
      done = true;
      dispose?.();
      resolve(kind === 'ready');
    });
    if (done) dispose();
  });
}

/**
 * A Print button: prints the pages once they match the settings. While it waits, `printing` is
 * true and further clicks are ignored; if what `chosen` returns changes meanwhile (the settings
 * at the click), the click is dropped, so no print dialog opens after later changes.
 */
export function createPrint(output: ReadonlySignal<Output>, chosen: () => readonly unknown[]) {
  const printing = signal(false);
  const print = async (): Promise<void> => {
    if (printing.peek()) return;
    if (output.peek().kind !== 'ready') {
      const asked = chosen();
      printing.value = true;
      const ready = await whenDecided(output);
      // Give the print pages a moment to render what was just made.
      if (ready) await new Promise((resolve) => setTimeout(resolve, 50));
      printing.value = false;
      if (!ready || chosen().some((value, i) => value !== asked[i])) return;
    }
    window.print();
  };
  return { print, printing };
}
