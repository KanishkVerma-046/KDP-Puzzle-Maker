import { useState } from 'preact/hooks';

/** A selectable option for RadioGroup and SegmentedControl. */
export interface ChoiceOption<V extends string = string> {
  value: V;
  label: string;
  disabled?: boolean;
}

/**
 * Selected value for a radio set: controlled when `value` is passed, otherwise it keeps
 * its own state, starting from `defaultValue`. Either way `onChange` gets the new value.
 */
export function useChoice<V extends string>(
  value: V | undefined,
  defaultValue: V | undefined,
  onChange: ((value: V) => void) | undefined,
) {
  const [own, setOwn] = useState(defaultValue);
  const current = value ?? own;
  const select = (next: V) => {
    setOwn(next);
    onChange?.(next);
  };
  return [current, select] as const;
}

/** id of one radio in a set: `${name}-${value}`, made safe for an id attribute. */
export const optionId = (name: string, value: string) => `${name}-${value.replace(/[^\w-]/g, '_')}`;
