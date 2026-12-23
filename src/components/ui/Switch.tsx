import type { ComponentChildren, PartialInputHTMLAttributes } from 'preact';
import { cx } from './cx';
import { describedBy, errorId, FieldError, FieldHint, hintId } from './Field';
import { TouchArea } from './TouchArea';

export interface SwitchProps
  extends Omit<PartialInputHTMLAttributes<HTMLInputElement>, 'type' | 'class' | 'id' | 'role' | 'children'> {
  /** Required: see Field for why ids are explicit. */
  id: string;
  label: ComponentChildren;
  hint?: ComponentChildren;
  error?: ComponentChildren;
  class?: string;
}

/**
 * On/off setting that applies at once (e.g. "Show solutions"). A native checkbox with
 * role="switch", so it works without JS and its checked state is the switch state.
 * Off: outlined track, grey knob on the left. On: filled track, knob on the right.
 */
export function Switch({ id, label, hint, error, disabled, class: className, ...rest }: SwitchProps) {
  return (
    <div class={cx('flex items-start justify-between gap-4 pointer-coarse:py-2.5', className)}>
      <div class="flex min-w-0 flex-col gap-0.5">
        <label
          for={id}
          class={cx('text-body-md', disabled ? 'cursor-not-allowed text-faint' : 'cursor-pointer text-ink')}
        >
          {label}
        </label>
        {hint && <FieldHint id={hintId(id)}>{hint}</FieldHint>}
        {error && <FieldError id={errorId(id)}>{error}</FieldError>}
      </div>
      <span class="relative inline-flex shrink-0">
        <input
          {...rest}
          id={id}
          type="checkbox"
          role="switch"
          disabled={disabled}
          aria-describedby={describedBy(id, hint, error)}
          aria-invalid={error ? 'true' : undefined}
          class={cx(
            'peer h-5 w-9 cursor-pointer appearance-none rounded-full border border-mute bg-surface',
            'transition-colors duration-(--duration-fast) ease-out hover:border-ink',
            'checked:border-primary checked:bg-primary',
            'aria-invalid:border-error',
            'disabled:cursor-not-allowed disabled:border-faint disabled:bg-border-soft disabled:checked:bg-faint',
          )}
        />
        <span
          aria-hidden="true"
          class={cx(
            'pointer-events-none absolute top-1 left-1 size-3 rounded-full bg-mute',
            'transition-transform duration-(--duration-fast) ease-out',
            'peer-checked:translate-x-4 peer-checked:bg-on-primary peer-disabled:bg-faint peer-disabled:peer-checked:bg-border-soft',
          )}
        />
        <TouchArea id={id} class="-inset-x-1 -inset-y-3" />
      </span>
    </div>
  );
}

export default Switch;
