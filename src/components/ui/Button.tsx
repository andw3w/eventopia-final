import { forwardRef, useImperativeHandle, useLayoutEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'lime' | 'outline' | 'soft';
export type Size = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

export const buttonClass = (variant: Variant = 'primary', size: Size = 'md', extra?: string) =>
  cn(
    'btn relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold',
    'disabled:opacity-50 aria-[busy=true]:opacity-90',
    'focus-visible:outline-none focus-visible:ring-[length:var(--focus-ring-width)] focus-visible:ring-gold/80 focus-visible:ring-offset-2 focus-visible:ring-offset-bg dark:focus-visible:ring-champagne/80',
    {
      primary: 'btn-raise sheen bg-brand text-brand-ink shadow-sm hover:brightness-110 dark:hover:brightness-95',
      secondary: 'bg-surface text-ink border border-line hover:bg-surface2 hover:border-ink/20',
      outline: 'border border-gold/60 text-gold-ink hover:bg-brand/5 dark:border-lime/50',
      ghost: 'text-ink/80 hover:bg-surface2 hover:text-ink',
      soft: 'bg-brand/10 text-gold-ink hover:bg-brand/15 dark:bg-lime/10',
      danger: 'btn-raise bg-danger text-white hover:brightness-110',
      lime: 'btn-raise sheen bg-champagne text-forest hover:brightness-105 shadow-sm',
    }[variant],
    {
      sm: 'h-9 rounded-lg px-3 text-[0.8125rem]',
      md: 'h-11 rounded-xl px-4 text-sm',
      lg: 'h-12 rounded-xl px-6 text-[0.95rem]',
      icon: 'h-11 w-11 rounded-xl',
      'icon-sm': 'h-9 w-9 rounded-lg',
    }[size],
    extra,
  );

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  /** Label shown while loading, e.g. "Saving…". Defaults to the normal label. */
  loadingText?: ReactNode;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, loadingText, icon, className, children, disabled, type = 'button', style, onClick, ...rest },
  ref,
) {
  // Preserve the button's resting width while loading so the layout never shifts.
  const inner = useRef<HTMLButtonElement>(null);
  const restWidth = useRef<number>();
  useImperativeHandle(ref, () => inner.current as HTMLButtonElement);
  useLayoutEffect(() => { if (!loading && inner.current) restWidth.current = inner.current.offsetWidth; });
  const iconOnly = size === 'icon' || size === 'icon-sm';
  return (
    <button
      ref={inner} type={type} className={buttonClass(variant, size, className)}
      // Stay focusable while busy (no focus loss), but ignore clicks → no duplicate submissions.
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={loading ? (e) => e.preventDefault() : onClick}
      style={loading && restWidth.current ? { ...style, minWidth: restWidth.current } : style}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : icon}
      {iconOnly && loading ? null : loading && loadingText ? loadingText : children}
    </button>
  );
});

export function ButtonLink({ variant = 'primary', size = 'md', className, icon, children, ...rest }: LinkProps & { variant?: Variant; size?: Size; icon?: ReactNode }) {
  return (
    <Link className={buttonClass(variant, size, className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}
