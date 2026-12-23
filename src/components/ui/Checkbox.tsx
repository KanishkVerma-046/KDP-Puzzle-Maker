import type { ComponentChildren, PartialInputHTMLAttributes } from 'preact';
import { cx } from './cx';
import { describedBy, errorId, FieldError, FieldHint, hintId } from './Field';
import { TouchArea } from './TouchArea';
import { Icon } from './Icon';

export interface CheckboxProps
  extends Omit<PartialInputHTMLAttributes<HTMLInputElement>, 'type' | 'class' | 'id' | 'role' | 'children'> {
  /** Required: see Field for why ids are explicit. */
  id: string;
  label: ComponentChildren;
  hint?: ComponentChildren;
  error?: ComponentChildren;
  class?: string;
}

/** Native checkbox, drawn as an 18px box. The label's click area reaches back to the box. */
export function Checkbox({ id, label, hint, error, disabled, class: className, ...rest }: CheckboxProps) {
  return (
    <div class={cx('flex items-start gap-2.5 relative pointer-coarse:py-2.5', className)}>
      <span class="relative mt-px inline-flex shrink-0">
        <input
          {...rest}
          id={id}
          type="checkbox"
          disabled={disabled}
          aria-describedby={describedBy(id, hint, error)}
          aria-invalid={error ? 'true' : undefined}
          class={cx(
            'peer size-4.5 cursor-pointer appearance-none rounded-sm border border-mute bg-surface',
            'transition-colors duration-(--duration-fast) ease-out hover:border-ink',
            'checked:border-primary checked:bg-primary',
            'aria-invalid:border-error',
            'disabled:cursor-not-allowed disabled:border-faint disabled:bg-border-soft disabled:checked:bg-faint',
          )}
        />
        <Icon
          name="check"
          size={14}
          strokeWidth={2.5}
          class="pointer-events-none absolute inset-0 m-auto hidden text-on-primary peer-checked:block"
        />
      </span>
      <div class="flex min-w-0 flex-col gap-0.5">
        <label
          for={id}
          class={cx('-ml-2.5 pl-2.5 text-body-md', disabled ? 'cursor-not-allowed text-faint' : 'cursor-pointer text-ink')}
        >
          {label}
        </label>
        {hint && <FieldHint id={hintId(id)}>{hint}</FieldHint>}
        {error && <FieldError id={errorId(id)}>{error}</FieldError>}
      </div>
      <TouchArea id={id} class="-top-0.5 -left-[13px] size-11" />
    </div>
  );
}

export default Checkbox;
