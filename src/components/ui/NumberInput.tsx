import type { PartialInputHTMLAttributes } from 'preact';
import { controlDisabled, controlSurface, controlText } from './control-styles';
import { cx } from './cx';
import { useFieldControl } from './Field';

export interface NumberInputProps
  extends Omit<
    PartialInputHTMLAttributes<HTMLInputElement>,
    'type' | 'role' | 'class' | 'id' | 'aria-describedby' | 'min' | 'max' | 'step' | 'inputMode'
  > {
  min?: number;
  max?: number;
  /** Defaults to 1; a fractional step switches the phone keyboard to decimal. */
  step?: number | 'any';
  inputMode?: 'numeric' | 'decimal';
  /** Short unit shown after the value, e.g. "in" or "pages". */
  unit?: string;
  /** Spoken form of the unit when it is an abbreviation, e.g. "inches". */
  unitLabel?: string;
  /** Only needed outside a Field. */
  id?: string;
  'aria-describedby'?: string;
  class?: string;
}

/**
 * Number input (native type="number": arrow keys step, min/max/step validate). The
 * unit sits inside the box and is added to the input's description, so it is read
 * after the value ("6, inches").
 */
export function NumberInput({
  min,
  max,
  step = 1,
  inputMode,
  unit,
  unitLabel,
  id,
  'aria-describedby': describedBy,
  required,
  disabled,
  autocomplete = 'off',
  class: className,
  ...rest
}: NumberInputProps) {
  const field = useFieldControl({
    id,
    describedBy,
    required: required as boolean | undefined,
    disabled: disabled as boolean | undefined,
  });
  const unitId = unit && field.id ? `${field.id}-unit` : undefined;
  const fractional = step === 'any' || !Number.isInteger(step);
  return (
    <div
      class={cx(
        'flex min-h-button-md w-full items-center pointer-coarse:min-h-touch',
        controlSurface,
        'has-[:focus-visible]:focus-ring',
        'has-[[aria-invalid=true]]:border-error has-[[aria-invalid=true]]:hover:border-error',
        'has-[:disabled]:border-border has-[:disabled]:bg-border-soft has-[:disabled]:hover:border-border',
        className,
      )}
    >
      <input
        {...rest}
        {...field}
        aria-describedby={[field['aria-describedby'], unitId].filter(Boolean).join(' ') || undefined}
        type="number"
        autocomplete={autocomplete}
        min={min}
        max={max}
        step={step}
        inputMode={inputMode ?? (fractional ? 'decimal' : 'numeric')}
        class={cx(
          'min-w-0 flex-1 self-stretch rounded-sm bg-transparent px-3 py-2 tabular-nums focus-visible:outline-none',
          controlText,
          controlDisabled,
        )}
      />
      {unit && (
        <span id={unitId} class="shrink-0 pr-3 text-body-md text-mute">
          <span aria-hidden="true">{unit}</span>
          <span class="sr-only">{unitLabel ?? unit}</span>
        </span>
      )}
    </div>
  );
}

export default NumberInput;
