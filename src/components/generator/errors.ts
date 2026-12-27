import { PdfExportError, PuzzleJobError } from '@lib/workers';

/*
 * Every generator error in plain English, naming the puzzle and what to do. The seed is
 * logged so a bug can be reproduced: console.warn for problems with the settings (words
 * that don’t fit, a page too small), console.error for bugs (guards, crashes).
 */

export interface ToolError {
  title: string;
  message: string;
  /** Words or items to list under the message. */
  items?: string[];
}

export interface ErrorContext {
  /** "word search", "sudoku", "maze", "book". */
  puzzle: string;
  seed: number;
  /** Turns an engine message into page copy (e.g. which words didn’t fit). */
  describeEngine?: (message: string) => ToolError;
  /** Log it with the seed (default). Pass false where the message is recomputed, and log once elsewhere. */
  log?: boolean;
}

const curly = (text: string) => text.replace(/"([^"]*)"/g, '“$1”');

export const isAbort = (error: unknown): boolean => error instanceof DOMException && error.name === 'AbortError';

/** The message for an error, or null for a cancelled run (nothing to show). */
export function toolError(error: unknown, { puzzle, seed, describeEngine, log = true }: ErrorContext): ToolError | null {
  if (isAbort(error)) return null;
  const console = log ? globalThis.console : { warn() {}, error() {} };
  const report = `Report it with seed ${seed} if it keeps happening.`;

  // A word search whose filler kept spelling a blocked word, from every seed tried: never name the word.
  if (error instanceof PuzzleJobError && error.code === 'filler') {
    console.warn(`[${puzzle}] seed ${seed}: ${error.message}`);
    const message = error.message.includes('hidden message')
      ? 'A word from your list, or one we keep out of puzzles, kept turning up again beside the hidden message. Press “New puzzle” to try again, or change the message.'
      : 'This puzzle kept hiding a word we keep out of puzzles. Press “New puzzle” to try again.';
    return { title: `This ${puzzle} can’t be made`, message };
  }
  if (error instanceof PuzzleJobError && (error.code === 'item-failed' || error.code === 'engine')) {
    console.warn(`[${puzzle}] seed ${seed}: ${error.message}`);
    const message = error.message.replace(/^Item \d+ \(".*?"\) failed: /, '');
    return describeEngine ? describeEngine(message) : { title: `This ${puzzle} can’t be made`, message: curly(message) };
  }
  if (error instanceof PdfExportError) {
    if (error.code === 'cancelled') return null;
    if (error.code === 'blocked') {
      const issues = error.issues?.map((i) => i.message) ?? [];
      console.warn(`[${puzzle}] seed ${seed}: blocked: ${issues.join(' ') || error.message}`);
      return { title: 'This book can’t be made yet', message: 'Fix these first:', items: issues.length > 0 ? issues : [curly(error.message)] };
    }
    // A book puzzle that failed: name it and log its own seed, so it can be made again alone.
    const where = error.puzzle;
    if (where) {
      const log = `[${puzzle}] ${where.shown} (${where.label}), seed ${where.seed}:`;
      const which = `${where.shown} (seed ${where.seed})`;
      if (error.code === 'filler') {
        console.warn(log, error.message);
        return {
          title: where.section ? `${where.section}: a puzzle couldn’t be made` : 'A puzzle couldn’t be made',
          message: error.message.includes('hidden message')
            ? `${where.shown} kept spelling a listed or blocked word again beside its hidden message. Change the message, or press “New puzzles for this section”.`
            : `${where.shown} kept hiding a word we keep out of puzzles. Press “New puzzles for this section” to try different puzzles, or use a bigger grid.`,
        };
      }
      if (error.code === 'engine') {
        console.warn(log, error.message);
        return { title: 'A puzzle couldn’t be made', message: `${which}: ${curly(error.message)} Change the book’s seed or that section’s settings.` };
      }
      console.error(log, error);
      if (error.code === 'doesnt-fit') return { title: 'A puzzle doesn’t fit its page', message: `${which}: ${curly(error.message)}` };
      return { title: 'Something went wrong drawing this book', message: `It’s a bug on our side, in ${which}. Try another book seed. Report it with seed ${where.seed} (book seed ${seed}) if it keeps happening.` };
    }
    if (error.code === 'doesnt-fit') {
      console.warn(`[${puzzle}] seed ${seed}: ${error.message}`);
      return { title: `The ${puzzle} doesn’t fit the page`, message: curly(error.message) };
    }
    if (error.code === 'fonts') {
      console.warn(`[${puzzle}] seed ${seed}: ${error.message}`);
      return { title: 'The PDF fonts didn’t load', message: 'Check your connection and press Download PDF again.' };
    }
    console.error(`[${puzzle}] PDF failed, seed ${seed}:`, error);
    if (error.code === 'guard') {
      return { title: `Something went wrong drawing this ${puzzle}`, message: `It’s a bug on our side. Try New puzzle or another setting. ${report}` };
    }
    return { title: 'The PDF couldn’t be made', message: `Reload the page and try again. ${report}` };
  }
  console.error(`[${puzzle}] failed, seed ${seed}:`, error);
  return { title: `This ${puzzle} couldn’t be made`, message: `Reload the page and try again. ${report}` };
}
