// @vitest-environment happy-dom
import { act, fireEvent, render } from '@testing-library/preact';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { downloadPrintable } from '@components/generator/pdf-download';
import { runJobNow } from '@lib/workers/run-now';
import { SUDOKU_DEFAULTS, sudokuJobItems } from '@lib/tools/sudoku';
import SudokuActions from './SudokuActions';
import SudokuPreview from './SudokuPreview';
import SudokuSettings from './SudokuSettings';
import { cancel, download, print, retry, runner, settings, update } from './state';
import { actionsId } from '@components/generator/SkipToDownload';

vi.mock('@components/generator/pdf-download', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@components/generator/pdf-download')>()),
  downloadPrintable: vi.fn(async () => {}),
  prefetchPdf: vi.fn(),
}));
/** 'stall': runs never finish (until aborted). 'fail': they reject. */
const run = vi.hoisted(() => ({ mode: 'real' as 'real' | 'stall' | 'fail' }));
vi.mock('@lib/workers', async (importOriginal) => {
  const real = await importOriginal<typeof import('@lib/workers')>();
  return {
    ...real,
    createPuzzleClient: () => {
      const client = real.createPuzzleClient();
      return {
        ...client,
        run: (job: Parameters<typeof client.run>[0], callbacks: Parameters<typeof client.run>[1] = {}) => {
          if (run.mode === 'fail') return Promise.reject(new Error('boom'));
          if (run.mode === 'stall')
            return new Promise<never>((_, reject) => callbacks.signal?.addEventListener('abort', () => reject(new DOMException('stopped', 'AbortError'))));
          return client.run(job, callbacks);
        },
      };
    },
  };
});

const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(name)) as HTMLButtonElement;
const enabled = () => [button('Download PDF'), button('Print')].map((b) => !b.disabled);
const printed = () => document.querySelectorAll('.print-pages svg').length;
const made = vi.mocked(downloadPrintable);
const tick = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

let sample: never;
beforeAll(async () => {
  sample = (await runJobNow({ jobId: 'sample', bookSeed: SUDOKU_DEFAULTS.seed, items: sudokuJobItems(SUDOKU_DEFAULTS) })).map(
    (r) => (r as { result: unknown }).result,
  ) as never;
  window.print = vi.fn();
  history.replaceState(null, '', '/?page=letter');
  render(
    <>
      <SudokuSettings />
      <SudokuActions />
      <SudokuPreview sample={sample} />
    </>,
  );
  await tick(20);
});

describe('sudoku downloads', () => {
  it('the sample is downloadable at once', async () => {
    expect(enabled()).toEqual([true, true]);
    expect(printed()).toBe(2);
    await act(() => download());
    expect(made).toHaveBeenCalledTimes(1);
  });

  it('a click during the debounce waits for the puzzles the settings show', async () => {
    made.mockClear();
    await act(async () => update({ seed: 77 }));
    expect(printed()).toBe(0);
    expect(made).not.toHaveBeenCalled();
    await act(() => download());
    expect(runner.resultSeed.value).toBe(77);
    expect((made.mock.lastCall![0] as { results: unknown }).results).toBe(runner.results.value);
    expect(printed()).toBe(2);
  });

  it('a stopped run leaves nothing to download or print until the puzzles are made', async () => {
    made.mockClear();
    run.mode = 'stall';
    await act(async () => update({ seed: 78 }));
    const waiting = download();
    await tick(350);
    await act(async () => cancel());
    await act(() => waiting);
    await download();
    await print();
    expect(made).not.toHaveBeenCalled();
    expect(window.print).not.toHaveBeenCalled();
    expect(enabled()).toEqual([false, false]);
    expect(printed()).toBe(0);
    expect(document.body.textContent).toContain('Stopped before');
    run.mode = 'real';
    await act(async () => retry());
    await act(() => download());
    expect(made).toHaveBeenCalledTimes(1);
  });

  it('a failed run leaves nothing to download or print', async () => {
    made.mockClear();
    run.mode = 'fail';
    await act(async () => update({ seed: 79 }));
    await tick(350);
    await download();
    expect(made).not.toHaveBeenCalled();
    expect(enabled()).toEqual([false, false]);
    expect(printed()).toBe(0);
    run.mode = 'real';
    await act(async () => update({ seed: 80 }));
    await act(() => download());
    expect(made).toHaveBeenCalledTimes(1);
    expect(settings.value.seed).toBe(80);
  });

  it('blocks while the seed field shows something that is not a seed', async () => {
    made.mockClear();
    const seed = document.getElementById('sudoku-seed') as HTMLInputElement;
    await act(async () => void fireEvent.input(seed, { target: { value: 'abc' } }));
    expect(enabled()).toEqual([false, false]);
    expect(printed()).toBe(0);
    await download();
    expect(made).not.toHaveBeenCalled();
    await act(async () => void fireEvent.input(seed, { target: { value: '81' } }));
    await act(() => download());
    expect(made).toHaveBeenCalledTimes(1);
  });

  it('keeps keyboard focus in the actions when a queued download ends up blocked, and announces why', async () => {
    made.mockClear();
    run.mode = 'stall';
    await act(async () => update({ seed: 90 }));
    button('Download PDF').focus();
    const waiting = download();
    await tick(350);
    await act(async () => cancel());
    await act(() => waiting);
    const actions = document.getElementById(actionsId('sudoku'))!;
    expect(document.activeElement).toBe(actions);
    expect([...actions.querySelectorAll('[role="status"]')].map((e) => e.textContent).join(' ')).toContain('Stopped before');
    run.mode = 'real';
    await act(async () => retry());
    await act(() => download());
  });

  it('a waiting Print shows it is waiting, and prints once', async () => {
    vi.mocked(window.print).mockClear();
    await act(async () => update({ seed: 91 }));
    let waiting!: Promise<void>;
    await act(async () => void (waiting = print()));
    expect(button('Print').getAttribute('aria-disabled')).toBe('true');
    await act(() => waiting);
    expect(window.print).toHaveBeenCalledTimes(1);
    expect(button('Print').getAttribute('aria-disabled')).toBeNull();
  });

  it('a waiting Print is dropped when the settings change after the click', async () => {
    vi.mocked(window.print).mockClear();
    await act(async () => update({ seed: 92 }));
    let waiting!: Promise<void>;
    await act(async () => void (waiting = print()));
    await act(async () => update({ seed: 93 }));
    await act(() => waiting);
    expect(window.print).not.toHaveBeenCalled();
    await act(() => download());
  });
});
