import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Field } from '@components/ui/Field';
import { NumberInput } from '@components/ui/NumberInput';
import { Textarea } from '@components/ui/Textarea';

/*
 * Fields the book builder adds to the UI kit: a whole-number field that keeps what's typed
 * until it's a number in range (the spec only ever holds valid numbers), a word list
 * textarea that keeps its line breaks while typing, and the focus helper "go to the
 * issue" and list changes use.
 */

/** Waits this long after typing before an out-of-range number is flagged. */
const ERROR_DELAY_MS = 800;

const parseWhole = (text: string, min: number, max: number): number | null => {
  const t = text.trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
};

export interface WholeNumberFieldProps {
  id: string;
  label: ComponentChildren;
  value: number;
  min: number;
  max: number;
  unit?: string;
  hint?: ComponentChildren;
  /** An error from the layout (the book's own issue), shown when the typed text is fine. */
  error?: string | undefined;
  onCommit: (value: number) => void;
  /** Where the field is ("Section 1"), for the reason export is off. */
  where?: string | undefined;
  /** Told while the field shows something that isn't a number in range, and when it stops. */
  onInvalid?: (id: string, message: string | null) => void;
}

export function WholeNumberField({ id, label, value, min, max, unit, hint, error, onCommit, where, onInvalid }: WholeNumberFieldProps) {
  const [text, setText] = useState(String(value));
  const [show, setShow] = useState(false);
  const parsed = parseWhole(text, min, max);
  const range = `use a whole number from ${min} to ${max}.`;
  const reason = (n: number | null) => (n === null ? `${where ? `${where}, ` : ''}${label}: ${range}` : null);
  /** The value when typing started: what stands while the text isn't a number. */
  const before = useRef(value);
  /** The value this field last committed, and the last one it was given. */
  const sent = useRef(value);
  const seen = useRef(value);

  // A value set elsewhere (undo, a settings file, auto-fit) replaces the text unless it already says it.
  // Checked while rendering, so it never acts on an older render's value.
  if (seen.current !== value) {
    seen.current = value;
    if (value !== sent.current) {
      sent.current = value;
      before.current = value;
      if (parseWhole(text, min, max) !== value) setText(String(value));
    }
  }

  useEffect(() => onInvalid?.(id, reason(parsed)), [text, min, max, where]);
  // A number that stood for a moment is the one to keep if more typing takes it out of range.
  useEffect(() => {
    if (parsed === null) return;
    const timer = setTimeout(() => (before.current = parsed), ERROR_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => () => onInvalid?.(id, null), []);

  useEffect(() => {
    setShow(false);
    if (parsed !== null) return;
    const timer = setTimeout(() => setShow(true), ERROR_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text]);

  const commit = (n: number) => {
    sent.current = n;
    onCommit(n);
  };

  const own = parsed === null && show ? `Use a whole number from ${min} to ${max}.` : undefined;
  return (
    <Field id={id} label={label} hint={hint} error={own ?? error}>
      <NumberInput
        name={id}
        value={text}
        min={min}
        max={max}
        unit={unit}
        onFocus={() => (before.current = parseWhole(text, min, max) ?? before.current)}
        onInput={(event) => {
          const next = event.currentTarget.value;
          setText(next);
          const n = parseWhole(next, min, max);
          onInvalid?.(id, reason(n));
          // Half-typed text (the "4" left while erasing "40") is not kept once the field stops showing a number.
          const stands = n ?? before.current;
          if (stands !== sent.current) commit(stands);
        }}
        onBlur={() => setShow(parseWhole(text, min, max) === null)}
      />
    </Field>
  );
}

/** One entry per line, trimmed, blanks dropped. */
export const wordLines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

export interface WordListFieldProps {
  id: string;
  words: readonly string[];
  hint?: ComponentChildren;
  error?: string | undefined;
  onWords: (words: string[]) => void;
}

/** The seller's own word list: one per line; the text keeps its blank lines while typing. */
export function WordListField({ id, words, hint, error, onWords }: WordListFieldProps) {
  const [text, setText] = useState(words.join('\n'));
  useEffect(() => {
    if (wordLines(text).join('\n') !== words.join('\n')) setText(words.join('\n'));
  }, [words]);
  return (
    <Field id={id} label="Your words" hint={hint} error={error}>
      <Textarea
        name={id}
        rows={8}
        showCount
        spellcheck
        value={text}
        onInput={(event) => {
          const next = (event.currentTarget as HTMLTextAreaElement).value;
          setText(next);
          onWords(wordLines(next));
        }}
      />
    </Field>
  );
}

const FOCUSABLE = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]';

/**
 * Focuses the element with this id, or, for a group (a fieldset, radios named after it),
 * its checked or first control. Returns whether something took focus.
 */
export function focusById(id: string): boolean {
  const el = document.getElementById(id) ?? document.querySelector<HTMLElement>(`input[name="${CSS.escape(id)}"]:checked, input[name="${CSS.escape(id)}"]`);
  if (!el) return false;
  const target = el.matches(FOCUSABLE) ? el : (el.querySelector<HTMLElement>('input:checked') ?? el.querySelector<HTMLElement>(FOCUSABLE));
  if (!target) return false;
  target.focus();
  return document.activeElement === target;
}
