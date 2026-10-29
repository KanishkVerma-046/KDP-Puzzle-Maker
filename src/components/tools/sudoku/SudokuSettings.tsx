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
import type { SudokuDifficulty } from '@lib/puzzles';
import { parseSeed } from '@lib/tools/generator';
import { levelDescription, levelLabel, PER_PAGE_COUNTS, SUDOKU_LEVELS, SUDOKU_LIMITS } from '@lib/tools/sudoku';
import { allowedPerPage, newPuzzles, pageOptions, perPageHint, setPerPage, settings, start, titleError, update, warm } from './state';

const LEVELS = SUDOKU_LEVELS.map((value) => ({ value, label: levelLabel(value), hint: levelDescription(value) }));

/**
 * Sudoku settings (island, settings slot): title, difficulty (each with the techniques it
 * needs), puzzles per page limited by the page, large print, page size, answer page,
 * credit and seed. The first interaction starts loading the PDF code.
 */
export default function SudokuSettings() {
  useEffect(() => start('settings'), []);
  const s = settings.value;
  const allowed = allowedPerPage.value;

  return (
    <div class="flex flex-col gap-5" onFocusIn={warm} onPointerDown={warm}>
      <SkipToDownload id="sudoku" />
      <Field id="sudoku-title" label="Title" error={titleError.value ?? undefined}>
        <TextInput name="title" autoComplete="off" value={s.title} maxLength={SUDOKU_LIMITS.titleMax} onInput={(event) => update({ title: event.currentTarget.value })} />
      </Field>

      <RadioGroup<SudokuDifficulty>
        name="sudoku-level"
        legend="Difficulty"
        hint="Rated by the hardest technique the puzzle needs. None needs guessing."
        options={LEVELS}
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
        onNewPuzzle={newPuzzles}
        newLabel="New puzzles"
        hint="The same settings and seed always make the same puzzles."
      />
    </div>
  );
}
