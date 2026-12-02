import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';
import { Logo } from '@/components/brand/Logo';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { LANDING_NAV } from './Masthead';
import { REST, ease, lift } from './v3/kit';

/**
 * Footer. It opens with the EVENTOPIA wordmark, drawn in outline and filled with champagne
 * as you scroll in, then ends with the brand and the three link columns.
 */
export function Colophon() {
  const reduced = useReducedMotionPref();
  const col = 'text-[0.78rem] font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne';
  const link = 'l-link text-[0.94rem]';

  // Fill the wordmark from left to right while it moves up through the bottom of the screen.
  const markRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: markRef, offset: ['start 92%', 'end 62%'] });
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 32, restDelta: 0.001 });
  const clip = useTransform(progress, (v) => `inset(-12% ${((1 - v) * 100).toFixed(2)}% -12% 0)`);
  const edgeX = useTransform(progress, (v) => `${(v * 100).toFixed(2)}%`);
  const edgeOpacity = useTransform(progress, [0, 0.04, 0.94, 1], [0, 1, 1, 0]);

  return (
    <footer className="relative overflow-hidden border-t border-ink/[0.08]" style={{ paddingBottom: 'var(--safe-bottom)' }}>
      <div className="l-wrap pt-16 md:pt-20">
        <motion.div ref={markRef} aria-hidden className="l-wordmark-box relative select-none"
          initial={reduced ? false : { opacity: 0, transform: lift(40) }} whileInView={{ opacity: 1, transform: lift(0), transitionEnd: REST }}
          viewport={{ once: true, amount: 0.3 }} transition={{ duration: 1.4, ease }}>
          <p className="l-wordmark">EVENTOPIA</p>
          {reduced ? (
            <p className="l-wordmark l-wordmark-fill absolute inset-0">EVENTOPIA</p>
          ) : (
            <>
              <motion.p className="l-wordmark l-wordmark-fill absolute inset-0" style={{ clipPath: clip }}>EVENTOPIA</motion.p>
              <motion.span className="l-wordmark-edge" style={{ left: edgeX, opacity: edgeOpacity }} />
            </>
          )}
        </motion.div>
      </div>

      <div className="l-wrap">
        <div className="mt-12 grid gap-x-10 gap-y-12 border-t border-ink/[0.08] pb-16 pt-14 md:mt-16 md:grid-cols-12 md:pb-20">
          <div className="md:col-span-5">
            <Logo size={28} />
            <p className="l-display mt-6 max-w-sm text-[1.6rem] leading-[1.25] tracking-[-0.01em]">Every business event, <span className="l-accent">intelligently</span> managed.</p>
            <p className="mt-5 max-w-sm text-[0.92rem] leading-[1.7] text-muted">
              Publish events, review applications, send private RSVP links and check guests in — all in one place.
            </p>
            <p className="mt-8 text-[0.84rem] text-muted">© {new Date().getFullYear()} Eventopia</p>
          </div>
          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-3 md:col-span-7">
            <div>
              <p className={col}>Explore</p>
              <ul className="mt-5 space-y-3">
                {LANDING_NAV.map((n) => <li key={n.id}><a href={`#${n.id}`} className={link}>{n.label}</a></li>)}
              </ul>
            </div>
            <div>
              <p className={col}>Guests</p>
              <ul className="mt-5 space-y-3">
                <li><Link to="/events" className={link}>Browse events</Link></li>
                <li><Link to="/guest/access" className={link}>Open my invitation</Link></li>
                <li><Link to="/status" className={link}>Check an application</Link></li>
                <li><Link to="/privacy" className={link}>Privacy</Link></li>
              </ul>
            </div>
            <div>
              <p className={col}>Hosts</p>
              <ul className="mt-5 space-y-3">
                <li><Link to="/login" className={link}>Sign in</Link></li>
                <li><Link to="/signup" className={link}>Create account</Link></li>
              </ul>
            </div>
          </nav>
        </div>
      </div>
    </footer>
  );
}
