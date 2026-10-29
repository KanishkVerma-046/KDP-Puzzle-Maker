import { Checkbox } from '@components/ui/Checkbox';
import { Field } from '@components/ui/Field';
import { NumberInput } from '@components/ui/NumberInput';
import { RadioGroup } from '@components/ui/RadioGroup';
import { Range } from '@components/ui/Range';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { Switch } from '@components/ui/Switch';
import { Textarea } from '@components/ui/Textarea';
import { TextInput } from '@components/ui/TextInput';
import {
  EDGE_MARGINS,
  formatLength,
  formatPages,
  getTrim,
  INTERIOR,
  PAPERBACK_TRIMS,
  pageLimitsFor,
} from '@lib/kdp';

/*
 * The style guide's form sections. They are .tsx, not .astro, because Field reaches
 * its control through Preact context: in an .astro file the children of a Preact
 * component render as separate slot HTML, outside that context. Rendered without a
 * client directive, these ship no JS. Every KDP number comes from @lib/kdp.
 */

export const commonTrimIds = ['8.5x11', '8x10', '6x9', '5x8'];
const trimOption = (id: string) => ({ value: id, label: getTrim(id).label });
const trims = [
  { label: 'Common sizes', options: commonTrimIds.map(trimOption) },
  {
    label: 'All KDP sizes',
    options: PAPERBACK_TRIMS.trims.filter((t) => !commonTrimIds.includes(t.id)).map((t) => trimOption(t.id)),
  },
];
const limits = pageLimitsFor(getTrim('6x9'), 'black-white')!;
const inches = (value: number) => formatLength(value, { decimals: 3 });

const difficulty = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
];

const paper = [
  { value: 'white', label: 'White', hint: 'Black and white interiors' },
  { value: 'cream', label: 'Cream', hint: 'Warmer, slightly thicker; spine is wider' },
  { value: 'color', label: 'Standard colour', hint: 'Not needed for puzzle books', disabled: true },
];

const grid = 'grid max-w-3xl gap-x-10 gap-y-6 md:grid-cols-2';

export function SettingsForm() {
  return (
    <div class={grid}>
      <Field id="sg-title" label="Puzzle title" hint="Printed above the grid.">
        <TextInput name="title" value="Animals of the forest" />
      </Field>
      <Field id="sg-trim" label="Trim size" required>
        <Select name="trim" options={trims} value="6x9" />
      </Field>
      <Field
        id="sg-pages"
        label="Page count"
        hint={`KDP allows ${limits.min} to ${formatPages(limits.max)} for ${getTrim('6x9').label} on white paper.`}
      >
        <NumberInput name="pages" value={120} min={limits.min} max={limits.max} step={2} unit="pages" />
      </Field>
      <Field id="sg-margin" label="Outside margin" hint={`At least ${inches(EDGE_MARGINS.noBleed)} without bleed.`}>
        <NumberInput
          name="margin"
          value={0.5}
          min={EDGE_MARGINS.noBleed}
          max={2}
          step={0.125}
          unit="in"
          unitLabel="inches"
        />
      </Field>
      <SegmentedControl name="sg-difficulty" legend="Difficulty" options={difficulty} defaultValue="medium" fullWidth />
      <Field id="sg-words" label="Words per puzzle">
        <Range name="words" min={6} max={30} defaultValue={16} unit="words" />
      </Field>
      <RadioGroup name="sg-paper" legend="Paper" options={paper} defaultValue="white" />
      <div class="flex flex-col gap-4">
        <Checkbox id="sg-solutions" label="Include solutions" hint="Adds an answer key at the back." checked />
        <Checkbox id="sg-numbers" label="Number the puzzles" />
        <Switch id="sg-answers" label="Show answers in preview" />
        <Switch
          id="sg-bleed"
          label="Print to the page edge (bleed)"
          hint={`Adds ${inches(INTERIOR.bleed)} on three sides.`}
          checked
        />
      </div>
      <Field id="sg-wordlist" label="Word list" hint="One word or phrase per line." class="md:col-span-2">
        <Textarea name="wordlist" value={'PUZZLE\nMAZE\nGRID\nSUDOKU\nBOOK\nPRINT'} showCount rows={6} />
      </Field>
    </div>
  );
}

export function ControlStates() {
  return (
    <div class={grid}>
      <Field id="st-title" label="Puzzle title" required error="Enter a title, or turn titles off.">
        <TextInput name="st-title" value="" />
      </Field>
      <Field id="st-pages" label="Page count" error={`Enter ${formatPages(limits.min)} or more; KDP won’t print fewer.`}>
        <NumberInput name="st-pages" value={12} min={limits.min} max={limits.max} step={2} unit="pages" />
      </Field>
      <Field id="st-trim" label="Trim size" hint="Pick a puzzle type first." disabled>
        <Select name="st-trim" options={trims} value="8.5x11" />
      </Field>
      <Field id="st-placeholder" label="Book subtitle">
        <TextInput name="st-placeholder" placeholder="100 large-print puzzles…" />
      </Field>
      <SegmentedControl
        name="st-per-page"
        legend="Puzzles per page"
        options={[
          { value: '1', label: '1' },
          { value: '2', label: '2' },
          { value: '4', label: '4', disabled: true },
        ]}
        required
        error="Choose how many puzzles go on a page."
        size="sm"
      />
      <SegmentedControl
        name="st-difficulty"
        legend="Difficulty"
        options={difficulty}
        defaultValue="easy"
        disabled
        hint="Set by the preset."
      />
      <RadioGroup name="st-paper" legend="Paper" options={paper.slice(0, 2)} required error="Choose a paper type." />
      <div class="flex flex-col gap-4">
        <Checkbox id="st-rights" label="I made or own every word list I paste here" error="Confirm this to continue." />
        <Checkbox id="st-off" label="Large print" disabled />
        <Checkbox id="st-off-on" label="Include solutions" disabled checked />
        <Switch id="st-switch-off" label="Show grid lines" disabled />
        <Switch id="st-switch-on" label="Show answers" disabled checked />
      </div>
      <Field id="st-range" label="Words per puzzle" disabled>
        <Range name="st-range" min={6} max={30} defaultValue={12} unit="words" />
      </Field>
      <Field id="st-list" label="Word list" disabled>
        <Textarea name="st-list" value={'CAT\nDOG'} showCount rows={3} />
      </Field>
    </div>
  );
}
