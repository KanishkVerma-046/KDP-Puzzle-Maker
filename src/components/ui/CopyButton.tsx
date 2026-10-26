import { useSignal } from '@preact/signals';
import { useEffect, useRef } from 'preact/hooks';
import { Button } from './Button';

export interface CopyButtonProps {
  /** Called on click, so the copied text is always current. */
  text: () => string;
  label?: string;
  /** Read out by the status region once copied. */
  copiedText?: string;
}

/**
 * Small secondary button that copies text to the clipboard. It shows "Copied" for a
 * moment; if the clipboard refuses, a visible message asks the visitor to copy by hand.
 */
export function CopyButton({ text, label = 'Copy result', copiedText = 'Result copied' }: CopyButtonProps) {
  const state = useSignal<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text());
      state.value = 'copied';
      timer.current = setTimeout(() => (state.value = 'idle'), 2500);
    } catch {
      state.value = 'failed';
    }
  };

  return (
    <div class="flex flex-col items-start gap-1.5">
      <Button variant="secondary" size="sm" leadingIcon={state.value === 'copied' ? 'check' : 'copy'} onClick={copy}>
        {state.value === 'copied' ? 'Copied' : label}
      </Button>
      <span role="status" class={state.value === 'failed' ? 'max-w-48 text-body-sm text-error' : 'sr-only'}>
        {state.value === 'copied' && copiedText}
        {state.value === 'failed' && "Couldn't copy. Select the result and copy it yourself."}
      </span>
    </div>
  );
}
