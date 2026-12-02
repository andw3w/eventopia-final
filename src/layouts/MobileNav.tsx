import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { overlay, sheet } from '@/animations/variants';
import { LayoutGrid, LogOut, Moon, Sun, X } from 'lucide-react';
import type { Role } from '@/types';
import { NAV, ROLE_LABEL, flatNav } from './nav';
import { cn } from '@/lib/utils';
import { useSession, useCurrentUser } from '@/store/session';
import { useUI } from '@/store/ui';
import { Avatar } from '@/components/ui/Misc';
import { useIsDark } from '@/components/ui/Charts';
import { markAlertsSeen, useNewAlertCount } from '@/lib/alerts';
import { useSignOut } from '@/components/brand/SignOut';
import { SwitchPill } from '@/components/motion/SwitchPill';

/** Thumb-friendly bottom navigation for phones with a "More" sheet for every other destination. */
export function MobileNav({ role }: { role: Role }) {
  const [more, setMore] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const loc = useLocation();
  const userId = useSession((s) => s.userId);
  const unread = useNewAlertCount(userId);
  const primary = flatNav(role).filter((i) => i.mobile).slice(0, 4);
  const inMore = !primary.some((p) => (p.end ? loc.pathname === p.to : loc.pathname.startsWith(p.to)));

  useEffect(() => setMore(false), [loc.pathname]);
  // Hide the bar while the virtual keyboard is likely open so inputs & submit buttons stay visible
  useEffect(() => {
    const onIn = (e: FocusEvent) => { const t = e.target as HTMLElement; if (t.matches('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select')) setKeyboard(true); };
    const onOut = () => setTimeout(() => { const a = document.activeElement as HTMLElement | null; if (!a || !a.matches('input, textarea, select')) setKeyboard(false); }, 50);
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => { document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut); };
  }, []);

  const items = [...primary.slice(0, 2), ...(primary[2] ? [primary[2]] : []), ...primary.slice(3)];
  return (
    <>
      <nav aria-label="Primary" className={cn('glass-elevated fixed inset-x-0 bottom-0 z-40 border-x-0 border-b-0 border-t transition-transform duration-[var(--motion-medium)] ease-[var(--ease-standard)] md:hidden', keyboard && 'translate-y-full')} style={{ paddingBottom: 'var(--safe-bottom)' }}>
        <ul className="mx-auto grid h-[var(--bottom-nav-h)] max-w-lg grid-cols-5 px-1">
          {items.map((it) => (
            <li key={it.to} className="flex">
              <NavLink to={it.to} end={it.end} onClick={it.badge === 'notifications' ? () => markAlertsSeen(userId) : undefined} className={({ isActive }) => cn('group relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[0.65rem] font-semibold transition-colors duration-[var(--motion-fast)]', isActive ? 'text-gold-ink' : 'text-muted')}>
                {({ isActive }) => it.feature ? (
                  <>
                    <span className={cn('-mt-6 flex h-14 w-14 items-center justify-center rounded-2xl border-4 border-bg shadow-lift transition-[transform,background-color] duration-[var(--motion-standard)] ease-[var(--ease-standard)] group-active:scale-95', isActive ? 'scale-105 bg-forest text-champagne dark:bg-champagne dark:text-forest' : 'bg-champagne text-forest')}><it.icon className="h-6 w-6" /></span>
                    <span className="truncate">{it.short ?? it.label}</span>
                  </>
                ) : (
                  <>
                    {isActive && <SwitchPill layoutId="mnav" className="absolute top-0 h-[3px] w-8 rounded-b-full bg-brand" sheen={false} halo={false} />}
                    <span className="relative"><it.icon className="h-[22px] w-[22px]" aria-hidden />
                      {it.badge === 'notifications' && unread > 0 && <motion.span key={unread} initial={{ scale: 0.5 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 22 }} className="pointer-events-none absolute bottom-[calc(100%-7px)] left-[calc(100%+1px)] flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-danger px-1 text-[0.6rem] font-bold leading-none text-white tabular">{unread}</motion.span>}
                    </span>
                    <span className="max-w-full truncate px-0.5">{it.short ?? it.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
          <li className="flex">
            <button onClick={() => setMore(true)} className={cn('group flex flex-1 flex-col items-center justify-center gap-0.5 text-[0.65rem] font-semibold transition-colors duration-[var(--motion-fast)]', inMore ? 'text-gold-ink' : 'text-muted')} aria-haspopup="dialog" aria-expanded={more}>
              <LayoutGrid className="h-[22px] w-[22px] transition-transform duration-[var(--motion-standard)] group-active:scale-90 group-aria-expanded:rotate-45" />More
            </button>
          </li>
        </ul>
      </nav>
      <MoreSheet open={more} onClose={() => setMore(false)} role={role} />
    </>
  );
}

function MoreSheet({ open, onClose, role }: { open: boolean; onClose: () => void; role: Role }) {
  const user = useCurrentUser();
  const signOut = useSignOut();
  const dark = useIsDark();
  const setUI = useUI((s) => s.set);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current();
    document.addEventListener('keydown', k);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const f = setTimeout(() => closeRef.current?.focus(), 40);
    return () => { clearTimeout(f); document.removeEventListener('keydown', k); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] md:hidden">
          <motion.div className="glass-overlay absolute inset-0" variants={overlay} initial="initial" animate="enter" exit="exit" onClick={onClose} aria-hidden />
          <motion.div role="dialog" aria-modal="true" aria-label="More destinations" variants={sheet} initial="initial" animate="enter" exit="exit"
            className="absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface px-4 pt-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 1rem)' }}>
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line" />
            <div className="mb-4 flex items-center gap-3">
              {user && <Avatar name={user.name} src={user.avatar} size={44} />}
              <div className="min-w-0 flex-1"><p className="truncate font-semibold">{user?.name}</p><p className="text-xs text-muted">{ROLE_LABEL[role]}</p></div>
              <button ref={closeRef} onClick={onClose} className="press flex h-11 w-11 items-center justify-center rounded-xl hover:bg-surface2" aria-label="Close"><X className="h-5 w-5" /></button>
            </div>
            {NAV[role].map((g, i) => (
              <div key={i} className="mb-4">
                {g.label && <p className="eyebrow mb-2">{g.label}</p>}
                <ul className="grid grid-cols-3 gap-2 xs:grid-cols-4">
                  {g.items.map((it) => (
                    <li key={it.to}>
                      <NavLink to={it.to} end={it.end} className={({ isActive }) => cn('press flex h-full min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border p-2 text-center text-[0.7rem] font-semibold leading-tight', isActive ? 'border-gold bg-brand/10 text-gold-ink' : 'border-line bg-surface2/50 text-ink/80')}>
                        <it.icon className="h-5 w-5" />{it.short ?? it.label}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setUI({ theme: dark ? 'light' : 'dark' })} className="press flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold">{dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{dark ? 'Light mode' : 'Dark mode'}</button>
              <button onClick={() => { onClose(); signOut(); }} data-testid="mobile-signout" className="press flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-danger/30 text-sm font-semibold text-danger"><LogOut className="h-4 w-4" />Sign out</button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
