import { Field } from '@components/ui/Field';
import { NumberInput } from '@components/ui/NumberInput';
import { SegmentedControl } from '@components/ui/SegmentedControl';
import { Select } from '@components/ui/Select';
import type { ReadonlySignal } from '@preact/signals';
import { formatPages, getTrim, INK_PAPERS, pageLimitsFor, PAPERBACK_TRIMS, type InkPaperId, type PageLimits } from '@lib/kdp';
import type { Units } from '@lib/tools/book';
import type { BookState } from './book-state';
import type { CalculatorOutcome } from './calculator-state';

/*
 * The book settings fields shared by the KDP calculators. Each settings island places
 * them in its own order; ids are prefixed per tool (`<prefix>-pages`, …). The trim,
 * page count and units fields take only the signals they use, so calculators without
 * a paper setting (margins) can use them too.
 */

interface FieldProps {
  state: BookState;
  prefix: string;
}

interface ErrorState {
  outcome: ReadonlySignal<CalculatorOutcome>;
  settled: ReadonlySignal<boolean>;
}

export interface PageCountState extends ErrorState {
  pages: ReadonlySignal<string>;
  setPages: (value: string) => void;
  settle: () => void;
}

const paperOptions = INK_PAPERS.types.map((type) => ({ value: type.id, label: type.label }));
const trimOptions = PAPERBACK_TRIMS.trims.map((t) => ({ value: t.id, label: t.label }));
const unitOptions = [
  { value: 'in' as const, label: 'Inches' },
  { value: 'mm' as const, label: 'Millimetres' },
];

/** The current error for a field, once input has settled. */
function errorFor(state: ErrorState, field: string): string | undefined {
  const current = state.outcome.value;
  return state.settled.value && !current.ok && current.field === field ? current.message : undefined;
}

export function PagesField({ state, prefix }: FieldProps) {
  const limits = pageLimitsFor(getTrim(state.trim.value), state.paper.value);
  return (
    <PageCountField
      state={state}
      prefix={prefix}
      limits={limits}
      hint={limits ? `KDP allows ${limits.min} to ${formatPages(limits.max)} for this trim and paper.` : undefined}
    />
  );
}

/** The page count field, checked against the `limits` the hint names. */
export function PageCountField({
  state,
  prefix,
  limits,
  hint,
}: {
  state: PageCountState;
  prefix: string;
  limits: PageLimits | null;
  hint?: string;
}) {
  return (
    <Field id={`${prefix}-pages`} label="Page count" hint={hint} error={errorFor(state, 'pages')}>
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

export function PaperField({
  state,
  prefix,
  hint,
}: {
  state: ErrorState & { paper: ReadonlySignal<InkPaperId>; setPaper: (value: InkPaperId) => void };
  prefix: string;
  hint?: string;
}) {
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

export function TrimField({
  state,
  prefix,
  hint,
}: {
  state: { trim: ReadonlySignal<string>; setTrim: (value: string) => void };
  prefix: string;
  hint?: string;
}) {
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

export function UnitsField({
  state,
  prefix,
}: {
  state: { units: ReadonlySignal<Units>; setUnits: (value: Units) => void };
  prefix: string;
}) {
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
