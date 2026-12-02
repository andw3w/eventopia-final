import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { create } from 'zustand';
import { LogoMark } from '@/components/brand/Logo';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { useSession } from '@/store/session';
import { toast } from '@/store/toast';
import { preloadLanding } from '@/routes/landing';

/** How long the farewell overlay holds before the landing page takes over (ms). */
const HOLD_MS = 900;
const HOLD_REDUCED = 900; // same hold: the overlay only fades, and 0.3s read as an instant flash

const useSignOutState = create<{ active: boolean }>(() => ({ active: false }));

const isReduced = () => document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Sign out from anywhere (top bar, mobile sheet): a short "Signing out…" farewell with the logo, then
 * the landing page — at the top, with the intro NOT replaying. The server session is ended and the
 * in-memory user and workspace data are cleared. The workspace entry in history is replaced, so Back
 * can't bring the dashboard back (workspace URLs still require sign-in and redirect to /login).
 */
export function useSignOut() {
  const navigate = useNavigate();
  return useCallback(() => {
    if (useSignOutState.getState().active) return;
    useSignOutState.setState({ active: true });
    void preloadLanding().catch(() => undefined); // ready by the time the overlay lifts
    window.setTimeout(() => {
      // Leave the guarded route first; clearing the user while still on it would redirect to /login.
      navigate('/', { replace: true });
      requestAnimationFrame(() => {
        void useSession.getState().logout();
        window.scrollTo(0, 0);
        window.setTimeout(() => {
          useSignOutState.setState({ active: false });
          toast.info('Signed out', 'See you at the next event!');
        }, 260);
      });
    }, isReduced() ? HOLD_REDUCED : HOLD_MS);
  }, [navigate]);
}

/** The farewell overlay (mounted once in App). */
export function SignOutHost() {
  const active = useSignOutState((s) => s.active);
  const reduced = useReducedMotionPref();
  return (
    <AnimatePresence>
      {active && (
        <motion.div key="bye" role="status" aria-live="polite" data-testid="signout-overlay"
          className="fixed inset-0 z-[95] flex items-center justify-center bg-bg text-ink"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.32, ease: [0.22, 1, 0.36, 1] }}>
          <div className="flex flex-col items-center gap-4">
            <motion.span initial={reduced ? false : { scale: 0.8, opacity: 0, rotate: -30 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="signout-mark inline-flex"><LogoMark size={52} /></motion.span>
            <motion.p className="font-display text-[1.3rem] font-medium tracking-[0.02em]" initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}>
              Signing out…
            </motion.p>
            <motion.span aria-hidden className="h-px w-28 origin-left bg-[#B49574] dark:bg-[#CFB68F]" initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.75, delay: 0.1, ease: [0.65, 0, 0.35, 1] }} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
