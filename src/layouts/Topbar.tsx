import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, CheckCheck, Trash2, ChevronDown, ChevronRight, LogOut, Moon, Search, Sun, Settings, BellOff } from 'lucide-react';
import type { AppNotification, NotificationType, Role } from '@/types';
import { flatNav, groupOf } from './nav';
import { Menu } from '@/components/ui/Menu';
import { Avatar } from '@/components/ui/Misc';
import { LogoMark } from '@/components/brand/Logo';
import { Drawer } from '@/components/ui/Modal';
import { useCurrentUser, useSession, homeFor } from '@/store/session';
import { useData } from '@/store/data';
import { useUI } from '@/store/ui';
import { useIsDark } from '@/components/ui/Charts';
import { cn, relTime } from '@/lib/utils';
import { NOTIFY_META, resolveLink } from '@/lib/notifyMeta';
import { clearAllWithUndo, markAllReadWithUndo, markAlertsSeen } from '@/lib/alerts';
import { Tooltip } from '@/components/animated/Tooltip';
import { useSignOut } from '@/components/brand/SignOut';
import { SwitchPill } from '@/components/motion/SwitchPill';
import { MobileNav } from './MobileNav';

export function Topbar({ role, onSearch }: { role: Role; onSearch: () => void }) {
  const user = useCurrentUser();
  const loc = useLocation();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const dark = useIsDark();
  const setUI = useUI((s) => s.set);
  const base = homeFor(role);
  // Exact match, or a sub-route of any item except the role home (e.g. /organizer/events/new → Events).
  const current = [...flatNav(role)].sort((a, b) => b.to.length - a.to.length).find((i) => loc.pathname === i.to || (i.to !== base && loc.pathname.startsWith(i.to + '/')));
  const group = current ? groupOf(role, current.to) : undefined;
  const sub = useSubCrumb(current?.to);

  return (
    <header className="sticky top-0 z-30 border-b border-sage/35 bg-ivory/85 backdrop-blur-xl backdrop-saturate-150 dark:border-line dark:bg-bg/85" style={{ paddingTop: 'var(--safe-top)' }}>
      <div className="flex h-[60px] items-center gap-2 px-[var(--space-page)] md:h-[68px] md:gap-3">
        <MobileNav role={role} />
        <Link to={base} className="press rounded-xl md:hidden" aria-label="Eventopia — go to dashboard"><LogoMark size={30} /></Link>

        {/* Animated breadcrumb */}
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="flex min-w-0 items-center gap-1.5 text-sm">
            <li className="hidden shrink-0 lg:block"><Link to={base} className="rounded-md text-muted transition-colors hover:text-ink focus-visible:text-ink" data-testid="crumb-home">Eventopia</Link></li>
            {/* Section crumb only where it fits whole (the page eyebrow names the section everywhere else). */}
            {group && <li className="hidden min-w-[5rem] items-center gap-1.5 text-muted [flex-shrink:40] min-[1500px]:flex"><ChevronRight className="h-3.5 w-3.5 shrink-0 text-sage" aria-hidden /><span className="truncate" title={group}>{group}</span></li>}
            <li className="flex min-w-0 items-center gap-1.5 lg:max-w-[24ch] lg:shrink-0 xl:max-w-[30ch]">
              <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-sage lg:block" aria-hidden />
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={current?.to ?? loc.pathname} initial={{ opacity: 0, y: 6, filter: 'blur(2px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)', transitionEnd: { filter: 'none' } }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                  className="truncate font-display text-lg font-semibold text-ink md:text-[1.05rem]" aria-current="page">
                  {current?.label ?? 'Eventopia'}
                </motion.span>
              </AnimatePresence>
              {sub && <span className="hidden min-w-0 items-center gap-1.5 text-muted xl:flex"><ChevronRight className="h-3.5 w-3.5 shrink-0 text-sage" aria-hidden /><span className="truncate">{sub}</span></span>}
            </li>
          </ol>
        </nav>

        <button onClick={onSearch} className="hidden h-10 w-[15rem] items-center gap-2.5 rounded-xl border border-sage/40 bg-surface/80 px-3 text-left text-sm text-muted transition-[border-color,box-shadow] duration-[var(--motion-fast)] hover:border-champagne hover:shadow-soft lg:flex xl:w-[18rem]" aria-label="Open command palette">
          <Search className="h-4 w-4" /><span className="flex-1 truncate">Search or jump to…</span>
          <kbd className="rounded-md border border-sage/40 bg-surface2 px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold">⌘K</kbd>
        </button>
        <button onClick={onSearch} className="press flex h-11 w-11 items-center justify-center rounded-xl text-ink/80 hover:bg-surface2 lg:hidden" aria-label="Search"><Search className="h-5 w-5" /></button>

        <Tooltip label={dark ? 'Light mode' : 'Dark mode'} side="bottom">
          <button onClick={() => setUI({ theme: dark ? 'light' : 'dark' })} className="press hidden h-10 w-10 items-center justify-center overflow-hidden rounded-xl text-ink/80 hover:bg-surface2 md:flex" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
            <motion.span key={dark ? 'sun' : 'moon'} initial={{ rotate: -60, opacity: 0, scale: 0.7 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} transition={{ duration: 0.22, ease: [0, 0, 0.2, 1] }} className="inline-flex">
              {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </motion.span>
          </button>
        </Tooltip>

        <NotificationBell base={base} role={role} />

        <Menu label="Account" trigger={({ toggle, ref, open }) => (
          <button ref={ref} onClick={toggle} aria-expanded={open} className="press hidden items-center gap-2 rounded-xl p-1 pr-2 hover:bg-surface2 md:flex" aria-label="Account menu">
            {user && <Avatar name={user.name} src={user.avatar} size={34} className="ring-2 ring-champagne/50" />}
            <ChevronDown className="chev h-4 w-4 text-muted" />
          </button>
        )} items={[
          { label: 'Settings', icon: Settings, onSelect: () => navigate(`${base}/settings`) },
          { label: 'Sign out', icon: LogOut, danger: true, onSelect: signOut },
        ]} />
      </div>
    </header>
  );
}

/** Third breadcrumb level for detail routes (event title / "New"). */
function useSubCrumb(base?: string) {
  const loc = useLocation();
  const events = useData((s) => s.events);
  if (!base) return null;
  const rest = loc.pathname.slice(base.length).split('/').filter(Boolean);
  if (!rest.length) return null;
  if (rest[0] === 'new') return 'New event';
  const e = events.find((x) => x.id === rest[0]);
  return e ? (rest[1] === 'edit' ? `Edit · ${e.title}` : e.title) : null;
}

// ---------------------------------------------------------------- Notifications
export const NOTIFY_GROUPS: { id: string; label: string; types: NotificationType[] }[] = [
  { id: 'registrations', label: 'Registrations', types: ['registration', 'approval', 'rejection', 'ticket'] },
  { id: 'messages', label: 'Messages', types: ['message'] },
  { id: 'capacity', label: 'Capacity', types: ['capacity', 'attendance'] },
  { id: 'budget', label: 'Budget', types: ['budget'] },
  { id: 'schedule', label: 'Schedule', types: ['schedule', 'venue', 'reminder'] },
];

function NotificationBell({ base, role }: { base: string; role: Role }) {
  const userId = useSession((s) => s.userId);
  const all = useData((s) => s.notifications);
  const markRead = useData((s) => s.markRead);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('all');
  const mine = useMemo(() => all.filter((n) => n.userId === userId), [all, userId]);
  const unread = mine.filter((n) => !n.read).length;
  const path = `${base}/notifications`;
  const prevUnread = useRef(unread);
  const [nudge, setNudge] = useState(0);
  useEffect(() => { if (unread > prevUnread.current) setNudge((n) => n + 1); prevUnread.current = unread; }, [unread]);
  // Opening the panel acknowledges everything in it, so the sidebar Alerts badge clears too.
  useEffect(() => { if (open) markAlertsSeen(userId); }, [open, mine.length, userId]);
  const groups = [{ id: 'all', label: 'All', types: [] as NotificationType[] }, ...NOTIFY_GROUPS];
  const inGroup = (n: AppNotification, g: string) => g === 'all' || NOTIFY_GROUPS.find((x) => x.id === g)?.types.includes(n.type);
  const list = mine.filter((n) => inGroup(n, tab)).slice(0, 30);
  const [cleared, setCleared] = useState(false); // empty-state copy right after "Clear all"
  useEffect(() => { if (mine.length) setCleared(false); }, [mine.length]);

  return (
    <>
      <button onClick={() => setOpen(true)} className="press relative flex h-11 w-11 items-center justify-center rounded-xl text-ink/80 hover:bg-surface2" aria-label={`Notifications, ${unread} unread`} aria-haspopup="dialog" data-testid="bell">
        <Bell key={nudge} className={cn('h-5 w-5', nudge > 0 && 'bell-nudge')} />
        <AnimatePresence>
          {unread > 0 && <motion.span key="count" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }} className="absolute right-1 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-champagne px-1 font-mono text-[0.6rem] font-bold text-forest ring-2 ring-ivory dark:ring-bg">{unread > 9 ? '9+' : unread}</motion.span>}
        </AnimatePresence>
      </button>
      <Drawer open={open} onClose={() => setOpen(false)}
        title={<span className="flex items-center gap-2">Notifications
          <AnimatePresence initial={false}>{unread > 0 && <motion.span key="new" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -4 }} transition={{ duration: 0.18 }} className="rounded-full bg-champagne/25 px-2 py-0.5 font-mono text-xs text-gold-ink" data-testid="notif-new">{unread} new</motion.span>}</AnimatePresence>
        </span>}
        footer={<Link to={path} onClick={() => setOpen(false)} className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-forest text-sm font-semibold text-ivory dark:bg-champagne dark:text-forest">Open notification center<ChevronRight className="h-4 w-4" aria-hidden /></Link>}>
        {/* Bulk actions: read (primary, left) and clear (destructive, right) — separate, each with its own state. */}
        <div className="-mt-1 mb-3 flex items-center justify-between gap-2" role="toolbar" aria-label="Notification actions">
          <button type="button" data-testid="notif-mark-all" onClick={() => markAllReadWithUndo(userId)} aria-disabled={!unread || undefined}
            className={cn('notif-act group relative flex h-9 items-center gap-2 overflow-hidden rounded-full border px-3.5 text-[0.8rem] font-semibold',
              unread ? 'border-champagne/55 bg-champagne/[0.12] text-ink hover:border-champagne hover:bg-champagne/[0.2]' : 'border-line/70 text-muted')}>
            <AnimatePresence mode="popLayout" initial={false}>
              {unread ? (
                <motion.span key="todo" className="flex items-center gap-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}>
                  <CheckCheck className="h-4 w-4 text-gold" aria-hidden />Mark all as read
                </motion.span>
              ) : (
                <motion.span key="done" className="flex items-center gap-2" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}>
                  <Check className="h-4 w-4 text-sage" aria-hidden />All caught up
                </motion.span>
              )}
            </AnimatePresence>
          </button>
          <button type="button" data-testid="notif-clear-all" onClick={() => { if (clearAllWithUndo(userId)) setCleared(true); }} aria-disabled={!mine.length || undefined}
            aria-label="Clear all notifications"
            className="notif-act flex h-9 items-center gap-2 rounded-full border border-transparent px-3 text-[0.8rem] font-semibold text-danger aria-[disabled]:text-muted aria-[disabled]:hover:border-transparent aria-[disabled]:hover:bg-transparent [&:not([aria-disabled])]:hover:border-danger/30 [&:not([aria-disabled])]:hover:bg-danger/[0.08]">
            <Trash2 className="h-4 w-4" aria-hidden />Clear all
          </button>
        </div>
        <div className="no-scrollbar -mx-1 mb-4 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Notification categories">
          {groups.map((g) => {
            const c = mine.filter((n) => !n.read && inGroup(n, g.id)).length;
            return (
              <button key={g.id} role="tab" aria-selected={tab === g.id} onClick={() => setTab(g.id)} className={cn('relative flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-semibold', tab === g.id ? 'text-ivory dark:text-forest' : 'text-muted hover:text-ink')}>
                {tab === g.id && <SwitchPill layoutId="notif-tab" className="absolute inset-0 rounded-full bg-forest dark:bg-champagne" />}
                <span className="relative">{g.label}</span>{c > 0 && <span className={cn('relative rounded-full px-1.5 font-mono text-[0.6rem]', tab === g.id ? 'bg-champagne text-forest' : 'bg-champagne/25 text-gold-ink')}>{c}</span>}
              </button>
            );
          })}
        </div>
        <AnimatePresence mode="popLayout" initial={false}>
          {list.length ? (
            <motion.ul key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 18, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }} className="space-y-2" data-testid="notif-list">
              {list.map((n) => {
                const m = NOTIFY_META[n.type];
                return (
                  <li key={n.id}>
                    <button onClick={() => { markRead(n.id); setOpen(false); const to = resolveLink(n.link, role); if (to) navigate(to); }}
                      className={cn('notif-row flex w-full gap-3 rounded-xl border p-3 text-left hover:border-champagne', n.read ? 'border-line/70 bg-surface' : 'border-champagne/50 bg-champagne/[0.08]')}>
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', m.color)}><m.icon className="h-4 w-4" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2"><span className="truncate text-sm font-semibold">{n.title}</span><span data-on={!n.read} className="notif-dot h-2 w-2 shrink-0 rounded-full bg-champagne" aria-label={n.read ? undefined : 'unread'} aria-hidden={n.read || undefined} /></span>
                        <span className="line-clamp-2 text-xs text-muted">{n.message}</span>
                        <span className="mt-1 flex items-center gap-2 text-[0.68rem] text-muted/80"><span className="rounded bg-surface2 px-1.5 py-0.5 font-medium">{m.label}</span>{relTime(n.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </motion.ul>
          ) : (
            <motion.div key={`empty-${tab}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1], delay: 0.06 }} className="flex flex-col items-center py-14 text-center text-sm text-muted" data-testid="notif-empty">
              <BellOff className="mb-3 h-8 w-8 text-sage" />{cleared ? 'All clear — new alerts will appear here.' : 'Nothing here yet.'}
            </motion.div>
          )}
        </AnimatePresence>
      </Drawer>
    </>
  );
}
