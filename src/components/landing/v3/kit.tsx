import { Fragment, startTransition, useRef, useState, useEffect, type ReactNode, type ElementType } from 'react';
import { motion, useInView, useScroll, useTransform, type MotionStyle } from 'framer-motion';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { cn } from '@/lib/utils';
import { bootDone, onBootDone } from '@/boot';
import { useMediaQuery } from '@/hooks/useMedia';

/**
 * Landing v3 motion kit — one vocabulary for the whole page.
 *  ease   : long ease-out for entrances (nothing bounces)
 *  easeIO : symmetric ease for scroll-driven / travelling motion
 *  dur    : quick (hover) · base (reveals) · slow (headlines) · cine (signature moments)
 *  stagger: words 45 ms · items 80 ms
 * Everything collapses to the composed final state under reduced motion.
 */
export const ease = [0.22, 1, 0.36, 1] as const;
export const easeIO = [0.65, 0, 0.35, 1] as const;
export const dur = { quick: 0.3, base: 0.75, slow: 1.05, cine: 1.4 } as const;
export const stagger = { words: 0.045, items: 0.08 } as const;
/**
 * Perf (round 9): once a reveal has finished, drop the spent focus filter (`blur(0px)` still costs a
 * filter effect node / compositing work every frame) and the layer hint. Visually identical end state.
 */
export const SETTLED = { filter: 'none', willChange: 'auto' } as const;
/**
 * Perf (compositor entrances): framer-motion only hands an animation to the compositor (WAAPI) when it targets
 * `transform` / `opacity` / `filter` / `clipPath` as whole properties. Shorthands like `y` / `rotate` are
 * ticked from JavaScript every frame on the main thread (style write → recalc → paint). So entrances
 * animate the full transform string instead — the same values, order (translate → rotate), easing and timing,
 * so they look identical, but they keep running smoothly even while the main thread is busy.
 * `rest` ends with `transform: none`, exactly the inline style framer leaves after a shorthand animation.
 */
export const lift = (y: number | string, extra = '') => `translateY(${typeof y === 'number' ? `${y}px` : y})${extra ? ` ${extra}` : ''}`;
export const REST = { transform: 'none' } as const;

/**
 * True once the intro starts leaving (hero/masthead entrances wait for it).
 * Perf: the switch is a transition, so the hero / masthead re-render is built in small interruptible slices
 * and the intro's fade keeps getting its frames; the entrances start at the commit, a frame or two later.
 */
export function useBootReady() {
  const [ready, setReady] = useState(bootDone);
  useEffect(() => onBootDone(() => startTransition(() => setReady(true))), []);
  return ready;
}

/**
 * Headline that reveals word by word: each word rises out of its own mask with a slight tilt and
 * a soft focus pull. `*word*` marks an accent (italic champagne foil that catches a light sweep once
 * revealed). The mask is a clip-path extended below/around the box, so descenders (g, y) and italic
 * overhangs are never clipped. Screen readers get the plain sentence.
 */
export function Heading({ text, as: Tag = 'h2', className, id, delay = 0, onMount, play }: {
  text: string; as?: ElementType; className?: string; id?: string; delay?: number; onMount?: boolean; play?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const reduced = useReducedMotionPref();
  const show = reduced || (play ?? (onMount || seen));
  const [lit, setLit] = useState(false);
  const plain = text.replace(/\*/g, '').replace(/\s*\|\s*/g, ' ');
  // Lines are split on "|" so headlines break exactly where they were designed to.
  const lines = text.split('|').map((l) => l.trim().split(' '));
  let k = 0;
  useEffect(() => {
    if (!show) return;
    const id = window.setTimeout(() => setLit(true), (delay + k * stagger.words + 0.5) * 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show]);
  return (
    <Tag ref={ref} id={id} className={cn('l-display', className)} aria-label={plain}>
      {lines.map((words, li) => (
        <span key={li} className="block" aria-hidden>
          {words.map((w, wi) => {
            const accent = w.startsWith('*');
            const word = w.replace(/\*/g, '');
            const i = k++;
            return (
              <Fragment key={wi}>
                <span className="inline-block align-bottom" style={{ clipPath: 'inset(-0.25em -0.3em -0.32em -0.3em)' }}>
                  <motion.span className={cn('inline-block will-change-transform', accent && 'l-accent', accent && lit && 'is-lit')}
                    initial={reduced ? false : { transform: lift('125%', 'rotate(5deg)'), opacity: 0.001, filter: 'blur(6px)' }}
                    animate={show ? { transform: lift('0%', 'rotate(0deg)'), opacity: 1, filter: 'blur(0px)', transitionEnd: { ...SETTLED, ...REST } } : undefined}
                    transition={{ duration: dur.slow, ease, delay: delay + i * stagger.words }}>
                    {word}
                  </motion.span>
                </span>
                {wi < words.length - 1 && ' '}
              </Fragment>
            );
          })}
        </span>
      ))}
    </Tag>
  );
}

/** Chapter marker: "02" · a hairline that draws itself · label. Gives every section the same opening beat. */
export function Chapter({ n, children, className, center }: { n: string; children: ReactNode; className?: string; center?: boolean }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.8 });
  const reduced = useReducedMotionPref();
  const show = reduced || seen;
  return (
    <p ref={ref} className={cn('l-eyebrow', center && 'justify-center', className)}>
      <motion.span className="tabular-nums" initial={reduced ? false : { opacity: 0, transform: lift(8) }} animate={show ? { opacity: 1, transform: lift(0), transitionEnd: REST } : undefined} transition={{ duration: dur.base, ease }}>{n}</motion.span>
      <motion.span initial={reduced ? false : { opacity: 0, transform: 'translateX(-6px)' }} animate={show ? { opacity: 1, transform: 'translateX(0px)', transitionEnd: REST } : undefined} transition={{ duration: dur.base, ease, delay: 0.3 }}>{children}</motion.span>
    </p>
  );
}

/** Fade + rise + soft focus on first view, with a stagger index. */
export function Rise({ children, className, i = 0, delay = 0, y = 26, as = 'div', amount = 0.3, style }: {
  children: ReactNode; className?: string; i?: number; delay?: number; y?: number; as?: 'div' | 'li' | 'p' | 'article' | 'span'; amount?: number; style?: MotionStyle;
}) {
  const reduced = useReducedMotionPref();
  const M = motion[as] as typeof motion.div;
  return (
    <M className={className} style={style}
      initial={reduced ? false : { opacity: 0, transform: lift(y), filter: 'blur(4px)' }} whileInView={{ opacity: 1, transform: lift(0), filter: 'blur(0px)', transitionEnd: { filter: 'none', ...REST } }}
      viewport={{ once: true, amount }} transition={{ duration: dur.base, ease, delay: delay + Math.min(i, 10) * stagger.items }}>
      {children}
    </M>
  );
}

/**
 * Image unveiled by a soft wipe (clip-path from the bottom) while the picture settles from a gentle
 * zoom — like a photograph surfacing. Optional scroll parallax moves the image inside its frame.
 */
export function Photo({ src, srcSet, sizes, alt = '', className, imgClassName, delay = 0, parallax = 0, eager, rounded = 'rounded-[26px]' }: {
  src: string; srcSet?: string; sizes?: string; alt?: string; className?: string; imgClassName?: string; delay?: number; parallax?: number; eager?: boolean; rounded?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionPref();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const py = useTransform(scrollYProgress, [0, 1], [`${-parallax}%`, `${parallax}%`]);
  // No parallax on phones (small screens scroll fast; the wipe + settle is enough there).
  const wide = useMediaQuery('(min-width: 768px)');
  return (
    <motion.div ref={ref} className={cn('relative overflow-hidden', rounded, className)}
      initial={reduced ? false : { clipPath: 'inset(18% 0% 0% 0%)', opacity: 0.2 }} whileInView={{ clipPath: 'inset(0% 0% 0% 0%)', opacity: 1 }}
      viewport={{ once: true, amount: 0.2 }} transition={{ duration: dur.cine, ease, delay }}>
      <motion.div className="absolute inset-[-8%]" style={reduced || !parallax || !wide ? undefined : { y: py }}>
        <motion.img src={src} srcSet={srcSet} sizes={sizes} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async"
          className={cn('h-full w-full object-cover', imgClassName)}
          initial={reduced ? false : { scale: 1.18 }} whileInView={{ scale: 1 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 1.8, ease, delay }} />
      </motion.div>
    </motion.div>
  );
}
