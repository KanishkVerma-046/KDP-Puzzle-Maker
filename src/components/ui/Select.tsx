import type { PartialSelectHTMLAttributes } from 'preact';
import { controlBox } from './control-styles';
import { cx } from './cx';
import { useFieldControl } from './Field';
import { Icon } from './Icon';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectOptionGroup {
  label: string;
  options: SelectOption[];
}

export interface SelectProps
  extends Omit<
    PartialSelectHTMLAttributes<HTMLSelectElement>,
    'class' | 'id' | 'aria-describedby' | 'multiple' | 'role' | 'size'
  > {
  /** Options, or groups of options (rendered as <optgroup>). */
  options: (SelectOption | SelectOptionGroup)[];
  /** Only needed outside a Field. */
  id?: string;
  'aria-describedby'?: string;
  class?: string;
}

const isGroup = (item: SelectOption | SelectOptionGroup): item is SelectOptionGroup => 'options' in item;

const renderOption = (option: SelectOption) => (
  <option key={option.value} value={option.value} disabled={option.disabled}>
    {option.label}
  </option>
);

/** Native <select> with the text-input look and a chevron. Single choice only. */
export function Select({
  options,
  id,
  'aria-describedby': describedBy,
  required,
  disabled,
  class: className,
  ...rest
}: SelectProps) {
  const field = useFieldControl({
    id,
    describedBy,
    required: required as boolean | undefined,
    disabled: disabled as boolean | undefined,
  });
  return (
    <div class={cx('relative', className)}>
      <select {...rest} {...field} class={cx(controlBox, 'cursor-pointer appearance-none pr-9')}>
        {options.map((item) =>
          isGroup(item) ? (
            <optgroup key={item.label} label={item.label}>
              {item.options.map(renderOption)}
            </optgroup>
          ) : (
            renderOption(item)
          ),
        )}
      </select>
      <Icon
        name="chevronDown"
        class={cx(
          'pointer-events-none absolute top-1/2 right-3 -translate-y-1/2',
          field.disabled ? 'text-faint' : 'text-mute',
        )}
      />
    </div>
  );
}

export default Select;
