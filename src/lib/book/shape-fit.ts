import { SHAPE_MIN_THEME_WORDS } from '@lib/puzzles/wordsearch/shapes';
import type { JobItem } from '@lib/workers/protocol';
import type { BookJobPlan } from './jobs';
import { puzzleLabel, sectionName, type BookIssue } from './layout';
import type { BookSpec } from './spec';

/*
 * Whether a shaped word search's words fit is only known once the puzzle is made (R18), so
 * the builder makes the shaped puzzles ahead of the export (from the export's own job plan)
 * and reports them here: words that find no room stop the export (a theme's, only when not
 * even SHAPE_MIN_THEME_WORDS of them fit), and theme puzzles that take fewer are counted.
 */

export interface ShapeCheck {
  section: number;
  /** The puzzle's place in its section, from 0. */
  index: number;
  item: Extract<JobItem, { kind: 'wordsearch' }>;
}

export type ShapeOutcome = { placed: number } | { failed: string };

/** The puzzles of a plan's shaped sections, leaving out sections whose words can't make puzzles at all. */
export function shapeChecks({ spec, issues }: { spec: BookSpec; issues: readonly BookIssue[] }, plan: BookJobPlan): ShapeCheck[] {
  const stopped = new Set(issues.filter((i) => i.severity === 'error' && !i.code.startsWith('clue')).map((i) => i.section));
  return spec.sections.flatMap((section, s) => {
    if (section.type !== 'wordsearch' || !section.shape || stopped.has(s)) return [];
    const { first, count } = plan.sections[s]!;
    return plan.items.slice(first, first + count).flatMap((item, index) => (item.kind === 'wordsearch' && item.options.words.length > 0 ? [{ section: s, index, item }] : []));
  });
}

/** "3, 7–9 and 12". */
function ranges(numbers: readonly number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < numbers.length; i++) {
    let j = i;
    while (numbers[j + 1] === numbers[j]! + 1) j++;
    if (j > i + 1) parts.push(`${numbers[i]}–${numbers[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(numbers[k]));
    i = j;
  }
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join('');
}

/** The issues of checked puzzles: `outcomes[i]` is what `checks[i]` came to (missing: not checked yet). */
export function shapeIssues(spec: BookSpec, checks: readonly ShapeCheck[], outcomes: readonly (ShapeOutcome | undefined)[]): BookIssue[] {
  return spec.sections.flatMap((section, s): BookIssue[] => {
    if (section.type !== 'wordsearch' || !section.shape) return [];
    const made = checks.flatMap((c, i) => (c.section === s && outcomes[i] ? [{ index: c.index, outcome: outcomes[i]! }] : []));
    const base = { section: s, path: `sections[${s}].wordsPerPuzzle` };
    const name = sectionName(spec, s);
    const grid = `${section.gridSize} × ${section.gridSize} ${section.shape} grid`;

    const failed = made.filter((m) => 'failed' in m.outcome);
    if (failed.length > 0) {
      const theme = section.words.source === 'themes';
      const label = (index: number) => puzzleLabel(spec, s, index);
      const numbers = failed.map((m) => Number(/\d+$/.exec(label(m.index))![0]));
      const { outcome, index } = failed[0]!;
      const reason = (outcome as { failed: string }).failed;
      const words = /These words did not fit: (.+?)\. Try/.exec(reason)?.[1];
      const who = failed.length === 1 ? label(index) : `puzzles ${ranges(numbers)}`;
      const its = failed.length === 1 ? 'its' : 'their';
      if (theme) {
        const message = `${name}: ${who} can’t fit even ${SHAPE_MIN_THEME_WORDS} of ${its} theme’s words in a ${grid}. Use a larger grid, another theme or the square shape.`;
        return [{ ...base, path: `sections[${s}].gridSize`, code: 'shape-words', severity: 'error', message }];
      }
      const which = `${who} can’t fit ${its} words`;
      const why = words ? ` ${label(index)} has no room for ${words}.` : ` ${reason}`;
      return [{ ...base, code: 'shape-words', severity: 'error', message: `${name}: ${which} in a ${grid}.${why} Use fewer words per puzzle, a larger grid or the square shape.` }];
    }

    const fewer = made.flatMap((m) => ('placed' in m.outcome && m.outcome.placed < section.wordsPerPuzzle ? [m.outcome.placed] : []));
    if (section.words.source !== 'themes' || fewer.length === 0) return [];
    const some = `${fewer.length} of ${section.count} puzzles ${fewer.length === 1 ? 'takes' : 'take'} fewer than ${section.wordsPerPuzzle} words so ${fewer.length === 1 ? 'it fits' : 'they fit'} the ${section.shape} shape`;
    return [{ ...base, code: 'shape-fewer', severity: 'note', message: `${name}: ${some} (the fewest takes ${Math.min(...fewer)}).` }];
  });
}
