import type { ComponentChildren } from 'preact';
import { optionId, useChoice, type ChoiceOption } from './choice';
import { cx } from './cx';
import { describedBy, errorId, FieldError, FieldHint, FieldLabel, hintId } from './Field';
import { TouchArea } from './TouchArea';

export interface RadioOption<V extends string = string> extends ChoiceOption<V> {
  /** A line under the option label. */
  hint?: string;
}

export interface RadioGroupProps<V extends string = string> {
  /** Shared name of the radios; also the base of every id in the group. */
  name: string;
  legend: ComponentChildren;
  options: RadioOption<V>[];
  value?: V;
  defaultValue?: V;
  onChange?: (value: V) => void;
  hint?: ComponentChildren;
  error?: ComponentChildren;
  required?: boolean;
  disabled?: boolean;
  class?: string;
}

/**
 * Native radios in a fieldset with a legend: Tab enters the group, arrow keys move
 * the choice. For short options side by side use SegmentedControl.
 */
export function RadioGroup<V extends string = string>({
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
  class: className,
}: RadioGroupProps<V>) {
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
      <div class="flex flex-col gap-3">
        {hint && <FieldHint id={hintId(name)}>{hint}</FieldHint>}
        {options.map((option) => {
          const id = optionId(name, option.value);
          const off = disabled || option.disabled;
          return (
            <div key={option.value} class="flex items-start gap-2.5 relative pointer-coarse:py-2.5">
              <span class="relative mt-px inline-flex shrink-0">
                <input
                  id={id}
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={current === option.value}
                  disabled={option.disabled}
                  required={required}
                  aria-invalid={error ? 'true' : undefined}
                  aria-describedby={option.hint ? `${id}-hint` : undefined}
                  onChange={() => select(option.value)}
                  class={cx(
                    'size-4.5 cursor-pointer appearance-none rounded-full border border-mute bg-surface',
                    'transition-colors duration-(--duration-fast) ease-out hover:border-ink',
                    'checked:border-5 checked:border-primary',
                    'aria-invalid:border-error',
                    'disabled:cursor-not-allowed disabled:border-faint disabled:bg-border-soft',
                  )}
                />
              </span>
              <div class="flex min-w-0 flex-col gap-0.5">
                <label
                  for={id}
                  class={cx('-ml-2.5 pl-2.5 text-body-md', off ? 'cursor-not-allowed text-faint' : 'cursor-pointer text-ink')}
                >
                  {option.label}
                </label>
                {option.hint && <FieldHint id={`${id}-hint`}>{option.hint}</FieldHint>}
              </div>
              <TouchArea id={id} class="-top-0.5 -left-[13px] size-11" />
            </div>
          );
        })}
        {error && <FieldError id={errorId(name)}>{error}</FieldError>}
      </div>
    </fieldset>
  );
}

export default RadioGroup;
