import { patchIfLate } from '@components/generator/late-island';
import ErrorAnnouncer from '@components/generator/ErrorAnnouncer';
import { useEffect } from 'preact/hooks';
import SeedField from '@components/generator/SeedField';
import SkipToDownload from '@components/generator/SkipToDownload';
import { Button } from '@components/ui/Button';
import { Callout } from '@components/ui/Callout';
import { Checkbox } from '@components/ui/Checkbox';
import { Field, FieldLabel } from '@components/ui/Field';
import { RadioGroup } from '@components/ui/RadioGroup';
import { Range } from '@components/ui/Range';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { Textarea } from '@components/ui/Textarea';
import { TextInput } from '@components/ui/TextInput';
import { CLUE_MAX } from '@lib/clues';
import { withUnit } from '@lib/kdp';
import { creditDefault, LARGE_PRINT_MIN_FONT_PT } from '@lib/pdf/fit';
import type { Direction, FillerMode, WordSearchDifficulty } from '@lib/puzzles';
import { DIRECTIONS } from '@lib/puzzles/wordsearch/directions';
import { SHAPE_IDS, SHAPE_MIN_SIZE, SHAPE_NAMES } from '@lib/puzzles/wordsearch/shapes';
import { gridLimitNote, messageCount, messageWarnings, parseSeed, WORD_SEARCH_LIMITS } from '@lib/tools/wordsearch';
import type { WordListInfo } from '@lib/wordlists';
import {
  applyTheme,
  cancelTheme,
  check,
  generationError,
  chooseTheme,
  cluesError,
  cluesSettled,
  cluing,
  setClueMode,
  setClues,
  settleClues,
  directionsError,
  failedTheme,
  init,
  keepWords,
  loadingTheme,
  limit,
  messageError,
  messageSettled,
  newPuzzle,
  pageOptions,
  pendingTheme,
  runner,
  seedInvalid,
  setLevel,
  setMessage,
  setShape,
  shapeError,
  settleMessage,
  setWordsText,
  settings,
  settleWords,
  start,
  themes,
  themeShare,
  titleError,
  toggleDirection,
  update,
  warm,
  words,
  wordsSettled,
  wordsText,
  moved,
} from './state';

export interface WordSearchSettingsProps {
  themeList: WordListInfo[];
  defaultWords: string[];
}

const LEVELS: { value: WordSearchDifficulty; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

const DIRECTION_LABELS: Record<Direction, string> = {
  E: 'Left to right',
  W: 'Right to left',
  S: 'Top to bottom',
  N: 'Bottom to top',
  SE: 'Diagonal, down and right',
  NW: 'Diagonal, up and left',
  NE: 'Diagonal, up and right',
  SW: 'Diagonal, down and left',
};

const FILLERS: { value: FillerMode; label: string; hint: string }[] = [
  { value: 'frequency', label: 'Everyday letters', hint: 'Spread like ordinary English text.' },
  { value: 'wordLetters', label: 'Letters from the words', hint: 'More near misses, so words are harder to spot.' },
];

/**
 * Word search settings (island, settings slot): title, words with a theme picker,
 * difficulty with an Advanced section, grid size limited by the page, large print, page
 * size, answer page, credit and seed. The first interaction starts loading the PDF code.
 */
function WordSearchSettings({ themeList, defaultWords }: WordSearchSettingsProps) {
  init({ themeList, defaultWords });
  useEffect(() => start('settings'), []);
  const s = settings.value;
  const lim = limit.value;
  const maxSize = lim ?? WORD_SEARCH_LIMITS.maxSize;
  const wordErrors = wordsSettled.value ? check.value.errors : [];
  // Your own words that find no room in the shape: known once the puzzle is tried (R18).
  const failure = s.shape && s.theme === null && wordsSettled.value ? generationError.value : null;
  const noRoom = failure?.items?.length ? `${failure.title}: ${failure.items.join(', ')}. ${failure.message}` : null;
  const pending = pendingTheme.value;
  const share = themeShare.value;
  const note = gridLimitNote({ pageSize: s.pageSize, largePrint: s.largePrint, limit: lim });

  return (
    <div class="flex flex-col gap-5" onFocusIn={warm} onPointerDown={warm} data-early-input>
      <ErrorAnnouncer />
      <SkipToDownload id="wordsearch" />
      <Field id="wordsearch-title" label="Title" error={titleError.value ?? undefined}>
        <TextInput
          name="title"
          autoComplete="off"
          value={s.title}
          maxLength={WORD_SEARCH_LIMITS.titleMax}
          onInput={(event) => update({ title: event.currentTarget.value })}
        />
      </Field>

      <Field
        id="wordsearch-theme"
        label="Theme"
        hint={
          share
            ? `This puzzle uses ${share.used} of the theme’s ${share.total} words, chosen by the seed. Change the list and every word must fit.`
            : 'Fills in the word list. Edit the words as you like.'
        }
      >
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
        id="wordsearch-words"
        label="Words"
        hint="One word or phrase per line, 3 letters or more. Spaces, hyphens and accents are fine."
        error={
          wordErrors.length === 0 ? (
            (noRoom ?? undefined)
          ) : (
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
        <Textarea
          name="words"
          rows={10}
          showCount
          spellcheck
          value={wordsText.value}
          onInput={(event) => setWordsText((event.currentTarget as HTMLTextAreaElement).value)}
          onBlur={settleWords}
        />
      </Field>
      <Switch
        id="wordsearch-clue-mode"
        label="Clues instead of the word list"
        hint={
          s.theme === null
            ? 'The puzzle page prints your clues; the answer page prints each clue with its word.'
            : 'For your own words only: the ready theme lists have no clues. Choose “Your own words” under Theme to use it.'
        }
        checked={cluing.value}
        disabled={s.theme !== null}
        onChange={(event) => setClueMode(event.currentTarget.checked)}
      />
      {cluing.value && (
        <Field
          id="wordsearch-clues"
          label="Clues"
          hint={`One line for each word, as word: clue. Up to ${CLUE_MAX} characters a clue. They print numbered, in the order of your words.`}
          error={cluesSettled.value && wordsSettled.value ? (cluesError.value ?? undefined) : undefined}
        >
          <Textarea name="clues" rows={8} spellcheck value={s.clues ?? ''} onInput={(event) => setClues((event.currentTarget as HTMLTextAreaElement).value)} onBlur={settleClues} />
        </Field>
      )}
      {wordsSettled.value &&
        check.value.warnings.map((warning) => (
          <Callout key={warning} tone="warning" title="Worth checking">
            {warning}
          </Callout>
        ))}

      <Field
        id="wordsearch-message"
        label="Hidden message (optional)"
        hint={[
          'Spelled by the letters no word uses, left to right, top to bottom.',
          // No free count beside a failed run: the puzzle still shown is an older one.
          s.message.trim() && messageCount(s.message, runner.failure.value ? null : runner.result.value),
        ]
          .filter(Boolean)
          .join(' ')}
        error={messageSettled.value ? (messageError.value ?? undefined) : undefined}
      >
        <TextInput
          name="message"
          autoComplete="off"
          value={s.message}
          maxLength={WORD_SEARCH_LIMITS.messageMax}
          onInput={(event) => setMessage(event.currentTarget.value)}
          onBlur={settleMessage}
        />
      </Field>
      {s.message.trim() &&
        messageWarnings(s.message, words.value).map((warning) => (
          <Callout key={warning} tone="warning" title="Worth checking">
            {warning}
          </Callout>
        ))}

      <SegmentedControl<WordSearchDifficulty>
        name="wordsearch-level"
        legend="Difficulty"
        options={LEVELS}
        value={s.difficulty}
        onChange={setLevel}
        hint="Sets the directions words run in, the grid size range and the filler letters."
        fullWidth
      />

      <details class="group rounded-sm border border-border">
        <summary class="cursor-pointer rounded-sm px-3 py-2 text-label-sm text-ink focus-visible:focus-ring">Advanced: directions and filler</summary>
        <div class="flex flex-col gap-5 border-t border-border px-3 py-4">
          <fieldset class="flex flex-col gap-2" aria-describedby={directionsError.value ? 'wordsearch-dirs-error' : undefined}>
            <legend class="mb-1">
              <FieldLabel as="span">Directions</FieldLabel>
            </legend>
            {DIRECTIONS.map((d) => (
              <Checkbox
                key={d}
                id={`wordsearch-dir-${d.toLowerCase()}`}
                label={DIRECTION_LABELS[d]}
                checked={s.directions.includes(d)}
                onChange={(event) => toggleDirection(d, event.currentTarget.checked)}
              />
            ))}
            {directionsError.value && (
              <p id="wordsearch-dirs-error" data-field-error class="text-body-sm text-error">
                <span class="sr-only">Error: </span>
                {directionsError.value}
              </p>
            )}
          </fieldset>
          <RadioGroup<FillerMode>
            name="wordsearch-filler"
            legend="Filler letters"
            options={FILLERS}
            value={s.filler}
            onChange={(filler) => update({ filler })}
          />
        </div>
      </details>

      <Field
        id="wordsearch-shape"
        label="Grid shape"
        hint={s.shape ? `Letters only inside the shape, so it holds fewer words than a square. At least ${SHAPE_MIN_SIZE[s.shape]} × ${SHAPE_MIN_SIZE[s.shape]}.` : 'A shape puts the letters inside its outline.'}
        error={shapeError.value ?? undefined}
      >
        <Select
          name="shape"
          value={s.shape ?? ''}
          options={[{ value: '', label: 'Square' }, ...SHAPE_IDS.map((id) => ({ value: id, label: SHAPE_NAMES[id] }))]}
          onChange={(event) => setShape(event.currentTarget.value)}
        />
      </Field>

      <Field id="wordsearch-size" label="Grid size" hint={note ?? undefined} disabled={lim === null}>
        <Range
          name="size"
          min={WORD_SEARCH_LIMITS.minSize}
          max={Math.max(WORD_SEARCH_LIMITS.minSize, maxSize)}
          value={Math.min(s.size, Math.max(WORD_SEARCH_LIMITS.minSize, maxSize))}
          unit={`× ${s.size}`}
          onValueChange={(size) => update({ size })}
        />
      </Field>

      <Field id="wordsearch-page" label="Page size">
        <Select name="page" value={s.pageSize} options={pageOptions.value} onChange={(event) => update({ pageSize: event.currentTarget.value })} />
      </Field>

      <Switch
        id="wordsearch-large-print"
        label="Large print"
        hint={`Our large-print standard: every letter and word at ${withUnit(LARGE_PRINT_MIN_FONT_PT, 'pt')} or larger, in Atkinson Hyperlegible.`}
        checked={s.largePrint}
        onChange={(event) => update({ largePrint: event.currentTarget.checked })}
      />
      <Switch
        id="wordsearch-answer-page"
        label="Answer page"
        hint="A second page with every word marked."
        checked={s.answerPage}
        onChange={(event) => update({ answerPage: event.currentTarget.checked })}
      />
      <Switch
        id="wordsearch-credit"
        label="Credit line"
        hint="A small “Made with” line at the foot of each page. Never required."
        checked={s.credit ?? creditDefault(s.pageSize)}
        onChange={(event) => update({ credit: event.currentTarget.checked })}
      />

      <SeedField
        id="wordsearch-seed"
        seed={s.seed}
        parse={parseSeed}
        onSeed={(seed) => update({ seed })}
        onValidity={(valid) => (seedInvalid.value = !valid)}
        onNewPuzzle={newPuzzle}
      />
    </div>
  );
}

export default patchIfLate(WordSearchSettings, moved);
