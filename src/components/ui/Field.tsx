import { createContext, type ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import { cx } from './cx';
import { Icon } from './Icon';

/**
 * Field: label, hint, error and required marker for one control. The control inside
 * (TextInput, NumberInput, Select, Textarea, Range, or your own via useFieldControl)
 * gets the id, aria-describedby (hint, then error) and aria-invalid from context.
 *
 * Field and its control must be in the same Preact tree (a .tsx component or island).
 * Written directly in an .astro file, a Preact component's children render as separate
 * slot HTML, outside the context, and the control ends up unlabelled.
 *
 * `id` is required: ids must match between the server HTML and a hydrated island, and
 * every component rendered from an .astro file is its own Preact root, so generated
 * ids (useId) would repeat across the page.
 */
export interface FieldProps {
  id: string;
  label: ComponentChildren;
  hint?: ComponentChildren;
  /** Shown below the control with an error icon; also sets aria-invalid. */
  error?: ComponentChildren;
  required?: boolean;
  disabled?: boolean;
  class?: string;
  children: ComponentChildren;
}

interface FieldContextValue {
  id: string;
  describedBy: string | undefined;
  invalid: boolean;
  required: boolean;
  disabled: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

export const hintId = (id: string) => `${id}-hint`;
export const errorId = (id: string) => `${id}-error`;

/** ids for aria-describedby, hint first, skipping the ones not shown. */
export function describedBy(id: string, hint: unknown, error: unknown, ...extra: (string | undefined)[]) {
  const ids = [hint ? hintId(id) : undefined, error ? errorId(id) : undefined, ...extra].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

export interface FieldControlAttributes {
  id: string | undefined;
  'aria-describedby': string | undefined;
  'aria-invalid': 'true' | undefined;
  required: boolean | undefined;
  disabled: boolean | undefined;
}

/**
 * Attributes for a control inside a Field. `own` holds the control's own props: an
 * own aria-describedby (a unit, a counter) is appended after the field's ids.
 */
export function useFieldControl(own: {
  id?: string;
  describedBy?: string;
  invalid?: boolean;
  required?: boolean;
  disabled?: boolean;
}): FieldControlAttributes {
  const field = useContext(FieldContext);
  const ids = [field?.describedBy, own.describedBy].filter(Boolean).join(' ');
  return {
    id: field?.id ?? own.id,
    'aria-describedby': ids || undefined,
    'aria-invalid': field?.invalid || own.invalid ? 'true' : undefined,
    required: own.required ?? (field?.required || undefined),
    disabled: own.disabled ?? (field?.disabled || undefined),
  };
}

export function Field({ id, label, hint, error, required = false, disabled = false, class: className, children }: FieldProps) {
  const value: FieldContextValue = {
    id,
    describedBy: describedBy(id, hint, error),
    invalid: Boolean(error),
    required,
    disabled,
  };
  return (
    <div class={cx('flex flex-col gap-1.5', className)}>
      <FieldLabel htmlFor={id} required={required} disabled={disabled}>
        {label}
      </FieldLabel>
      {hint && <FieldHint id={hintId(id)}>{hint}</FieldHint>}
      <FieldContext.Provider value={value}>{children}</FieldContext.Provider>
      {error && <FieldError id={errorId(id)}>{error}</FieldError>}
    </div>
  );
}

interface FieldLabelProps {
  /** Omit for a <legend>-style label rendered as a span. */
  htmlFor?: string;
  required?: boolean;
  disabled?: boolean;
  as?: 'label' | 'legend' | 'span';
  class?: string;
  children: ComponentChildren;
}

/**
 * Label text plus a visible "Required" note. The note is aria-hidden: the control's
 * `required` attribute already tells assistive tech.
 */
export function FieldLabel({ htmlFor, required, disabled, as = 'label', class: className, children }: FieldLabelProps) {
  const Tag = as;
  return (
    <Tag
      for={Tag === 'label' ? htmlFor : undefined}
      class={cx('flex items-baseline gap-2 text-label-sm', disabled ? 'text-faint' : 'text-ink', className)}
    >
      <span>{children}</span>
      {required && (
        <span aria-hidden="true" class="text-body-sm font-normal text-mute">
          Required
        </span>
      )}
    </Tag>
  );
}

export function FieldHint({ id, children }: { id: string; children: ComponentChildren }) {
  return (
    <p id={id} class="text-body-sm text-mute">
      {children}
    </p>
  );
}

/** Error text with an icon and a hidden "Error:" prefix, so it never relies on colour. */
export function FieldError({ id, children }: { id: string; children: ComponentChildren }) {
  return (
    <p id={id} data-field-error class="flex items-start gap-1.5 text-body-sm text-error">
      <Icon name="error" size={14} class="mt-px shrink-0" />
      <span>
        <span class="sr-only">Error: </span>
        {children}
      </span>
    </p>
  );
}

export default Field;
