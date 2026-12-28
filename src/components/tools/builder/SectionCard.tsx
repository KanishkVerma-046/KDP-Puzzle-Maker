import { MIN_CIRCLE_RINGS } from '@lib/puzzles/maze/limits';
import { Button } from '@components/ui/Button';
import { Checkbox } from '@components/ui/Checkbox';
import { Field, FieldError, FieldHint, FieldLabel } from '@components/ui/Field';
import { IconButton } from '@components/ui/IconButton';
import { RadioGroup } from '@components/ui/RadioGroup';
import { Range } from '@components/ui/Range';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { TextInput } from '@components/ui/TextInput';
import { WORD_SEARCH_ANSWER_STYLES, type WordSearchAnswerStyle } from '@lib/pdf/fit';
import { CLUE_MAX } from '@lib/clues';
import { CROSSWORD_LIMITS } from '@lib/puzzles/crossword/limits';
import { parseEntries, shareNote } from '@lib/tools/crossword';
import type { SectionLimits } from '@lib/book/limits';
import { PUZZLES_PER_PAGE, type PuzzlesPerPage } from '@lib/book/plan';
import { messageRoom } from '@lib/book/sections';
import { BOOK_LIMITS, bookSizePhrase, type CrosswordSectionSpec, type FillinSectionSpec, type MazeSectionSpec, type ScrambleSectionSpec, type SectionSpec, type SudokuSectionSpec, type WordSearchSectionSpec, type WordSource } from '@lib/book/spec';
import type { MazeAudience, MazeDifficulty, SudokuGridSize, WordSearchDifficulty } from '@lib/puzzles';
import { FILLIN_SIZES, FILLIN_SPECS, type FillinSize } from '@lib/puzzles/fillin/limits';
import { MAZE_SHAPE_MIN } from '@lib/puzzles/maze/shape';
import { gridName } from '@lib/tools/fillin';
import { SUDOKU_GRID_SIZES } from '@lib/puzzles/sudoku/bands';
import { MAX_GRID_SIZE, MIN_GRID_SIZE } from '@lib/puzzles/wordsearch/limits';
import { SHAPE_IDS, SHAPE_MIN_SIZE, SHAPE_NAMES } from '@lib/puzzles/wordsearch/shapes';
import { CUSTOM_MIX, customMixLabel, sectionId, sectionSummary, sudokuChoiceId, sudokuChoicesFor, sudokuCountMax, sudokuDifficultyForSize, scrambleWordsHint } from '@lib/tools/builder';
import { ALGORITHM_LABELS, AUDIENCE_LABELS, endpointHint, MAZE_ALGORITHMS, MAZE_AUDIENCES, MAZE_ENDPOINTS, MAZE_LEVELS, MAZE_LIMITS, CELL_STYLE_OPTIONS, cellStyleHint, cellsWord, levelDescription, endpointLabel } from '@lib/tools/maze';
import { WordListField } from './fields';
import { WholeNumberField } from './fields';
import { previousWords, state } from './state';

const TYPE_NAMES = { wordsearch: 'Word search', sudoku: 'Sudoku', maze: 'Maze', scramble: 'Word scramble', fillin: 'Number fill-in', crossword: 'Crossword' } as const;
const LEVELS3 = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
] as const;
const ANSWER_STYLE_LABELS: Record<WordSearchAnswerStyle, string> = { line: 'Lines', capsule: 'Capsules' };

interface CardProps {
  section: SectionSpec;
  index: number;
  count: number;
  limits: SectionLimits | undefined;
}

/** One section of the book: its type, count and settings, with move, remove and new puzzles. */
export function SectionCard({ section, index, count, limits }: CardProps) {
  const id = section.id;
  const n = index + 1;
  const heading = `Section ${n}: ${TYPE_NAMES[section.type]}`;
  const set = (patch: Partial<SectionSpec>) => state.updateSection(id, patch);
  const spec = state.spec.value;
  const cardError = state.fieldError(sectionId(id));
  const where = bookSizePhrase(spec);
  const allowed = limits?.perPage ?? [...PUZZLES_PER_PAGE];
  const most = allowed.at(-1);

  return (
    <li class="flex flex-col gap-5 rounded-md border border-border bg-surface p-4 sm:p-5" aria-labelledby={sectionId(id)}>
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="min-w-0">
          <h3 id={sectionId(id)} tabIndex={-1} class="rounded-sm text-body-lg font-semibold text-ink focus-visible:focus-ring">
            {heading}
          </h3>
          <p class="mt-1 text-body-md text-body">{sectionSummary(section)}</p>
        </div>
        <div class="flex gap-2">
          <IconButton id={sectionId(id, 'up')} icon="arrowUp" variant="secondary" size="sm" aria-label={`Move section ${n} up`} disabled={index === 0} onClick={() => state.moveSection(id, -1)} />
          <IconButton id={sectionId(id, 'down')} icon="arrowDown" variant="secondary" size="sm" aria-label={`Move section ${n} down`} disabled={index === count - 1} onClick={() => state.moveSection(id, 1)} />
          <IconButton id={sectionId(id, 'remove')} icon="trash" variant="secondary" size="sm" aria-label={`Remove section ${n}`} disabled={count === 1} onClick={() => state.removeSection(id)} />
        </div>
      </div>
      {cardError && <FieldError id={`${sectionId(id)}-error`}>{cardError}</FieldError>}

      <div role="group" aria-labelledby={sectionId(id)} class="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <WholeNumberField
          id={sectionId(id, 'count')}
          label="Puzzles"
          where={`Section ${n}`}
          onInvalid={state.setInvalid}
          unit="puzzles"
          value={section.count}
          min={1}
          max={section.type === 'sudoku' ? sudokuCountMax(section.size) : BOOK_LIMITS.puzzlesPerSection}
          {...(section.type === 'sudoku' &&
            section.size === 4 && { hint: `Up to ${BOOK_LIMITS.fourByFourPuzzles}: one for each different 4 × 4 grid, so no two puzzles share a solution.` })}
          error={state.fieldError(sectionId(id, 'count'))}
          onCommit={(value) => set({ count: value })}
        />
        <SegmentedControl
          name={sectionId(id, 'perPage')}
          legend="Puzzles per page"
          options={PUZZLES_PER_PAGE.map((p) => ({ value: String(p), label: String(p), disabled: !allowed.includes(p) && p !== section.perPage }))}
          value={String(section.perPage)}
          onChange={(value) => set({ perPage: Number(value) as PuzzlesPerPage })}
          hint={most !== undefined && most < 4 ? `More than ${most} a page doesn’t fit ${where}.` : undefined}
          error={state.fieldError(sectionId(id, 'perPage'))}
          fullWidth
        />
        <Field id={sectionId(id, 'title')} label="Section name" hint={spec.dividerPages ? 'Heads its title page, and names its puzzles with per-section numbering (“Sudoku 12”).' : 'Names its puzzles with per-section numbering (“Sudoku 12”).'} error={state.fieldError(sectionId(id, 'title'))}>
          <TextInput name={sectionId(id, 'title')} autoComplete="off" value={section.title} maxLength={BOOK_LIMITS.sectionTitle} onInput={(event) => set({ title: event.currentTarget.value })} />
        </Field>
        {spec.dividerPages && (
          <Field id={sectionId(id, 'dividerLine')} label="Line on the title page" hint="Optional. Printed under the section name." error={state.fieldError(sectionId(id, 'dividerLine'))}>
            <TextInput
              name={sectionId(id, 'dividerLine')}
              autoComplete="off"
              value={section.dividerLine ?? ''}
              maxLength={BOOK_LIMITS.dividerLine}
              onInput={(event) => state.setDividerLine(id, event.currentTarget.value)}
            />
          </Field>
        )}
        {section.type === 'wordsearch' && <WordSearchFields index={index} section={section} limits={limits} where={where} />}
        {section.type === 'sudoku' && <SudokuFields section={section} />}
        {section.type === 'maze' && <MazeFields section={section} limits={limits} where={where} />}
        {section.type === 'fillin' && <FillinFields section={section} limits={limits} where={where} />}
        {section.type === 'crossword' && <CrosswordFields index={index} section={section} />}
        {section.type === 'scramble' && <ScrambleFields index={index} section={section} limits={limits} where={where} />}
      </div>

      <div class="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4">
        <Button id={sectionId(id, 'reroll')} variant="secondary" size="sm" leadingIcon="refresh" onClick={() => state.rerollSection(id)}>
          New puzzles for this section
        </Button>
        <p class="text-body-sm text-mute">Same settings, different puzzles. The other sections keep theirs.</p>
      </div>
    </li>
  );
}

function WordSearchFields({ index, section, limits, where }: { index: number; section: WordSearchSectionSpec; limits: SectionLimits | undefined; where: string }) {
  const id = section.id;
  const set = (patch: Partial<WordSearchSectionSpec>) => state.updateSection(id, patch);
  const maxGrid = limits ? limits.maxGrid : MAX_GRID_SIZE;

  const messagesId = sectionId(id, 'messages');
  const room = messageRoom(section, state.lists.value);

  return (
    <>
      <WordSourceFields section={section} />
      <div class="flex flex-col gap-4 sm:col-span-2 lg:col-span-3">
        <Checkbox
          id={sectionId(id, 'clueMode')}
          label="Print clues instead of the word list"
          checked={section.words.source === 'custom' && section.clues !== undefined}
          disabled={section.words.source !== 'custom'}
          hint={
            section.words.source === 'custom'
              ? 'Puzzle pages print your clues; the solutions print each clue with its word.'
              : 'For your own list only: the ready theme lists have no clues. Choose “Your own list” to use it.'
          }
          onChange={(event) => state.setClueMode(id, event.currentTarget.checked)}
        />
        {section.words.source === 'custom' && section.clues !== undefined && (
          <WordListField
            id={sectionId(id, 'clues')}
            label="Clues"
            words={section.clues}
            hint={`One line for each word, as word: clue. Up to ${CLUE_MAX} characters a clue. A puzzle prints the clues of its words, numbered, in the order of your list.`}
            error={state.fieldError(sectionId(id, 'clues'))}
            onWords={(lines) => state.setClues(id, lines)}
          />
        )}
      </div>
      <WholeNumberField
        id={sectionId(id, 'wordsPerPuzzle')}
        label="Words per puzzle"
        where={`Section ${index + 1}`}
        onInvalid={state.setInvalid}
        unit="words"
        value={section.wordsPerPuzzle}
        min={BOOK_LIMITS.words.min}
        max={BOOK_LIMITS.words.max}
        hint={section.shape && section.words.source === 'themes' ? 'In a shape, a puzzle takes fewer of the theme’s words when they don’t all fit.' : undefined}
        error={state.fieldError(sectionId(id, 'wordsPerPuzzle'))}
        onCommit={(value) => set({ wordsPerPuzzle: value })}
      />
      <Field
        id={sectionId(id, 'shape')}
        label="Grid shape"
        hint={section.shape ? `Letters only inside the shape, so it holds fewer words than a square. At least ${SHAPE_MIN_SIZE[section.shape]} × ${SHAPE_MIN_SIZE[section.shape]}.` : 'A shape puts the letters inside its outline.'}
        error={state.fieldError(sectionId(id, 'shape'))}
      >
        <Select
          name={sectionId(id, 'shape')}
          value={section.shape ?? ''}
          options={[{ value: '', label: 'Square' }, ...SHAPE_IDS.map((value) => ({ value, label: SHAPE_NAMES[value] }))]}
          onChange={(event) => state.setShape(id, event.currentTarget.value)}
        />
      </Field>
      <Field
        id={sectionId(id, 'gridSize')}
        label="Grid size"
        hint={maxGrid === null ? `No grid fits ${where} at ${section.perPage} a page.` : maxGrid < MAX_GRID_SIZE ? `Up to ${maxGrid} × ${maxGrid} fits ${where} at ${section.perPage} a page.` : undefined}
        error={state.fieldError(sectionId(id, 'gridSize'))}
        disabled={maxGrid === null}
      >
        <Range
          name={sectionId(id, 'gridSize')}
          min={MIN_GRID_SIZE}
          max={Math.max(maxGrid ?? MIN_GRID_SIZE, section.gridSize)}
          value={section.gridSize}
          unit={`× ${section.gridSize}`}
          onValueChange={(gridSize) => set({ gridSize })}
        />
      </Field>
      <SegmentedControl<WordSearchDifficulty>
        name={sectionId(id, 'difficulty')}
        legend="Difficulty"
        options={[...LEVELS3]}
        value={section.difficulty}
        onChange={(difficulty) => set({ difficulty })}
        hint="Sets the directions words run in and the filler letters."
        fullWidth
      />
      <SegmentedControl<WordSearchAnswerStyle>
        name={sectionId(id, 'answerStyle')}
        legend="Answers marked with"
        options={WORD_SEARCH_ANSWER_STYLES.map((value) => ({ value, label: ANSWER_STYLE_LABELS[value] }))}
        value={section.answerStyle}
        onChange={(answerStyle) => set({ answerStyle })}
        fullWidth
      />
      <div class="sm:col-span-2 lg:col-span-3">
        <WordListField
          id={messagesId}
          label="Hidden messages (optional)"
          rows={3}
          words={section.messages ?? []}
          hint={`Each puzzle’s unused cells spell one. One message per line, used in turn: one line gives every puzzle the same one.${room === null ? '' : ` Every puzzle here has room for ${room} letters.`}`}
          error={state.fieldError(messagesId)}
          onWords={(lines) => state.setMessages(id, lines)}
        />
      </div>
    </>
  );
}

/** A word puzzle's words: ready theme lists, or the seller's own. */
function WordSourceFields({ section }: { section: WordSearchSectionSpec | ScrambleSectionSpec }) {
  const id = section.id;
  const set = (words: WordSource) => state.updateSection(id, { words } as Partial<SectionSpec>);
  const themes = state.themeList.value;
  const chosen = section.words.source === 'themes' ? section.words.themes : [];
  const wordsId = sectionId(id, 'words');
  const wordsError = state.fieldError(wordsId);

  const setSource = (source: 'themes' | 'custom') => {
    if (source === section.words.source) return;
    const saved = previousWords.get(id) ?? {};
    previousWords.set(id, { ...saved, [section.words.source]: section.words });
    set(saved[source] ?? (source === 'themes' ? { source, themes: [themes[0]?.id ?? 'animals'] } : { source, list: [] }));
  };
  const toggleTheme = (theme: string, on: boolean) => {
    const next = on ? themes.map((t) => t.id).filter((t) => t === theme || chosen.includes(t)) : chosen.filter((t) => t !== theme);
    if (next.length > 0) set({ source: 'themes', themes: next });
  };

  return (
    <>
      <SegmentedControl
        name={sectionId(id, 'wordsSource')}
        legend="Words from"
        options={[
          { value: 'themes', label: 'Theme lists' },
          { value: 'custom', label: 'Your own list' },
        ]}
        value={section.words.source}
        onChange={setSource}
        fullWidth
      />
      <div class="sm:col-span-2 lg:col-span-3">
        {section.words.source === 'themes' ? (
          <fieldset id={wordsId} aria-describedby={`${wordsId}-hint${wordsError ? ` ${wordsId}-error` : ''}`} class="min-w-0">
            <legend class="mb-1.5">
              <FieldLabel as="span">Theme lists</FieldLabel>
            </legend>
            <FieldHint id={`${wordsId}-hint`}>Puzzles take the lists in turn and are titled after them. {chosen.length} chosen.</FieldHint>
            <div class="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
              {themes.map((t) => (
                <Checkbox
                  key={t.id}
                  id={`${wordsId}-${t.id}`}
                  label={`${t.title} (${t.count} words)`}
                  checked={chosen.includes(t.id)}
                  disabled={chosen.length === 1 && chosen.includes(t.id)}
                  onChange={(event) => toggleTheme(t.id, event.currentTarget.checked)}
                />
              ))}
            </div>
            {wordsError && (
              <div class="mt-2">
                <FieldError id={`${wordsId}-error`}>{wordsError}</FieldError>
              </div>
            )}
          </fieldset>
        ) : (
          <WordListField
            id={wordsId}
            words={section.words.list}
            hint={`One word or phrase per line, up to ${BOOK_LIMITS.customWords}. Each puzzle picks its words from this list.`}
            error={wordsError}
            onWords={(list) => set({ source: 'custom', list })}
          />
        )}
      </div>
    </>
  );
}

const HINT_OPTIONS: readonly { value: ScrambleSectionSpec['hint']; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'letter', label: 'First letter' },
  { value: 'clue', label: 'Your clue' },
];

function ScrambleFields({ index, section, limits, where }: { index: number; section: ScrambleSectionSpec; limits: SectionLimits | undefined; where: string }) {
  const id = section.id;
  const set = (patch: Partial<ScrambleSectionSpec>) => state.updateSection(id, patch);
  const { min, max } = BOOK_LIMITS.scrambleWords;
  const most = limits ? limits.maxWords : max;
  const custom = section.words.source === 'custom';
  return (
    <>
      <WordSourceFields section={section} />
      <WholeNumberField
        id={sectionId(id, 'wordsPerPuzzle')}
        label="Words per puzzle"
        where={`Section ${index + 1}`}
        onInvalid={state.setInvalid}
        unit="words"
        value={section.wordsPerPuzzle}
        min={min}
        max={max}
        hint={scrambleWordsHint(section, most, where)}
        error={state.fieldError(sectionId(id, 'wordsPerPuzzle'))}
        onCommit={(value) => set({ wordsPerPuzzle: value })}
      />
      <SegmentedControl<ScrambleSectionSpec['hint']>
        name={sectionId(id, 'hint')}
        legend="Hint under each word"
        options={HINT_OPTIONS.map((o) => ({ ...o, disabled: o.value === 'clue' && !custom && section.hint !== 'clue' }))}
        value={section.hint}
        onChange={(hint) => state.setScrambleHint(id, hint)}
        hint={custom ? undefined : 'Clues are for your own list only: the ready theme lists have none.'}
        error={state.fieldError(sectionId(id, 'hint'))}
        fullWidth
      />
      <Checkbox id={sectionId(id, 'answerLines')} label="Answer lines" hint="A line to write each word on." checked={section.answerLines} onChange={(event) => set({ answerLines: event.currentTarget.checked })} />
      {custom && section.hint === 'clue' && (
        <div class="sm:col-span-2 lg:col-span-3">
          <WordListField
            id={sectionId(id, 'clues')}
            label="Clues"
            words={section.clues ?? []}
            hint={`One line for each word, as word: clue. Up to ${CLUE_MAX} characters a clue.`}
            error={state.fieldError(sectionId(id, 'clues'))}
            onWords={(lines) => state.setClues(id, lines)}
          />
        </div>
      )}
    </>
  );
}

function CrosswordFields({ index, section }: { index: number; section: CrosswordSectionSpec }) {
  const id = section.id;
  const set = (patch: Partial<CrosswordSectionSpec>) => state.updateSection(id, patch);
  const listed = parseEntries(section.entries.join('\n')).length;
  const unplaced = state.issues.value.find((i) => i.code === 'crossword-unplaced' && i.section === index);
  const { minWords, maxWords } = CROSSWORD_LIMITS;
  return (
    <>
      <WholeNumberField
        id={sectionId(id, 'wordsPerPuzzle')}
        label="Words per puzzle"
        where={`Section ${index + 1}`}
        onInvalid={state.setInvalid}
        unit="words"
        value={section.wordsPerPuzzle}
        min={minWords}
        max={maxWords}
        hint={(listed >= minWords && shareNote(listed, { words: section.wordsPerPuzzle, puzzles: section.count })) || 'Each puzzle uses all of your words.'}
        error={state.fieldError(sectionId(id, 'wordsPerPuzzle'))}
        onCommit={(value) => set({ wordsPerPuzzle: value })}
      />
      <div class="flex flex-col items-start gap-2 sm:col-span-2 lg:col-span-3">
        <div class="w-full">
          <WordListField
            id={sectionId(id, 'entries')}
            label="Words and clues"
            words={section.entries}
            hint={`One line each, as word, clue. The sample list is here to replace with yours. Words are dealt to the puzzles by the book’s seed, each once before any comes again.`}
            error={state.fieldError(sectionId(id, 'entries'))}
            onWords={(entries) => set({ entries })}
          />
        </div>
        {unplaced?.words && (
          <Button variant="secondary" size="sm" onClick={() => state.leaveOut(id, unplaced.words!)}>
            Leave them out
          </Button>
        )}
      </div>
    </>
  );
}

function FillinFields({ section, limits, where }: { section: FillinSectionSpec; limits: SectionLimits | undefined; where: string }) {
  const id = section.id;
  const sizes = limits?.fillinSizes ?? [...FILLIN_SIZES];
  const largest = sizes.at(-1);
  return (
    <Field
      id={sectionId(id, 'size')}
      label="Grid size"
      hint={
        largest === undefined
          ? `No grid fits ${where} at ${section.perPage} a page.`
          : largest < FILLIN_SIZES.at(-1)!
            ? `Up to ${gridName(largest)} fits ${where} at ${section.perPage} a page.`
            : 'A larger grid has more numbers to place.'
      }
      error={state.fieldError(sectionId(id, 'size'))}
    >
      <Select
        name={sectionId(id, 'size')}
        value={String(section.size)}
        options={FILLIN_SIZES.map((size) => ({
          value: String(size),
          label: `${gridName(size)} (${FILLIN_SPECS[size].minNumbers} to ${FILLIN_SPECS[size].maxNumbers} numbers)`,
          disabled: size !== section.size && !sizes.includes(size),
        }))}
        onChange={(event) => state.updateSection(id, { size: Number(event.currentTarget.value) as FillinSize })}
      />
    </Field>
  );
}

function SudokuFields({ section }: { section: SudokuSectionSpec }) {
  const id = section.id;
  const set = (patch: Partial<SudokuSectionSpec>) => state.updateSection(id, patch);
  const choice = sudokuChoiceId(section.difficulty);
  const custom = choice === CUSTOM_MIX && typeof section.difficulty !== 'string' ? [{ value: CUSTOM_MIX, label: customMixLabel(section.difficulty) }] : [];
  const { levels, mixes } = sudokuChoicesFor(section.size);
  const choose = (value: string) => {
    const found = [...levels, ...mixes].find((c) => c.id === value);
    if (found) set({ difficulty: found.difficulty });
  };
  const resize = (size: SudokuGridSize) => set({ size, difficulty: sudokuDifficultyForSize(section.difficulty, size), ...(size === 4 && section.count > sudokuCountMax(4) && { count: sudokuCountMax(4) }) });
  return (
    <>
      <SegmentedControl<string>
        name={sectionId(id, 'size')}
        legend="Grid size"
        options={SUDOKU_GRID_SIZES.map((size) => ({ value: String(size), label: `${size} × ${size}` }))}
        value={String(section.size)}
        onChange={(value) => resize(Number(value) as SudokuGridSize)}
        hint={section.size === 9 ? '6 × 6 and 4 × 4 are smaller grids for kids, in easy and medium.' : `Digits 1 to ${section.size}, easy and medium only.`}
        error={state.fieldError(sectionId(id, 'size'))}
        fullWidth
      />
      <Field id={sectionId(id, 'difficulty')} label="Difficulty" hint="One level, or a mix spread through the section." error={state.fieldError(sectionId(id, 'difficulty'))}>
        <Select
          name={sectionId(id, 'difficulty')}
          value={choice}
          options={[
            { label: 'One level', options: levels.map((c) => ({ value: c.id, label: c.label })) },
            { label: 'A mix', options: [...mixes.map((c) => ({ value: c.id, label: c.label })), ...custom] },
          ]}
          onChange={(event) => choose(event.currentTarget.value)}
        />
      </Field>
      <SegmentedControl<SudokuSectionSpec['order']>
        name={sectionId(id, 'order')}
        legend="Order"
        options={[
          { value: 'as-generated', label: 'Mixed' },
          { value: 'easiest-first', label: 'Easiest first' },
        ]}
        value={section.order}
        onChange={(order) => set({ order })}
        hint="Easiest first sorts the section by how hard each puzzle rates."
        fullWidth
      />
    </>
  );
}

function MazeFields({ section, limits, where }: { section: MazeSectionSpec; limits: SectionLimits | undefined; where: string }) {
  const id = section.id;
  const set = (patch: Partial<MazeSectionSpec>) => state.updateSection(id, patch);
  const max = limits ? limits.maxMaze : { cols: 100, rows: 100 };
  const min = MAZE_LIMITS.minSize;
  /** A level or audience brings its preset's paths, Finish and size (within what then fits). */
  const level = (audience: MazeAudience, difficulty: MazeDifficulty) => state.setMazeLevel(id, audience, difficulty);
  const shapeHint = section.shape
    ? `Needs at least ${MAZE_SHAPE_MIN[section.shape]} × ${MAZE_SHAPE_MIN[section.shape]} squares, neither side more than one and a half times the other. Start and Finish are on its edge.`
    : 'A shape makes the walls follow its outline.';
  const cells = cellsWord(section.cellStyle);
  const circle = section.cellStyle === 'circle';
  const sizeHint =
    max === null
      ? `No maze fits ${where} at ${section.perPage} a page.`
      : `Up to ${circle ? `${max.rows} rings` : `${max.cols} × ${max.rows} ${cells}`} fits ${where} at ${section.perPage} a page.`;
  return (
    <>
      <SegmentedControl<MazeAudience>
        name={sectionId(id, 'audience')}
        legend="For"
        options={MAZE_AUDIENCES.map((value) => ({ value, label: AUDIENCE_LABELS[value].label }))}
        value={section.audience}
        onChange={(audience) => level(audience, section.difficulty)}
        hint={`Kids’ mazes keep their ${circle ? 'paths wider' : `${section.cellStyle ? 'cells' : 'squares'} larger`}.`}
        fullWidth
      />
      <SegmentedControl<MazeDifficulty>
        name={sectionId(id, 'difficulty')}
        legend="Level"
        options={MAZE_LEVELS.map((value) => ({ value, label: LEVELS3.find((l) => l.value === value)!.label }))}
        value={section.difficulty}
        onChange={(difficulty) => level(section.audience, difficulty)}
        hint={levelDescription(section.difficulty, section.cellStyle)}
        fullWidth
      />
      <Field id={sectionId(id, 'cellStyle')} label="Cell shape" hint={cellStyleHint(section.cellStyle, section.audience)} error={state.fieldError(sectionId(id, 'cellStyle'))}>
        <Select name={sectionId(id, 'cellStyle')} value={section.cellStyle ?? ''} options={[...CELL_STYLE_OPTIONS]} onChange={(event) => state.setCellStyle(id, event.currentTarget.value)} />
      </Field>
      <Field id={sectionId(id, 'shape')} label="Maze shape" hint={shapeHint} error={state.fieldError(sectionId(id, 'shape'))}>
        <Select
          name={sectionId(id, 'shape')}
          value={section.shape ?? ''}
          options={[{ value: '', label: 'Rectangle' }, ...SHAPE_IDS.map((value) => ({ value, label: SHAPE_NAMES[value] }))]}
          onChange={(event) => state.setShape(id, event.currentTarget.value)}
        />
      </Field>
      <fieldset id={sectionId(id, 'size')} class="min-w-0 sm:col-span-2 lg:col-span-1" aria-describedby={`${sectionId(id, 'size')}-hint`}>
        <legend class="mb-1.5">
          <FieldLabel as="span">Size</FieldLabel>
        </legend>
        <FieldHint id={`${sectionId(id, 'size')}-hint`}>{sizeHint}</FieldHint>
        <div class="mt-3 grid gap-4">
          {circle ? (
            <Field id={sectionId(id, 'rings')} label="Rings" disabled={max === null}>
              <Range name={sectionId(id, 'rings')} min={MIN_CIRCLE_RINGS} max={Math.max(max?.rows ?? MIN_CIRCLE_RINGS, section.rings!)} value={section.rings!} unit="rings" onValueChange={(rings) => set({ rings })} />
            </Field>
          ) : (
            <>
              <Field id={sectionId(id, 'cols')} label="Across" disabled={max === null}>
                <Range name={sectionId(id, 'cols')} min={min} max={Math.max(max?.cols ?? min, section.size.cols)} value={section.size.cols} unit={cells} onValueChange={(cols) => set({ size: { ...section.size, cols } })} />
              </Field>
              <Field id={sectionId(id, 'rows')} label="Down" disabled={max === null}>
                <Range name={sectionId(id, 'rows')} min={min} max={Math.max(max?.rows ?? min, section.size.rows)} value={section.size.rows} unit={cells} onValueChange={(rows) => set({ size: { ...section.size, rows } })} />
              </Field>
            </>
          )}
        </div>
        {state.fieldError(sectionId(id, 'size')) && (
          <div class="mt-2">
            <FieldError id={`${sectionId(id, 'size')}-error`}>{state.fieldError(sectionId(id, 'size'))}</FieldError>
          </div>
        )}
      </fieldset>
      <details class="rounded-sm border border-border sm:col-span-2 lg:col-span-3">
        <summary class="cursor-pointer rounded-sm px-3 py-2 text-label-sm text-ink focus-visible:focus-ring">Advanced: paths and Finish</summary>
        <div class="grid gap-5 border-t border-border px-3 py-4 sm:grid-cols-2">
          <RadioGroup
            name={sectionId(id, 'algorithm')}
            legend="Paths"
            options={MAZE_ALGORITHMS.map((value) => ({ value, label: ALGORITHM_LABELS[value].label, hint: ALGORITHM_LABELS[value].hint }))}
            value={section.algorithm}
            onChange={(algorithm) => set({ algorithm })}
          />
          <RadioGroup
            name={sectionId(id, 'endpoints')}
            legend="Start and Finish"
            options={MAZE_ENDPOINTS.map((value) => ({ value, label: endpointLabel(value, section.cellStyle), hint: endpointHint(value, section.shape, section.cellStyle) }))}
            value={section.endpoints}
            onChange={(endpoints) => set({ endpoints })}
          />
        </div>
      </details>
    </>
  );
}
