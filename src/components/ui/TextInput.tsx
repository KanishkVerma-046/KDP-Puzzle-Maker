import type { PartialInputHTMLAttributes } from 'preact';
import { controlBox } from './control-styles';
import { cx } from './cx';
import { useFieldControl } from './Field';

export interface TextInputProps
  extends Omit<PartialInputHTMLAttributes<HTMLInputElement>, 'type' | 'role' | 'class' | 'id' | 'aria-describedby'> {
  type?: 'text' | 'email' | 'url' | 'search' | 'tel';
  /** Only needed outside a Field. */
  id?: string;
  'aria-describedby'?: string;
  class?: string;
}

/**
 * Single-line text input. Put it inside a Field for its label, hint and error.
 * Tool settings aren't personal data, so autocomplete defaults to off.
 */
export function TextInput({
  type = 'text',
  id,
  'aria-describedby': describedBy,
  required,
  disabled,
  autocomplete = 'off',
  class: className,
  ...rest
}: TextInputProps) {
  const field = useFieldControl({
    id,
    describedBy,
    required: required as boolean | undefined,
    disabled: disabled as boolean | undefined,
  });
  // Preact 11 types each input type separately; these five share the text attributes.
  return <input {...rest} {...field} type={type as 'text'} autocomplete={autocomplete} class={cx(controlBox, className)} />;
}

export default TextInput;
