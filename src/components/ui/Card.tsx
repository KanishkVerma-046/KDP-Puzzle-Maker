import type { ComponentChildren } from 'preact';
import { cx } from './cx';

export type CardVariant = 'flat' | 'elevated' | 'panel';

// DESIGN.md: feature-card (flat), feature-card-elevated (level-2 shadow), panel.
const variants: Record<CardVariant, string> = {
  flat: 'rounded-md p-6',
  elevated: 'rounded-md p-6 shadow-float',
  panel: 'rounded-lg p-6 sm:p-8',
};

export interface CardProps {
  variant?: CardVariant;
  as?: 'div' | 'section' | 'article' | 'li' | 'aside';
  /** For a section or aside: the id of its heading. */
  'aria-labelledby'?: string;
  class?: string;
  children: ComponentChildren;
}

/** Bordered white surface on the canvas. Pick `as` for the right semantics. */
export function Card({ variant = 'flat', as: Tag = 'div', class: className, children, ...rest }: CardProps) {
  return (
    <Tag {...rest} class={cx('border border-border bg-surface text-body-md text-ink', variants[variant], className)}>
      {children}
    </Tag>
  );
}

export default Card;
