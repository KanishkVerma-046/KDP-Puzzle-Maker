import { patchIfLate } from '@components/generator/late-island';
import ErrorAnnouncer from '@components/generator/ErrorAnnouncer';
import { useEffect } from 'preact/hooks';
import SeedField from '@components/generator/SeedField';
import SkipToDownload from '@components/generator/SkipToDownload';
import { Field, FieldHint, FieldLabel } from '@components/ui/Field';
import { RadioGroup } from '@components/ui/RadioGroup';
import { Range } from '@components/ui/Range';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { TextInput } from '@components/ui/TextInput';
import { withUnit } from '@lib/kdp';
import { creditDefault } from '@lib/pdf/fit';
import type { MazeAlgorithm, MazeAudience, MazeDifficulty, MazeEndpoints } from '@lib/puzzles';
import { MIN_CIRCLE_RINGS } from '@lib/puzzles/maze/limits';
import { MAZE_MIN_CELL_IN } from '@lib/puzzles/maze/presets';
import { MAZE_SHAPE_MIN } from '@lib/puzzles/maze/shape';
import { SHAPE_IDS, SHAPE_NAMES } from '@lib/puzzles/wordsearch/shapes';
import { parseSeed } from '@lib/tools/generator';
import {
  ALGORITHM_LABELS,
  AUDIENCE_LABELS,
  endpointHint,
  endpointLabel,
  CELL_STYLE_OPTIONS,
  cellStyleHint,
  cellsWord,
  levelDescription,
  levelLabel,
  MAZE_ALGORITHMS,
  MAZE_AUDIENCES,
  MAZE_ENDPOINTS,
  MAZE_LEVELS,
  MAZE_LIMITS,
  PER_PAGE_COUNTS,
} from '@lib/tools/maze';
import {
  allowedPerPage,
  cellError,
  setCellStyle,
  limit,
  newMazes,
  pageOptions,
  perPageHint,
  setAudience,
  seedInvalid,
  setLevel,
  setPerPage,
  setShape,
  shapeError,
  settings,
  sizeHint,
  start,
  titleError,
  update,
  warm,
  moved,
} from './state';

const AUDIENCES = MAZE_AUDIENCES.map((value) => ({ value, label: AUDIENCE_LABELS[value].label }));
const ALGORITHMS = MAZE_ALGORITHMS.map((value) => ({ value, ...ALGORITHM_LABELS[value] }));

const AUDIENCE_HINT: Record<MazeAudience, string> = {
  kids: `Squares at least ${withUnit(MAZE_MIN_CELL_IN.kids, 'in')}, with large Start and Finish labels: room to draw the path in crayon.`,
  adults: `Squares from ${withUnit(MAZE_MIN_CELL_IN.adults, 'in')}, for denser mazes solved with a fine pen.`,
};

/**
 * Maze settings (island, settings slot): title, audience (sets the smallest square),
 * difficulty, size limited by the page, an Advanced section (algorithm and endpoints),
 * mazes per page, page size, answer page, credit and seed. The first interaction starts
 * loading the PDF code.
 */
function MazeSettings() {
  useEffect(() => start('settings'), []);
  const s = settings.value;
  const lim = limit.value;
  const allowed = allowedPerPage.value;
  const max = (n: number) => Math.max(MAZE_LIMITS.minSize, n);

  return (
    <div class="flex flex-col gap-5" onFocusIn={warm} onPointerDown={warm} data-early-input>
      <ErrorAnnouncer />
      <SkipToDownload id="maze" />
      <Field id="maze-title" label="Title" error={titleError.value ?? undefined}>
        <TextInput name="title" autoComplete="off" value={s.title} maxLength={MAZE_LIMITS.titleMax} onInput={(event) => update({ title: event.currentTarget.value })} />
      </Field>

      <SegmentedControl<MazeAudience>
        name="maze-audience"
        legend="For"
        options={AUDIENCES}
        value={s.audience}
        onChange={setAudience}
        hint={s.cellStyle ? AUDIENCE_HINT[s.audience].replace('Squares', s.cellStyle === 'circle' ? 'Paths' : 'Openings') : AUDIENCE_HINT[s.audience]}
        fullWidth
      />

      <RadioGroup<MazeDifficulty>
        name="maze-level"
        legend="Difficulty"
        hint="Sets the size, the kind of paths and where the Finish is."
        options={MAZE_LEVELS.map((value) => ({ value, label: levelLabel(value), hint: levelDescription(value, s.cellStyle) }))}
        value={s.difficulty}
        onChange={setLevel}
      />

      <Field id="maze-cells" label="Cell shape" hint={cellStyleHint(s.cellStyle, s.audience)} error={cellError.value ?? undefined}>
        <Select name="cells" value={s.cellStyle ?? ''} options={[...CELL_STYLE_OPTIONS]} onChange={(event) => setCellStyle(event.currentTarget.value)} />
      </Field>

      <Field
        id="maze-shape"
        label="Maze shape"
        hint={
          s.shape
            ? `The shape fills the squares across and down, so it needs at least ${MAZE_SHAPE_MIN[s.shape]} × ${MAZE_SHAPE_MIN[s.shape]}. Make them equal for an even ${s.shape}. Start and Finish are on its edge.`
            : 'A shape makes the walls follow its outline.'
        }
        error={shapeError.value ?? undefined}
      >
        <Select
          name="shape"
          value={s.shape ?? ''}
          options={[{ value: '', label: 'Rectangle' }, ...SHAPE_IDS.map((value) => ({ value, label: SHAPE_NAMES[value] }))]}
          onChange={(event) => setShape(event.currentTarget.value)}
        />
      </Field>

      <fieldset class="flex flex-col gap-3" disabled={lim === null}>
        <legend class="mb-1">
          <FieldLabel as="span" disabled={lim === null}>
            Size in {s.cellStyle === 'circle' ? 'rings' : cellsWord(s.cellStyle)}
          </FieldLabel>
        </legend>
        {s.cellStyle === 'circle' ? (
          <Field id="maze-rings" label="Rings">
            <Range
              name="rings"
              min={MIN_CIRCLE_RINGS}
              max={Math.max(lim?.rows ?? s.rings!, s.rings!)}
              value={s.rings!}
              unit="rings"
              aria-describedby="maze-size-hint"
              onValueChange={(rings) => update({ rings })}
            />
          </Field>
        ) : (
          <>
            <Field id="maze-cols" label="Across">
              <Range
                name="cols"
                min={MAZE_LIMITS.minSize}
                max={Math.max(max(lim?.cols ?? s.cols), s.cols)}
                value={s.cols}
                unit="across"
                aria-describedby="maze-size-hint"
                onValueChange={(cols) => update({ cols })}
              />
            </Field>
            <Field id="maze-rows" label="Down">
              <Range
                name="rows"
                min={MAZE_LIMITS.minSize}
                max={Math.max(max(lim?.rows ?? s.rows), s.rows)}
                value={s.rows}
                unit="down"
                aria-describedby="maze-size-hint"
                onValueChange={(rows) => update({ rows })}
              />
            </Field>
          </>
        )}
        {sizeHint.value && <FieldHint id="maze-size-hint">{sizeHint.value}</FieldHint>}
      </fieldset>

      <details class="group rounded-sm border border-border">
        <summary class="cursor-pointer rounded-sm px-3 py-2 text-label-sm text-ink focus-visible:focus-ring">Advanced: paths and Finish</summary>
        <div class="flex flex-col gap-5 border-t border-border px-3 py-4">
          <RadioGroup<MazeAlgorithm>
            name="maze-algorithm"
            legend="Paths"
            options={ALGORITHMS}
            value={s.algorithm}
            onChange={(algorithm) => update({ algorithm })}
          />
          <RadioGroup<MazeEndpoints>
            name="maze-endpoints"
            legend="Start and Finish"
            options={MAZE_ENDPOINTS.map((value) => ({ value, label: endpointLabel(value, s.cellStyle), hint: endpointHint(value, s.shape, s.cellStyle) }))}
            value={s.endpoints}
            onChange={(endpoints) => update({ endpoints })}
          />
        </div>
      </details>

      <SegmentedControl<string>
        name="maze-per-page"
        legend="Mazes per page"
        options={PER_PAGE_COUNTS.map((n) => ({ value: String(n), label: String(n), disabled: !allowed.includes(n) }))}
        value={String(s.perPage)}
        onChange={(value) => setPerPage(Number(value) as (typeof PER_PAGE_COUNTS)[number])}
        hint={perPageHint.value ?? 'Several per page make an activity sheet. All share one size; each maze is different.'}
        fullWidth
      />

      <Field id="maze-page" label="Page size">
        <Select name="page" value={s.pageSize} options={pageOptions.value} onChange={(event) => update({ pageSize: event.currentTarget.value })} />
      </Field>

      <Switch
        id="maze-answer-page"
        label="Answer page"
        hint="A second page with each solution drawn in grey."
        checked={s.answerPage}
        onChange={(event) => update({ answerPage: event.currentTarget.checked })}
      />
      <Switch
        id="maze-credit"
        label="Credit line"
        hint="A small “Made with” line at the foot of each page. Never required."
        checked={s.credit ?? creditDefault(s.pageSize)}
        onChange={(event) => update({ credit: event.currentTarget.checked })}
      />

      <SeedField
        id="maze-seed"
        seed={s.seed}
        parse={parseSeed}
        onSeed={(seed) => update({ seed })}
        onValidity={(valid) => (seedInvalid.value = !valid)}
        onNewPuzzle={newMazes}
        newLabel="New mazes"
        hint="The same settings and seed always make the same mazes."
      />
    </div>
  );
}

export default patchIfLate(MazeSettings, moved);
