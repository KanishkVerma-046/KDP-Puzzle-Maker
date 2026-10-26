import { Field } from '@components/ui/Field';
import { NumberInput } from '@components/ui/NumberInput';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import { getTrim, INK_PAPERS, pageLimitsFor, PAPERBACK_TRIMS, type InkPaperId } from '@lib/kdp';
import type { Units } from '@lib/tools/book';
import type { BookState } from './book-state';

/*
 * The book settings fields shared by the KDP calculators. Each settings island places
 * them in its own order; ids are prefixed per tool (`<prefix>-pages`, …).
 */

interface FieldProps {
  state: BookState;
  prefix: string;
}

const paperOptions = INK_PAPERS.types.map((type) => ({ value: type.id, label: type.label }));
const trimOptions = PAPERBACK_TRIMS.trims.map((t) => ({ value: t.id, label: t.label }));
const unitOptions = [
  { value: 'in' as const, label: 'Inches' },
  { value: 'mm' as const, label: 'Millimetres' },
];

/** The current error for a field, once input has settled. */
function errorFor(state: BookState, field: 'pages' | 'paper'): string | undefined {
  const current = state.outcome.value;
  return state.settled.value && !current.ok && current.field === field ? current.message : undefined;
}

export function PagesField({ state, prefix }: FieldProps) {
  const limits = pageLimitsFor(getTrim(state.trim.value), state.paper.value);
  return (
    <Field
      id={`${prefix}-pages`}
      label="Page count"
      hint={limits ? `KDP allows ${limits.min} to ${limits.max} pages for this trim and paper.` : undefined}
      error={errorFor(state, 'pages')}
    >
      <NumberInput
        name="pages"
        value={state.pages.value}
        min={limits?.min}
        max={limits?.max}
        unit="pages"
        onInput={(event) => state.setPages(event.currentTarget.value)}
        onBlur={state.settle}
      />
    </Field>
  );
}

export function PaperField({ state, prefix, hint }: FieldProps & { hint?: string }) {
  return (
    <Field id={`${prefix}-paper`} label="Ink and paper" hint={hint} error={errorFor(state, 'paper')}>
      <Select
        name="paper"
        options={paperOptions}
        value={state.paper.value}
        onChange={(event) => state.setPaper(event.currentTarget.value as InkPaperId)}
      />
    </Field>
  );
}

export function TrimField({ state, prefix, hint }: FieldProps & { hint?: string }) {
  return (
    <Field id={`${prefix}-trim`} label="Trim size" hint={hint}>
      <Select
        name="trim"
        options={trimOptions}
        value={state.trim.value}
        onChange={(event) => state.setTrim(event.currentTarget.value)}
      />
    </Field>
  );
}

export function UnitsField({ state, prefix }: FieldProps) {
  return (
    <SegmentedControl<Units>
      name={`${prefix}-units`}
      legend="Units"
      options={unitOptions}
      value={state.units.value}
      onChange={state.setUnits}
      fullWidth
    />
  );
}
