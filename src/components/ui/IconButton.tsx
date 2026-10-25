import type { ButtonHTMLAttributes } from 'preact';
import { buttonClass, type ButtonVariant } from './Button';
import { cx } from './cx';
import { Icon, type IconName } from './Icon';

export type IconButtonSize = 'sm' | 'md' | 'lg';

// sm is the 6px-square tool button; md and lg are circles (DESIGN.md button-icon-circular).
const sizeClass: Record<IconButtonSize, string> = {
  sm: 'size-8 rounded-sm touch-target',
  md: 'size-10 rounded-full touch-target',
  lg: 'size-12 rounded-full',
};

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children' | 'class'> {
  /** Required: an icon-only button has no other accessible name. */
  'aria-label': string;
  icon: IconName;
  variant?: ButtonVariant;
  size?: IconButtonSize;
  class?: string;
}

export function IconButton({
  icon,
  variant = 'secondary',
  size = 'sm',
  disabled = false,
  type = 'button',
  class: className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      class={cx(buttonClass(variant, disabled ? 'disabled' : 'active'), sizeClass[size], 'shrink-0 p-0', className)}
    >
      <Icon name={icon} size={size === 'sm' ? 16 : 18} />
    </button>
  );
}

export default IconButton;
