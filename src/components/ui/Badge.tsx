import type { ComponentChildren } from 'preact';
import { cx } from './cx';
import { Icon, type IconName } from './Icon';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';

const tones: Record<BadgeTone, string> = {
  neutral: 'border-border bg-surface text-body',
  info: 'border-transparent bg-info-soft text-info',
  success: 'border-transparent bg-success-soft text-success',
  warning: 'border-transparent bg-warning-soft text-warning',
  error: 'border-transparent bg-error-soft text-error',
};

export interface BadgeProps {
  tone?: BadgeTone;
  icon?: IconName;
  /** The text names the state ("Verified", "Unverified"); colour only supports it. */
  children: ComponentChildren;
  class?: string;
}

/** Short status or category label. Not interactive. */
export function Badge({ tone = 'neutral', icon, children, class: className }: BadgeProps) {
  return (
    <span
      class={cx(
        'inline-flex min-h-6 items-center gap-1 rounded-full border px-2 text-body-sm font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {icon && <Icon name={icon} size={12} strokeWidth={2} class="shrink-0" />}
      {children}
    </span>
  );
}

export default Badge;
