import { useEffect } from 'preact/hooks';
import { Field } from '@components/ui/Field';
import { NumberInput } from '@components/ui/NumberInput';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { getTrim, INK_PAPERS, pageLimitsFor, PAPERBACK_TRIMS, type InkPaperId } from '@lib/kdp';
import type { Units } from '@lib/tools/spine';
import {
  outcome,
  pages,
  paper,
  setPages,
  setPaper,
  settle,
  settled,
  setTrim,
  setUnits,
  startUrlSync,
  trim,
  units,
} from './state';

const paperOptions = INK_PAPERS.types.map((type) => ({ value: type.id, label: type.label }));
const trimOptions = PAPERBACK_TRIMS.trims.map((t) => ({ value: t.id, label: t.label }));
const unitOptions = [
  { value: 'in' as const, label: 'Inches' },
  { value: 'mm' as const, label: 'Millimetres' },
];

/** Spine calculator settings (island, settings slot). Shares state with SpineResult. */
export default function SpineSettings() {
  useEffect(startUrlSync, []);

  const current = outcome.value;
  const error = settled.value && !current.ok ? current : null;
  const limits = pageLimitsFor(getTrim(trim.value), paper.value);

  return (
    <div class="flex flex-col gap-5">
      <Field
        id="spine-pages"
        label="Page count"
        hint={limits ? `KDP allows ${limits.min} to ${limits.max} pages for this trim and paper.` : undefined}
        error={error?.field === 'pages' ? error.message : undefined}
      >
        <NumberInput
          name="pages"
          value={pages.value}
          min={limits?.min}
          max={limits?.max}
          unit="pages"
          onInput={(event) => setPages(event.currentTarget.value)}
          onBlur={settle}
        />
      </Field>
      <Field id="spine-paper" label="Ink and paper" error={error?.field === 'paper' ? error.message : undefined}>
        <Select
          name="paper"
          options={paperOptions}
          value={paper.value}
          onChange={(event) => setPaper(event.currentTarget.value as InkPaperId)}
        />
      </Field>
      <Field id="spine-trim" label="Trim size" hint="The trim doesn't change the spine; it sets KDP's page limits.">
        <Select name="trim" options={trimOptions} value={trim.value} onChange={(event) => setTrim(event.currentTarget.value)} />
      </Field>
      <SegmentedControl<Units>
        name="spine-units"
        legend="Units"
        options={unitOptions}
        value={units.value}
        onChange={setUnits}
        fullWidth
      />
    </div>
  );
}
