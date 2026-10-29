import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ComponentChildren, TargetedMouseEvent } from 'preact';
import { cx } from './cx';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary';
export type ButtonSize = 'sm' | 'md' | 'lg';

/*
 * DESIGN.md shapes: sm (32px) is the 6px-square tool button; md (40px) and lg (48px)
 * are CTA pills. Height comes from min-height, so a wrapped label grows the button.
 * Controls under 44px get a 44px hit area on touch screens (touch-target).
 */
const sizeClass: Record<ButtonSize, string> = {
  sm: 'min-h-button-sm rounded-sm px-2.5 text-button-md touch-target',
  md: 'min-h-button-md rounded-pill px-3.5 text-button-lg touch-target',
  lg: 'min-h-button-lg rounded-pill px-5 text-button-lg',
};

const variantClass: Record<ButtonVariant, { base: string; hover: string; disabled: string }> = {
  primary: {
    base: 'border-primary bg-primary text-on-primary',
    hover: 'hover:opacity-85',
    disabled: 'border-border bg-border-soft text-faint',
  },
  secondary: {
    base: 'border-border bg-surface text-ink',
    hover: 'hover:bg-border-soft',
    disabled: 'border-border bg-border-soft text-faint',
  },
  tertiary: {
    base: 'border-transparent text-ink',
    hover: 'hover:bg-border-soft',
    disabled: 'border-transparent text-faint',
  },
};

export type ButtonState = 'active' | 'loading' | 'disabled';

/**
 * Shared by Button and IconButton. Loading keeps the normal colours (the spinner shows
 * the state) but drops hover; disabled turns grey.
 */
export function buttonClass(variant: ButtonVariant, state: ButtonState = 'active'): string {
  const style = variantClass[variant];
  return cx(
    'relative inline-flex items-center justify-center gap-2 border text-center select-none',
    'transition-[background-color,border-color,color,opacity] duration-(--duration-fast) ease-out',
    state === 'disabled' && cx('cursor-not-allowed', style.disabled),
    state === 'loading' && cx('cursor-progress', style.base),
    state === 'active' && cx('cursor-pointer', style.base, style.hover),
  );
}

interface ButtonOwnProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /**
   * Shows a spinner in place of the label (the width stays the same), blocks clicks
   * and announces `loadingText` politely. The button keeps focus while loading. Pass it
   * from the start (`loading={busy}`) on any button that can load.
   */
  loading?: boolean;
  loadingText?: string;
  /**
   * While loading, show `loadingText` beside the spinner instead of a spinner alone (the
   * width follows the text). For jobs long enough that a bare spinner says too little.
   */
  showLoadingText?: boolean;
  leadingIcon?: IconName;
  trailingIcon?: IconName;
  disabled?: boolean;
  class?: string;
  children?: ComponentChildren;
}

type NativeButton = Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonOwnProps | 'href'> & {
  href?: undefined;
};
type NativeAnchor = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof ButtonOwnProps | 'href'> & {
  /** Renders an <a>. A disabled link loses its href. */
  href: string;
};

export type ButtonProps = ButtonOwnProps & (NativeButton | NativeAnchor);

export function Button(props: ButtonProps) {
  const {
    variant = 'primary',
    size = 'md',
    loading = false,
    loadingText = 'Loading…',
    showLoadingText = false,
    leadingIcon,
    trailingIcon,
    disabled = false,
    class: className,
    children,
    onClick,
    ...rest
  } = props;
  const inactive = disabled || loading;
  const iconSize = size === 'sm' ? 16 : 18;
  const state: ButtonState = disabled ? 'disabled' : loading ? 'loading' : 'active';
  const classes = cx(buttonClass(variant, state), sizeClass[size], className);

  // Clicks while loading do nothing (no double submit); a disabled <button> gets none.
  const handleClick = (event: TargetedMouseEvent<HTMLElement>) => {
    if (inactive) {
      event.preventDefault();
      return;
    }
    (onClick as ((event: TargetedMouseEvent<HTMLElement>) => void) | undefined)?.(event);
  };

  const content = loading && showLoadingText ? (
    <span class="inline-flex items-center justify-center gap-2">
      <Icon name="spinner" size={iconSize} class="shrink-0 animate-spin" />
      {loadingText}
    </span>
  ) : (
    <>
      <span class={cx('inline-flex items-center justify-center gap-2', loading && 'opacity-0')}>
        {leadingIcon && <Icon name={leadingIcon} size={iconSize} class="shrink-0" />}
        {children}
        {trailingIcon && <Icon name={trailingIcon} size={iconSize} class="shrink-0" />}
      </span>
      {loading && (
        <span class="absolute inset-0 flex items-center justify-center">
          <Icon name="spinner" size={iconSize} class="animate-spin" />
        </span>
      )}
    </>
  );

  // Buttons that can load (a `loading` prop is passed, even false) get a status region
  // that exists before loading starts, so the change is announced.
  const status = props.loading !== undefined && (
    <span role="status" class="sr-only">
      {loading ? loadingText : ''}
    </span>
  );

  if (rest.href !== undefined) {
    const { href, ...anchor } = rest as NativeAnchor;
    return (
      <>
        <a
          {...anchor}
          href={disabled ? undefined : href}
          role={disabled ? 'link' : undefined}
          aria-disabled={inactive ? 'true' : undefined}
          class={classes}
          onClick={handleClick}
        >
          {content}
        </a>
        {status}
      </>
    );
  }

  const { type = 'button', ...button } = rest as NativeButton;
  return (
    <>
      <button
        {...button}
        type={type}
        disabled={disabled}
        aria-disabled={loading ? 'true' : undefined}
        class={classes}
        onClick={handleClick}
      >
        {content}
      </button>
      {status}
    </>
  );
}

export default Button;
