import type { ComponentChildren } from 'preact';
import { optionId, useChoice, type ChoiceOption } from './choice';
import { cx } from './cx';
import { describedBy, errorId, FieldError, FieldHint, FieldLabel, hintId } from './Field';

export interface SegmentedControlProps<V extends string = string> {
  /** Shared name of the radios; also the base of every id in the control. */
  name: string;
  legend: ComponentChildren;
  /** Two to five short options (difficulty, paper type, puzzles per page). */
  options: ChoiceOption<V>[];
  value?: V;
  defaultValue?: V;
  onChange?: (value: V) => void;
  hint?: ComponentChildren;
  error?: ComponentChildren;
  required?: boolean;
  disabled?: boolean;
  size?: 'sm' | 'md';
  /** Stretch to the container width, segments sharing it equally. */
  fullWidth?: boolean;
  class?: string;
}

const segmentHeight = {
  sm: 'min-h-button-sm pointer-coarse:min-h-touch',
  md: 'min-h-button-md pointer-coarse:min-h-touch',
};

/**
 * A row of mutually exclusive options. Built from native radios in a fieldset with a
 * legend, so Tab enters it and the arrow keys change the choice, with no script. The
 * chosen segment is filled with ink; the focus ring sits on the segment.
 */
export function SegmentedControl<V extends string = string>({
  name,
  legend,
  options,
  value,
  defaultValue,
  onChange,
  hint,
  error,
  required = false,
  disabled = false,
  size = 'md',
  fullWidth = false,
  class: className,
}: SegmentedControlProps<V>) {
  const [current, select] = useChoice(value, defaultValue, onChange);
  return (
    <fieldset
      class={cx('min-w-0', className)}
      disabled={disabled}
      aria-describedby={describedBy(name, hint, error)}
    >
      <FieldLabel as="legend" required={required} disabled={disabled} class="mb-1.5">
        {legend}
      </FieldLabel>
      <div class="flex flex-col gap-1.5">
        {hint && <FieldHint id={hintId(name)}>{hint}</FieldHint>}
        <div
          class={cx(
            'gap-0.5 rounded-sm border bg-surface p-0.5',
            fullWidth ? 'flex w-full' : 'inline-flex max-w-full self-start',
            error ? 'border-error' : 'border-border',
          )}
        >
          {options.map((option) => (
            <label
              key={option.value}
              for={optionId(name, option.value)}
              class={cx(
                'relative inline-flex min-w-12 flex-1 cursor-pointer items-center justify-center px-3 text-center text-button-md text-body',
                'rounded-[calc(var(--radius-sm)-2px)] transition-colors duration-(--duration-fast) ease-out',
                'hover:bg-border-soft hover:text-ink has-[:focus-visible]:focus-ring',
                // State comes from the native radio, so it is right before hydration and without JS.
                'has-checked:bg-primary has-checked:text-on-primary has-checked:hover:bg-primary has-checked:hover:text-on-primary',
                'has-disabled:cursor-not-allowed has-disabled:text-faint has-disabled:hover:bg-transparent has-disabled:hover:text-faint',
                'has-checked:has-disabled:bg-border-soft has-checked:has-disabled:hover:bg-border-soft',
                segmentHeight[size],
              )}
            >
              <input
                id={optionId(name, option.value)}
                type="radio"
                name={name}
                value={option.value}
                checked={current === option.value}
                disabled={option.disabled}
                required={required}
                aria-invalid={error ? 'true' : undefined}
                onChange={() => select(option.value)}
                class="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>
        {error && <FieldError id={errorId(name)}>{error}</FieldError>}
      </div>
    </fieldset>
  );
}

export default SegmentedControl;
