import { useEffect } from 'preact/hooks';
import ErrorAnnouncer from '@components/generator/ErrorAnnouncer';
import { patchIfLate } from '@components/generator/late-island';
import SeedField from '@components/generator/SeedField';
import SkipToDownload from '@components/generator/SkipToDownload';
import { Field, useFieldControl } from '@components/ui/Field';
import { Range } from '@components/ui/Range';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { Textarea } from '@components/ui/Textarea';
import { TextInput } from '@components/ui/TextInput';
import { CLUE_MAX } from '@lib/clues';
import { decodeImport } from '@lib/book/import';
import { withUnit } from '@lib/kdp';
import { creditDefault, LARGE_PRINT_MIN_FONT_PT } from '@lib/pdf/fit';
import { CROSSWORD_LIMITS, CROSSWORD_PER_PAGE, MAX_PUZZLES, parseSeed, TITLE_MAX } from '@lib/tools/crossword';
import { useSignal } from '@preact/signals';
import {
  fitError,
  init,
  list,
  listSettled,
  listText,
  moved,
  newPuzzles,
  pageOptions,
  seedInvalid,
  setListText,
  settings,
  settleList,
  share,
  start,
  titleError,
  update,
  warm,
} from './state';

/** A file picker that takes its label and hint from the Field around it. */
function CsvInput({ onPick }: { onPick: (input: HTMLInputElement) => void }) {
  const field = useFieldControl({});
  return (
    <input
      {...field}
      type="file"
      accept=".csv,.tsv,.txt,text/csv,text/plain"
      class="block w-full cursor-pointer rounded-sm text-body-sm text-body file:mr-3 file:h-10 file:cursor-pointer file:rounded-sm file:border file:border-border file:bg-surface file:px-3 file:text-ink focus-visible:focus-ring"
      onChange={(event) => onPick(event.currentTarget)}
    />
  );
}

/**
 * Crossword settings (island, settings slot): title, the word and clue lines (typed or a
 * CSV file), words in each puzzle, puzzles, puzzles per page, answer pages, large print,
 * page size, credit and seed. The first interaction starts loading the PDF code.
 */
function CrosswordSettings() {
  init({});
  useEffect(() => start('settings'), []);
  const s = settings.value;
  const errors = listSettled.value ? list.value.errors : [];
  const fileError = useSignal('');

  const load = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    const read = decodeImport(new Uint8Array(await file.arrayBuffer()));
    fileError.value = read.ok ? '' : read.message;
    if (read.ok) {
      setListText(read.text.trim());
      settleList();
    }
    input.value = '';
  };

  return (
    <div class="flex flex-col gap-5" onFocusIn={warm} onPointerDown={warm} data-early-input>
      <ErrorAnnouncer />
      <SkipToDownload id="crossword" />
      <Field id="crossword-title" label="Title" error={titleError.value ?? undefined}>
        <TextInput name="title" autoComplete="off" value={s.title} maxLength={TITLE_MAX} onInput={(event) => update({ title: event.currentTarget.value })} />
      </Field>

      <Field
        id="crossword-list"
        label="Words and clues"
        hint={`One line each, as word, clue. Words take 3 letters or more, clues up to ${CLUE_MAX} characters. The lines shown are a sample: replace them with your own. They aren’t saved, so keep a copy.`}
        error={
          errors.length === 0 ? undefined : (
            <>
              {errors.map((message) => (
                <span key={message} class="block break-words">
                  {message}
                </span>
              ))}
            </>
          )
        }
      >
        <Textarea name="list" rows={12} spellcheck value={listText.value} onInput={(event) => setListText((event.currentTarget as HTMLTextAreaElement).value)} onBlur={settleList} />
      </Field>

      <Field id="crossword-file" label="Or load a CSV file" hint="Two columns, word and clue. It replaces the lines above and stays on your device." error={fileError.value || undefined}>
        <CsvInput onPick={(input) => void load(input)} />
      </Field>

      <Field id="crossword-count" label="Words in each puzzle" hint={share.value ?? undefined}>
        <Range name="words" min={CROSSWORD_LIMITS.minWords} max={CROSSWORD_LIMITS.maxWords} value={s.words} unit="words" onValueChange={(words) => update({ words })} />
      </Field>

      <Field id="crossword-puzzles" label="Puzzles" hint="Each puzzle crosses its words afresh.">
        <Range name="puzzles" min={1} max={MAX_PUZZLES} value={s.puzzles} unit={s.puzzles === 1 ? 'puzzle' : 'puzzles'} onValueChange={(puzzles) => update({ puzzles })} />
      </Field>

      <SegmentedControl<string>
        name="crossword-per-page"
        legend="Puzzles per page"
        options={CROSSWORD_PER_PAGE.map((n) => ({ value: String(n), label: String(n) }))}
        value={String(s.perPage)}
        onChange={(value) => update({ perPage: Number(value) as (typeof CROSSWORD_PER_PAGE)[number] })}
        error={fitError.value ?? undefined}
        fullWidth
      />

      <Switch
        id="crossword-answer-page"
        label="Answer key"
        hint="The same pages again, with every word filled in."
        checked={s.answerPage}
        onChange={(event) => update({ answerPage: event.currentTarget.checked })}
      />
      <Switch
        id="crossword-large-print"
        label="Large print"
        hint={`Our large-print standard: every clue, number and answer at ${withUnit(LARGE_PRINT_MIN_FONT_PT, 'pt')} or larger, in Atkinson Hyperlegible.`}
        checked={s.largePrint}
        onChange={(event) => update({ largePrint: event.currentTarget.checked })}
      />

      <Field id="crossword-page" label="Page size">
        <Select name="page" value={s.pageSize} options={pageOptions.value} onChange={(event) => update({ pageSize: event.currentTarget.value })} />
      </Field>
      <Switch
        id="crossword-credit"
        label="Credit line"
        hint="A small “Made with” line at the foot of each page. Never required."
        checked={s.credit ?? creditDefault(s.pageSize)}
        onChange={(event) => update({ credit: event.currentTarget.checked })}
      />

      <SeedField
        id="crossword-seed"
        seed={s.seed}
        parse={parseSeed}
        onSeed={(seed) => update({ seed })}
        onValidity={(ok) => (seedInvalid.value = !ok)}
        onNewPuzzle={newPuzzles}
        newLabel="New puzzles"
        hint="The same words, settings and seed always make the same puzzles."
      />
    </div>
  );
}

export default patchIfLate(CrosswordSettings, moved);
