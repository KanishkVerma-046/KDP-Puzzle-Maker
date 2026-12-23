import { cx } from './cx';

/**
 * The 44px touch area of a checkbox, radio or switch (DESIGN.md), on coarse pointers only.
 * It is an empty label, so a tap anywhere on it toggles the control; the `touch-target`
 * pseudo-element on a wrapper would swallow the tap instead. Put it after the text label and
 * not around the input: axe reads only an input's first label, so an empty one before the text
 * reads as no label. `class` places it over the drawn control.
 */
export function TouchArea({ id, class: className }: { id: string; class: string }) {
  return <label for={id} aria-hidden="true" data-touch-area class={cx('absolute hidden pointer-coarse:block', className)} />;
}
