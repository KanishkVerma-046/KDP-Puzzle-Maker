import { useEffect } from 'preact/hooks';
import ErrorAnnouncer from '@components/generator/ErrorAnnouncer';
import { patchIfLate } from '@components/generator/late-island';
import SeedField from '@components/generator/SeedField';
import SkipToDownload from '@components/generator/SkipToDownload';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Field } from '@components/ui/Field';
import { Range } from '@components/ui/Range';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { Textarea } from '@components/ui/Textarea';
import { TextInput } from '@components/ui/TextInput';
import { CLUE_MAX } from '@lib/clues';
import { withUnit } from '@lib/kdp';
import { creditDefault, LARGE_PRINT_MIN_FONT_PT, type ScrambleHint } from '@lib/pdf/fit';
import { parseSeed, PER_PAGE_COUNTS, SCRAMBLE_LIMITS } from '@lib/tools/scramble';
import type { WordListInfo } from '@lib/wordlists';
import {
  allowedPerPage,
  applyTheme,
  cancelTheme,
  check,
  chooseTheme,
  cluesError,
  cluesSettled,
  countError,
  failedTheme,
  fitError,
  init,
  keepWords,
  loadingTheme,
  moved,
  newPuzzles,
  pageOptions,
  pendingTheme,
  seedInvalid,
  setClues,
  setHint,
  setPerPage,
  settings,
  settleClues,
  settleWords,
  setWordsText,
  share,
  start,
  themes,
  titleError,
  update,
  warm,
  words,
  wordsSettled,
  wordsText,
} from './state';

export interface ScrambleSettingsProps {
  themeList: WordListInfo[];
  defaultWords: string[];
}

const HINT_OPTIONS: { value: ScrambleHint; label: string }[] = [
  { value: 'none', label: 'No hint' },
  { value: 'letter', label: 'First letter' },
  { value: 'clue', label: 'My clues' },
];

/**
 * Word scramble settings (island, settings slot): title, words with a theme picker, how many
 * words and puzzles, puzzles per page, hint, answer lines and answer pages, large print,
 * page size, credit and seed. The first interaction starts loading the PDF code.
 */
function ScrambleSettings({ themeList, defaultWords }: ScrambleSettingsProps) {
  init({ themeList, defaultWords });
  useEffect(() => start('settings'), []);
  const s = settings.value;
  const allowed = allowedPerPage.value;
  const wordErrors = wordsSettled.value ? check.value.errors : [];
  const pending = pendingTheme.value;

  return (
    <div class="flex flex-col gap-5" onFocusIn={warm} onPointerDown={warm} data-early-input>
      <ErrorAnnouncer />
      <SkipToDownload id="scramble" />
      <Field id="scramble-title" label="Title" error={titleError.value ?? undefined}>
        <TextInput name="title" autoComplete="off" value={s.title} maxLength={SCRAMBLE_LIMITS.titleMax} onInput={(event) => update({ title: event.currentTarget.value })} />
      </Field>

      <Field id="scramble-theme" label="Theme" hint="Fills in the word list. Edit the words as you like.">
        <Select
          name="theme"
          value={loadingTheme.value ?? s.theme ?? ''}
          options={[{ value: '', label: 'Your own words' }, ...themes.value.map((t) => ({ value: t.id, label: `${t.title} (${t.count} words)` }))]}
          onChange={(event) => chooseTheme(event.currentTarget.value)}
        />
      </Field>
      {failedTheme.value !== null && (
        <Callout tone="error" title={`The ${failedTheme.value} list didn’t load`} live>
          <p>Check your connection and reload the page, or keep the words shown.</p>
          <Button size="sm" variant="secondary" class="mt-3" onClick={keepWords}>
            Keep these words
          </Button>
        </Callout>
      )}
      {pending && (
        <Callout tone="info" title="Replace your words?" live>
          <p>The {pending.title} list replaces the {words.value.length} words you typed.</p>
          <div class="mt-3 flex flex-wrap gap-3">
            <Button size="sm" onClick={() => void applyTheme(pending)}>
              Replace words
            </Button>
            <Button size="sm" variant="secondary" onClick={cancelTheme}>
              Keep my words
            </Button>
          </div>
        </Callout>
      )}

      <Field
        id="scramble-words"
        label="Words"
        hint="One word or phrase per line, 3 letters or more. A phrase is scrambled as one run of letters. Your words aren’t saved: keep a copy."
        error={
          wordErrors.length === 0 ? undefined : (
            <>
              {wordErrors.map((e) => (
                <span key={e.word + e.message} class="block break-words">
                  {e.message}
                </span>
              ))}
            </>
          )
        }
      >
        <Textarea name="words" rows={10} showCount spellcheck value={wordsText.value} onInput={(event) => setWordsText((event.currentTarget as HTMLTextAreaElement).value)} onBlur={settleWords} />
      </Field>

      <Field id="scramble-count" label="Words in each puzzle" hint={share.value ?? undefined} error={wordsSettled.value ? (countError.value ?? undefined) : undefined}>
        <Range name="words" min={SCRAMBLE_LIMITS.minWords} max={SCRAMBLE_LIMITS.maxWords} value={s.words} unit="words" onValueChange={(value) => update({ words: value })} />
      </Field>

      <Field id="scramble-puzzles" label="Puzzles" hint="Each puzzle scrambles its words afresh.">
        <Range name="puzzles" min={1} max={SCRAMBLE_LIMITS.maxPuzzles} value={s.puzzles} unit={s.puzzles === 1 ? 'puzzle' : 'puzzles'} onValueChange={(puzzles) => update({ puzzles })} />
      </Field>

      <SegmentedControl<string>
        name="scramble-per-page"
        legend="Puzzles per page"
        options={PER_PAGE_COUNTS.map((n) => ({ value: String(n), label: String(n), disabled: n !== s.perPage && !allowed.includes(n) }))}
        value={String(s.perPage)}
        onChange={(value) => setPerPage(Number(value) as (typeof PER_PAGE_COUNTS)[number])}
        hint="A count that can’t hold these words is greyed out."
        error={fitError.value ?? undefined}
        fullWidth
      />

      <Field id="scramble-hint" label="Hint" hint="Printed under each set of letters.">
        <Select name="hint" value={s.hint} options={HINT_OPTIONS} onChange={(event) => setHint(event.currentTarget.value as ScrambleHint)} />
      </Field>
      {s.hint === 'clue' && s.theme === null && (
        <Field
          id="scramble-clues"
          label="Clues"
          hint={`One line for each word, as word: clue. Up to ${CLUE_MAX} characters a clue.`}
          error={cluesSettled.value && wordsSettled.value ? (cluesError.value ?? undefined) : undefined}
        >
          <Textarea name="clues" rows={8} spellcheck value={s.clues} onInput={(event) => setClues((event.currentTarget as HTMLTextAreaElement).value)} onBlur={settleClues} />
        </Field>
      )}
      {s.hint === 'clue' && s.theme !== null && (
        <Callout tone="warning" title="Clues need your own words" live>
          {cluesError.value}
        </Callout>
      )}

      <Switch
        id="scramble-answer-lines"
        label="Answer lines"
        hint="A line to write each word on."
        checked={s.answerLines}
        onChange={(event) => update({ answerLines: event.currentTarget.checked })}
      />
      <Switch
        id="scramble-answer-page"
        label="Answer key"
        hint="The same pages again, with every word filled in."
        checked={s.answerPage}
        onChange={(event) => update({ answerPage: event.currentTarget.checked })}
      />
      <Switch
        id="scramble-large-print"
        label="Large print"
        hint={`Our large-print standard: every letter and word at ${withUnit(LARGE_PRINT_MIN_FONT_PT, 'pt')} or larger, in Atkinson Hyperlegible.`}
        checked={s.largePrint}
        onChange={(event) => update({ largePrint: event.currentTarget.checked })}
      />

      <Field id="scramble-page" label="Page size">
        <Select name="page" value={s.pageSize} options={pageOptions.value} onChange={(event) => update({ pageSize: event.currentTarget.value })} />
      </Field>
      <Switch
        id="scramble-credit"
        label="Credit line"
        hint="A small “Made with” line at the foot of each page. Never required."
        checked={s.credit ?? creditDefault(s.pageSize)}
        onChange={(event) => update({ credit: event.currentTarget.checked })}
      />

      <SeedField
        id="scramble-seed"
        seed={s.seed}
        parse={parseSeed}
        onSeed={(seed) => update({ seed })}
        onValidity={(valid) => (seedInvalid.value = !valid)}
        onNewPuzzle={newPuzzles}
        newLabel="New puzzles"
        hint="The same words, settings and seed always make the same puzzles."
      />
    </div>
  );
}

export default patchIfLate(ScrambleSettings, moved);
