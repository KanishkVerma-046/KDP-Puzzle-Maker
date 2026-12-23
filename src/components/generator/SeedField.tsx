import { useEffect, useState } from 'preact/hooks';
import { Button } from '@components/ui/Button';
import { CopyButton } from '@components/ui/CopyButton';
import { Field } from '@components/ui/Field';
import { TextInput } from '@components/ui/TextInput';

export interface SeedFieldProps {
  id: string;
  seed: number;
  /** Parses typed text: a seed, or null when it isn’t one. */
  parse: (text: string) => number | null;
  onSeed: (seed: number) => void;
  onNewPuzzle: () => void;
  /** The new-seed button: "New puzzle" (default) or "New puzzles". */
  newLabel?: string;
  hint?: string;
  /** Told whether the text shown is a seed: while it isn’t, nothing should be made from the old one. */
  onValidity?: (valid: boolean) => void;
}

/**
 * The seed: the number a puzzle is made from (same settings and seed, same puzzle). Shown
 * in Geist Mono and editable; "New puzzle" (or `newLabel`) picks a fresh one; "Copy seed" copies it.
 * Text that isn’t a seed is kept while typing and flagged after a pause or on leaving.
 */
export function SeedField({
  id,
  seed,
  parse,
  onSeed,
  onNewPuzzle,
  newLabel = 'New puzzle',
  hint = 'The same settings and seed always make the same puzzle.',
  onValidity,
}: SeedFieldProps) {
  const [text, setText] = useState(String(seed));
  const [showError, setShowError] = useState(false);

  // A seed set elsewhere (New puzzle, the URL) replaces the text unless it already says it.
  useEffect(() => {
    if (parse(text) !== seed) setText(String(seed));
    setShowError(false);
  }, [seed]);

  useEffect(() => onValidity?.(parse(text) !== null), [text]);
  useEffect(() => () => onValidity?.(true), []);

  useEffect(() => {
    if (parse(text) !== null) return;
    const timer = setTimeout(() => setShowError(true), 600);
    return () => clearTimeout(timer);
  }, [text]);

  const invalid = parse(text) === null;

  return (
    <div class="flex flex-col gap-3">
      <Field
        id={id}
        label="Seed"
        hint={hint}
        error={invalid && showError ? 'Use a whole number from 0 to 4294967295.' : undefined}
      >
        <TextInput
          name="seed"
          inputMode="numeric"
          spellcheck={false}
          class="font-mono tabular-nums"
          value={text}
          onInput={(event) => {
            const value = event.currentTarget.value;
            setText(value);
            const parsed = parse(value);
            onValidity?.(parsed !== null);
            if (parsed !== null) onSeed(parsed);
          }}
          onBlur={() => setShowError(parse(text) === null)}
        />
      </Field>
      <div class="flex flex-wrap items-start gap-3">
        <Button variant="secondary" size="sm" leadingIcon="refresh" onClick={onNewPuzzle}>
          {newLabel}
        </Button>
        <CopyButton text={() => String(seed)} label="Copy seed" copiedText="Seed copied" />
      </div>
    </div>
  );
}

export default SeedField;
