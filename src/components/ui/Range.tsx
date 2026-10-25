import type { PartialInputHTMLAttributes } from 'preact';
import { useState } from 'preact/hooks';
import { cx } from './cx';
import { useFieldControl } from './Field';

export interface RangeProps
  extends Omit<
    PartialInputHTMLAttributes<HTMLInputElement>,
    'type' | 'role' | 'class' | 'id' | 'aria-describedby' | 'value' | 'defaultValue' | 'min' | 'max' | 'step'
  > {
  min: number;
  max: number;
  step?: number;
  value?: number;
  defaultValue?: number;
  /** Unit after the value in the output and in what screen readers hear, e.g. "words". */
  unit?: string;
  /** Called with the new number on every move. */
  onValueChange?: (value: number) => void;
  /** Only needed outside a Field. */
  id?: string;
  'aria-describedby'?: string;
  class?: string;
}

/**
 * Native range slider with its value shown beside it in an <output>. The output is
 * not live (aria-live="off"): the slider's own aria-valuetext is already announced as
 * it moves, and a second announcement would repeat it.
 */
export function Range({
  min,
  max,
  step = 1,
  value,
  defaultValue,
  unit,
  onValueChange,
  id,
  'aria-describedby': describedBy,
  required,
  disabled,
  onInput,
  class: className,
  ...rest
}: RangeProps) {
  const [own, setOwn] = useState(defaultValue ?? min);
  const field = useFieldControl({
    id,
    describedBy,
    required: required as boolean | undefined,
    disabled: disabled as boolean | undefined,
  });
  const current = value ?? own;
  const text = unit ? `${current}\u00a0${unit}` : String(current);

  return (
    <div class={cx('flex items-center gap-3', className)}>
      <input
        {...rest}
        {...field}
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        aria-valuetext={unit ? text : undefined}
        onInput={(event) => {
          const next = Number(event.currentTarget.value);
          setOwn(next);
          onValueChange?.(next);
          (onInput as ((event: Event) => void) | undefined)?.(event);
        }}
        class="h-6 min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-not-allowed"
      />
      <output
        for={field.id}
        aria-live="off"
        class={cx('min-w-16 text-right text-body-md tabular-nums', field.disabled ? 'text-mute' : 'text-ink')}
      >
        {text}
      </output>
    </div>
  );
}

export default Range;
