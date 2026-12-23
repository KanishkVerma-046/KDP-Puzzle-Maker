/*
 * The text-input look (DESIGN.md text-input), shared by TextInput, NumberInput,
 * Select and Textarea. Text is 16px on phones (smaller makes iOS zoom on focus) and
 * 14px from the sm breakpoint. The border uses the `input` token (>= 3:1 against the
 * surface, WCAG 1.4.11) and darkens on hover; focus adds the 2px link ring. Invalid: error
 * border, plus the Field's error message. Disabled falls back to the light `border`.
 * On touch screens the box itself is 44px: an input can't carry the touch-target ::before.
 */
export const controlSurface =
  'rounded-sm border border-input bg-surface text-ink transition-colors duration-(--duration-fast) ease-out hover:border-input-hover';

export const controlText = 'text-body-lg sm:text-body-md placeholder:text-mute';

export const controlInvalid = 'aria-invalid:border-error aria-invalid:hover:border-error';

export const controlDisabled =
  'disabled:cursor-not-allowed disabled:border-border disabled:bg-border-soft disabled:text-faint';

export const controlBox = [
  'block w-full min-h-button-md pointer-coarse:min-h-touch px-3 py-2',
  controlSurface,
  controlText,
  controlInvalid,
  controlDisabled,
].join(' ');
