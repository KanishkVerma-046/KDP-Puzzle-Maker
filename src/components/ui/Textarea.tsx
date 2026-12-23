import type { TextareaHTMLAttributes } from 'preact';
import { useState } from 'preact/hooks';
import { controlBox } from './control-styles';
import { cx } from './cx';
import { useFieldControl } from './Field';

export interface TextCount {
  /** Non-empty lines. */
  lines: number;
  words: number;
}

/** Counts non-empty lines and whitespace-separated words. */
export function countText(text: string): TextCount {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '').length;
  const words = text.split(/\s+/).filter(Boolean).length;
  return { lines, words };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface TextareaProps
  extends Omit<
    TextareaHTMLAttributes<HTMLTextAreaElement>,
    'class' | 'id' | 'aria-describedby' | 'value' | 'defaultValue'
  > {
  value?: string;
  defaultValue?: string;
  /** Show a line and word count under the box (word lists: one word per line). */
  showCount?: boolean;
  /** Only needed outside a Field. */
  id?: string;
  'aria-describedby'?: string;
  class?: string;
}

/**
 * Multi-line text. With `showCount`, the count updates as you type (in a hydrated
 * island) and is part of the description, read when the box gets focus. It is not
 * a live region: announcing every keystroke would drown out the typing.
 */
export function Textarea({
  value,
  defaultValue,
  showCount = false,
  rows = 6,
  id,
  'aria-describedby': describedBy,
  required,
  disabled,
  onInput,
  class: className,
  ...rest
}: TextareaProps) {
  const [draft, setDraft] = useState(defaultValue ?? '');
  const field = useFieldControl({
    id,
    describedBy,
    required: required as boolean | undefined,
    disabled: disabled as boolean | undefined,
  });
  const countId = showCount && field.id ? `${field.id}-count` : undefined;
  const { lines, words } = countText(value ?? draft);

  return (
    <div class={cx('flex flex-col gap-1.5', className)}>
      <textarea
        {...rest}
        {...field}
        aria-describedby={[field['aria-describedby'], countId].filter(Boolean).join(' ') || undefined}
        rows={rows}
        value={value ?? draft}
        // Hydration empties the server HTML's text, so early-input.ts reads what it held here.
        data-initial={value ?? draft}
        onInput={(event) => {
          setDraft(event.currentTarget.value);
          (onInput as ((event: Event) => void) | undefined)?.(event);
        }}
        class={cx(controlBox, 'resize-y')}
      />
      {showCount && (
        <p id={countId} class="self-end text-body-sm text-mute tabular-nums">
          {plural(lines, 'line', 'lines')}, {plural(words, 'word', 'words')}
        </p>
      )}
    </div>
  );
}

export default Textarea;
