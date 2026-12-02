import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import type { Role } from '@/types';
import { NAV, ROLE_LABEL, activeNavTo } from './nav';
import { cn } from '@/lib/utils';
import { useData } from '@/store/data';
import { useSession, useCurrentUser } from '@/store/session';
import { useUI } from '@/store/ui';
import { Avatar } from '@/components/ui/Misc';
import { useIsDark } from '@/components/ui/Charts';
import { markAlertsSeen, useNewAlertCount } from '@/lib/alerts';
import { useSignOut } from '@/components/brand/SignOut';

/** Website-style navigation drawer for phones; desktop keeps the persistent sidebar. */
export function MobileNav({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const user = useCurrentUser();
  const userId = useSession((s) => s.userId);
  const unread = useNewAlertCount(userId);
  const pending = useData((s) => role === 'admin'
    ? s.users.filter((u) => u.role === 'organizer' && u.review === 'pending').length
    : s.registrations.filter((r) => r.status === 'pending' && s.events.find((e) => e.id === r.eventId)?.organizerId === userId).length);
  const signOut = useSignOut();
  const dark = useIsDark();
  const setUI = useUI((s) => s.set);
  const active = activeNavTo(role, loc.pathname);
  const closeRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focus = window.setTimeout(() => closeRef.current?.focus(), 40);
    return () => {
      window.clearTimeout(focus);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (triggerRef.current) triggerRef.current.focus();
      else previous?.focus();
    };
  }, [open]);

  const badgeOf = (item: (typeof NAV)[Role][number]['items'][number]) =>
    item.badge === 'notifications' ? unread : item.badge === 'pending' ? pending : 0;

  return (
    <>
      <div className="md:hidden">
        <button ref={triggerRef} type="button" onClick={() => setOpen(true)} aria-label="Open navigation"
          aria-haspopup="dialog" aria-expanded={open} aria-controls="mobile-navigation"
          className="press flex h-11 w-11 items-center justify-center rounded-xl text-ink/80 hover:bg-surface2">
          <Menu className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {open && (
            <div className="fixed inset-0 z-[60]">
              <motion.button type="button" aria-label="Close navigation" onClick={() => setOpen(false)}
                className="absolute inset-0 bg-black/40 backdrop-blur-[2px]"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
              <motion.aside id="mobile-navigation" role="dialog" aria-modal="true" aria-label="Mobile navigation"
                initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
                transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-y-0 left-0 flex w-[min(22rem,88vw)] flex-col border-r border-line bg-surface shadow-lift"
                style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}>
                <div className="flex items-center gap-3 border-b border-line px-4 py-4">
                  {user && <Avatar name={user.name} src={user.avatar} size={44} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{user?.name}</p>
                    <p className="text-xs text-muted">{ROLE_LABEL[role]}</p>
                  </div>
                  <button ref={closeRef} type="button" onClick={() => setOpen(false)}
                    className="press flex h-11 w-11 items-center justify-center rounded-xl hover:bg-surface2" aria-label="Close">
                    <X className="h-5 w-5" aria-hidden />
                  </button>
                </div>
                <nav aria-label="Workspace" className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                  {NAV[role].map((group, index) => (
                    <section key={group.label ?? index} className="mb-4 last:mb-0">
                      {group.label && <h2 className="eyebrow mb-2 px-3">{group.label}</h2>}
                      <ul className="space-y-1">
                        {group.items.map((item) => {
                          const count = badgeOf(item);
                          return (
                            <li key={item.to}>
                              <NavLink to={item.to} end={item.end}
                                onClick={() => {
                                  setOpen(false);
                                  if (item.badge === 'notifications') markAlertsSeen(userId);
                                }}
                                aria-current={active === item.to ? 'page' : undefined}
                                className={({ isActive }) => cn('press flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium',
                                  isActive ? 'bg-brand/10 text-gold-ink' : 'text-ink/80 hover:bg-surface2')}>
                                <item.icon className="h-[18px] w-[18px] shrink-0" aria-hidden />
                                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                                {count > 0 && <span className="rounded-full bg-champagne/30 px-2 py-0.5 text-xs font-semibold tabular">{count > 99 ? '99+' : count}</span>}
                              </NavLink>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </nav>
                <div className="grid grid-cols-2 gap-2 border-t border-line p-3">
                  <button onClick={() => setUI({ theme: dark ? 'light' : 'dark' })}
                    className="press flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold">
                    {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}{dark ? 'Light mode' : 'Dark mode'}
                  </button>
                  <button onClick={() => { setOpen(false); signOut(); }} data-testid="mobile-signout"
                    className="press flex min-h-11 items-center justify-center gap-2 rounded-xl border border-danger/30 text-sm font-semibold text-danger">
                    <LogOut className="h-4 w-4" />Sign out
                  </button>
                </div>
              </motion.aside>
            </div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
