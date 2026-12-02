/**
 * Motion primitives — the signature interactions of the Eventopia studio UI.
 *
 *  • <SpotlightTiltCard>  cursor-tracked perspective tilt (clamped ±4°); no cursor light
 *                         + champagne border luminescence. Pointer position is written straight to CSS
 *                         variables (no React re-render per move); tilt runs on springs.
 *  • <MagneticButton>     primary / champagne actions that pull toward the cursor inside a proximity
 *                         radius (useSpring stiffness 250, damping 18) with a sheen sweep on hover.
 *  • <MagneticLink>       the same, rendered as a router link.
 *  • <LiveDot>            breathing "live" indicator.
 *
 * Everything is transform/opacity only and switches off for touch input and reduced motion.
 */
import { forwardRef, useRef, type ButtonHTMLAttributes, type CSSProperties, type ElementType, type PointerEvent, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import { motion, useSpring } from 'framer-motion';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useReducedMotionPref } from '@/animations/MotionProvider';

const TILT = 4; // degrees
const tiltSpring = { stiffness: 260, damping: 24, mass: 0.6 };

export interface SpotlightTiltCardProps {
  children: ReactNode;
  className?: string;
  /** Disable the 3D tilt (keep the spotlight) — e.g. for very wide cards. */
  tilt?: boolean;
  /** Visual tone: default warm-white Bento, or a dark Forest panel. */
  tone?: 'default' | 'forest' | 'plain';
  as?: 'div' | 'section' | 'article' | 'li';
  style?: CSSProperties;
  [key: `data-${string}`]: string | undefined;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  role?: string;
}

export function SpotlightTiltCard({ children, className, tilt = true, tone = 'default', as = 'section', style, ...rest }: SpotlightTiltCardProps) {
  const ref = useRef<HTMLElement>(null);
  const rect = useRef<DOMRect | null>(null);
  const reduced = useReducedMotionPref();
  const rx = useSpring(0, tiltSpring);
  const ry = useSpring(0, tiltSpring);
  const M = motion[as] as ElementType;

  const onEnter = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    rect.current = ref.current?.getBoundingClientRect() ?? null;
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return;
    const el = ref.current;
    const r = rect.current ?? el?.getBoundingClientRect();
    if (!el || !r) return;
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    if (tilt && !reduced) {
      rx.set(Math.max(-TILT, Math.min(TILT, (0.5 - py) * TILT * 2)));
      ry.set(Math.max(-TILT, Math.min(TILT, (px - 0.5) * TILT * 2)));
    }
  };
  const onLeave = () => { rect.current = null; rx.set(0); ry.set(0); };

  return (
    <M
      ref={ref}
      onPointerEnter={onEnter} onPointerMove={onMove} onPointerLeave={onLeave}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 1100, ...style }}
      className={cn('spotlight-card relative', tone === 'forest' ? 'bento-forest' : tone === 'default' ? 'bento' : '', className)}
      {...rest}
    >
      {children}
    </M>
  );
}

type MagVariant = 'forest' | 'champagne' | 'outline' | 'ghost';
type MagSize = 'sm' | 'md' | 'lg';

export const magneticClass = (variant: MagVariant = 'forest', size: MagSize = 'md', extra?: string) => cn(
  'sheen relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold',
  'transition-[background-color,box-shadow,color,border-color] duration-[var(--motion-fast)] disabled:pointer-events-none disabled:opacity-50',
  {
    forest: 'bg-forest text-ivory shadow-[0_1px_2px_rgb(var(--c-shadow)/0.18),0_10px_24px_-12px_rgb(var(--c-forest)/0.7)] hover:shadow-[0_0_0_1px_rgb(var(--c-champagne)/0.55),0_14px_30px_-12px_rgb(var(--c-forest)/0.8)] dark:bg-champagne dark:text-forest',
    champagne: 'bg-champagne text-forest shadow-[0_1px_2px_rgb(var(--c-shadow)/0.12),0_10px_24px_-12px_rgb(var(--c-champagne)/0.9)] hover:shadow-[0_0_0_1px_rgb(var(--c-forest)/0.25),0_14px_30px_-12px_rgb(var(--c-champagne)/1)]',
    outline: 'border border-sage/60 bg-surface text-ink hover:border-champagne hover:bg-surface2',
    ghost: 'text-ink/80 hover:bg-surface2 hover:text-ink',
  }[variant],
  { sm: 'h-9 rounded-lg px-3.5 text-[0.8125rem]', md: 'h-11 rounded-xl px-5 text-sm', lg: 'h-12 rounded-xl px-6 text-[0.95rem]' }[size],
  extra,
);

function useMagnet(strength: number) {
  const reduced = useReducedMotionPref();
  const x = useSpring(0, { stiffness: 250, damping: 18 });
  const y = useSpring(0, { stiffness: 250, damping: 18 });
  const zone = useRef<HTMLSpanElement>(null);
  const onMove = (e: PointerEvent) => {
    if (reduced || e.pointerType === 'touch' || !zone.current) return;
    const r = zone.current.getBoundingClientRect();
    x.set((e.clientX - (r.left + r.width / 2)) * strength);
    y.set((e.clientY - (r.top + r.height / 2)) * strength);
  };
  const onLeave = () => { x.set(0); y.set(0); };
  return { x, y, zone, onMove, onLeave };
}

export interface MagneticButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: MagVariant;
  size?: MagSize;
  icon?: ReactNode;
  loading?: boolean;
  /** 0–1: how far the button follows the cursor. */
  strength?: number;
  /** Extra proximity radius (px) around the button that already attracts it. */
  radius?: number;
  wrapperClassName?: string;
  /** Stretch to the parent's full width (compensates for the magnetic padding). */
  fullWidth?: boolean;
  /** Success state: the spinner hands over to a check (e.g. signed in, now leaving). */
  done?: boolean;
}

export const MagneticButton = forwardRef<HTMLButtonElement, MagneticButtonProps>(function MagneticButton(
  { variant = 'forest', size = 'md', icon, loading, done, strength = 0.28, radius = 14, className, wrapperClassName, fullWidth, children, disabled, ...rest }, ref,
) {
  const m = useMagnet(strength);
  return (
    // The wrapper's padding is the magnetic proximity zone; the negative margin keeps layout unchanged.
    <span ref={m.zone} onPointerMove={m.onMove} onPointerLeave={m.onLeave} className={cn(fullWidth ? 'flex' : 'inline-flex', wrapperClassName)} style={{ padding: radius, margin: -radius, width: fullWidth ? `calc(100% + ${radius * 2}px)` : undefined }}>
      <motion.button ref={ref} style={{ x: m.x, y: m.y }} className={magneticClass(variant, size, cn('w-full', className))} disabled={disabled || loading || done} aria-busy={loading || undefined} {...(rest as object)}>
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : done ? <motion.span initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }} className="inline-flex"><Check className="h-4 w-4" strokeWidth={2.6} aria-hidden /></motion.span> : icon}
        <span className="relative inline-flex items-center gap-1.5">{children}</span>
      </motion.button>
    </span>
  );
});

const MotionLink = motion.create(Link);

export function MagneticLink({ variant = 'forest', size = 'md', icon, className, children, strength = 0.28, radius = 14, wrapperClassName, style: _style, ...rest }: LinkProps & { variant?: MagVariant; size?: MagSize; icon?: ReactNode; strength?: number; radius?: number; wrapperClassName?: string }) {
  const m = useMagnet(strength);
  return (
    <span ref={m.zone} onPointerMove={m.onMove} onPointerLeave={m.onLeave} className={cn('inline-flex', wrapperClassName)} style={{ padding: radius, margin: -radius }}>
      <MotionLink data-press to={rest.to} style={{ x: m.x, y: m.y }} className={magneticClass(variant, size, cn('w-full', className))} {...(rest as object)}>
        {icon}<span className="relative">{children}</span>
      </MotionLink>
    </span>
  );
}

/** Breathing live indicator. */
export function LiveDot({ className, tone = 'champagne' }: { className?: string; tone?: 'champagne' | 'success' | 'sage' }) {
  const c = tone === 'success' ? 'bg-success' : tone === 'sage' ? 'bg-sage' : 'bg-champagne';
  return (
    <span className={cn('relative inline-flex h-2 w-2', className)} aria-hidden>
      <span className={cn('absolute inset-0 animate-pulseDot rounded-full opacity-60', c)} />
      <span className={cn('relative inline-flex h-2 w-2 rounded-full', c)} />
    </span>
  );
}
