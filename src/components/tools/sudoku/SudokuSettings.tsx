import { patchIfLate } from '@components/generator/late-island';
import ErrorAnnouncer from '@components/generator/ErrorAnnouncer';
import { useEffect } from 'preact/hooks';
import SeedField from '@components/generator/SeedField';
import SkipToDownload from '@components/generator/SkipToDownload';
import { Field } from '@components/ui/Field';
import { RadioGroup } from '@components/ui/RadioGroup';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { TextInput } from '@components/ui/TextInput';
import { withUnit } from '@lib/kdp';
import { creditDefault, LARGE_PRINT_MIN_FONT_PT } from '@lib/pdf/fit';
import type { SudokuDifficulty, SudokuGridSize } from '@lib/puzzles';
import { parseSeed } from '@lib/tools/generator';
import {
  gridSizeLabel,
  levelDescription,
  levelLabel,
  PER_PAGE_COUNTS,
  smallLevelDescription,
  SUDOKU_GRID_SIZES,
  SUDOKU_LIMITS,
  sudokuDifficultiesFor,
} from '@lib/tools/sudoku';
import { allowedPerPage, newPuzzles, pageOptions, perPageHint, setPerPage, seedInvalid, setSize, settings, start, titleError, update, warm, moved } from './state';

const SIZES = SUDOKU_GRID_SIZES.map((size) => ({ value: String(size), label: gridSizeLabel(size) }));

/** The levels a grid size offers, each with what it asks of the solver. */
const levelsFor = (size: SudokuGridSize) =>
  sudokuDifficultiesFor(size).map((value) => ({ value, label: levelLabel(value), hint: size === 9 ? levelDescription(value) : smallLevelDescription(value, size) }));

/**
 * Sudoku settings (island, settings slot): title, grid size (9 × 9, or 6 × 6 and 4 × 4 for
 * kids), difficulty (the levels the size offers, each with what it needs), puzzles per page
 * limited by the page, large print, page size, answer page, credit and seed. The first
 * interaction starts loading the PDF code.
 */
function SudokuSettings() {
  useEffect(() => start('settings'), []);
  const s = settings.value;
  const allowed = allowedPerPage.value;

  return (
    <div class="flex flex-col gap-5" onFocusIn={warm} onPointerDown={warm} data-early-input>
      <ErrorAnnouncer />
      <SkipToDownload id="sudoku" />
      <Field id="sudoku-title" label="Title" error={titleError.value ?? undefined}>
        <TextInput name="title" autoComplete="off" value={s.title} maxLength={SUDOKU_LIMITS.titleMax} onInput={(event) => update({ title: event.currentTarget.value })} />
      </Field>

      <SegmentedControl<string>
        name="sudoku-size"
        legend="Grid size"
        options={SIZES}
        value={String(s.size)}
        onChange={(value) => setSize(Number(value) as SudokuGridSize)}
        hint={s.size === 9 ? 'The classic grid. 6 × 6 and 4 × 4 are smaller grids for kids and beginners.' : `Digits 1 to ${s.size}, in ${s.size === 6 ? '2 × 3' : '2 × 2'} boxes. Easy and medium, both solvable with singles.`}
        fullWidth
      />

      <RadioGroup<SudokuDifficulty>
        name="sudoku-level"
        legend="Difficulty"
        hint={s.size === 9 ? 'Rated by the hardest technique the puzzle needs. None needs guessing.' : 'Medium gives fewer digits to start from. None needs guessing.'}
        options={levelsFor(s.size)}
        value={s.difficulty}
        onChange={(difficulty) => update({ difficulty })}
      />

      <SegmentedControl<string>
        name="sudoku-per-page"
        legend="Puzzles per page"
        options={PER_PAGE_COUNTS.map((n) => ({ value: String(n), label: String(n), disabled: !allowed.includes(n) }))}
        value={String(s.perPage)}
        onChange={(value) => setPerPage(Number(value) as (typeof PER_PAGE_COUNTS)[number])}
        hint={perPageHint.value ?? 'Several per page make a classroom sheet. Each puzzle keeps its own number.'}
        fullWidth
      />

      <Field id="sudoku-page" label="Page size">
        <Select name="page" value={s.pageSize} options={pageOptions.value} onChange={(event) => update({ pageSize: event.currentTarget.value })} />
      </Field>

      <Switch
        id="sudoku-large-print"
        label="Large print"
        hint={`Our large-print standard: every digit and heading at ${withUnit(LARGE_PRINT_MIN_FONT_PT, 'pt')} or larger, in Atkinson Hyperlegible.`}
        checked={s.largePrint}
        onChange={(event) => update({ largePrint: event.currentTarget.checked })}
      />
      <Switch
        id="sudoku-answer-page"
        label="Answer page"
        hint="A second page with every puzzle solved."
        checked={s.answerPage}
        onChange={(event) => update({ answerPage: event.currentTarget.checked })}
      />
      <Switch
        id="sudoku-credit"
        label="Credit line"
        hint="A small “Made with” line at the foot of each page. Never required."
        checked={s.credit ?? creditDefault(s.pageSize)}
        onChange={(event) => update({ credit: event.currentTarget.checked })}
      />

      <SeedField
        id="sudoku-seed"
        seed={s.seed}
        parse={parseSeed}
        onSeed={(seed) => update({ seed })}
        onValidity={(valid) => (seedInvalid.value = !valid)}
        onNewPuzzle={newPuzzles}
        newLabel="New puzzles"
        hint="The same settings and seed always make the same puzzles."
      />
    </div>
  );
}

export default patchIfLate(SudokuSettings, moved);
