import type { ComponentChildren } from 'preact';
import { cx } from './cx';
import { Icon } from './Icon';

export type CalloutTone = 'info' | 'success' | 'warning' | 'error';

// Each tone has its own icon shape (circle, check, triangle, octagon) and a hidden
// state word, so the tone is never carried by colour alone (DESIGN.md). The box is a
// soft tint with a 1px outline in the tone; icon and title carry the full colour.
const tones: Record<CalloutTone, { box: string; text: string; word: string }> = {
  info: { box: 'border-info/35 bg-info-soft', text: 'text-info', word: 'Note' },
  success: { box: 'border-success/35 bg-success-soft', text: 'text-success', word: 'Success' },
  warning: { box: 'border-warning/35 bg-warning-soft', text: 'text-warning', word: 'Warning' },
  error: { box: 'border-error/35 bg-error-soft', text: 'text-error', word: 'Error' },
};

export interface CalloutProps {
  tone?: CalloutTone;
  /** Required: says what happened or what to know, e.g. "Page count too low". */
  title: ComponentChildren;
  children?: ComponentChildren;
  /**
   * For messages that appear after an action (a failed export, a finished book): errors
   * get role="alert", the others role="status". Leave off for static page content.
   */
  live?: boolean;
  /** Heading level for the title; omit to render it as a paragraph. */
  headingLevel?: 2 | 3 | 4;
  class?: string;
}

export function Callout({ tone = 'info', title, children, live = false, headingLevel, class: className }: CalloutProps) {
  const style = tones[tone];
  const Title = headingLevel ? (`h${headingLevel}` as const) : 'p';
  const role = live ? (tone === 'error' ? 'alert' : 'status') : undefined;
  return (
    <div role={role} class={cx('flex gap-3 rounded-sm border px-4 py-3', style.box, className)}>
      <Icon name={tone} size={18} class={cx('mt-px shrink-0', style.text)} />
      <div class="flex min-w-0 flex-col gap-1">
        <Title class={cx('text-label-sm', style.text)}>
          <span class="sr-only">{style.word}: </span>
          {title}
        </Title>
        {children && <div class="text-body-md text-body">{children}</div>}
      </div>
    </div>
  );
}

export default Callout;
