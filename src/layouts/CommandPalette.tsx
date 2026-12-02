import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { overlay, dropdown } from '@/animations/variants';
import { t } from '@/animations/transitions';
import { CalendarDays, CornerDownLeft, Search, User, MapPin, Zap, Moon, Sparkles, Plus, ScanLine, Download, type LucideIcon } from 'lucide-react';
import type { Role } from '@/types';
import { flatNav } from './nav';
import { useData } from '@/store/data';
import { useSession } from '@/store/session';
import { useUI } from '@/store/ui';
import { cn, fmtDate } from '@/lib/utils';
import { catShort } from '@/lib/category';

interface Item { id: string; label: string; sub: string; icon: LucideIcon; group: string; run: () => void }

/** ⌘K command palette — events, attendees, venues, pages and quick actions. */
export function CommandPalette({ open, onClose, role }: { open: boolean; onClose: () => void; role: Role }) {
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Position of the sliding highlight behind the selected result (measured, see below).
  const [hl, setHl] = useState<{ y: number; h: number } | null>(null);
  const navigate = useNavigate();
  const events = useData((s) => s.events);
  const users = useData((s) => s.users);
  const venues = useData((s) => s.venues);
  const userId = useSession((s) => s.userId);
  const setUI = useUI((s) => s.set);
  useEffect(() => { if (open) { setQ(''); setIdx(0); setTimeout(() => inputRef.current?.focus(), 30); } }, [open]);
  // Escape closes the palette wherever focus is (the input's own handler only covers the focused case).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && document.activeElement !== inputRef.current) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const has = (s: string) => !term || s.toLowerCase().includes(term);
    const go = (to: string) => () => navigate(to);
    const base = `/${role}`;
    const staff = role !== 'participant';

    const actions: Item[] = [
      ...(staff ? [
        { id: 'a-new', label: 'Create event', sub: '3-step wizard', icon: Plus, group: 'Actions', run: go(`${base}/events/new`) },
        { id: 'a-scan', label: 'Open scanner', sub: 'Verify passes', icon: ScanLine, group: 'Actions', run: go(`${base}/scanner`) },
        { id: 'a-export', label: 'Export analytics CSV', sub: 'Reports & Analytics', icon: Download, group: 'Actions', run: go(`${base}/analytics?export=csv`) },
      ] : [
        { id: 'a-foryou', label: 'Recommended for me', sub: 'AI match by interests', icon: Sparkles, group: 'Actions', run: go('/guest/access') },
      ]),
      { id: 'a-ai', label: 'Ask the AI Concierge', sub: 'Live answers', icon: Sparkles, group: 'Actions', run: () => setUI({ conciergeOpen: true }) },
      { id: 'a-theme', label: 'Toggle dark mode', sub: 'Appearance', icon: Moon, group: 'Actions', run: () => setUI({ theme: document.documentElement.classList.contains('dark') ? 'light' : 'dark' }) },
    ].filter((a) => has(a.label + a.sub));

    const visible = role === 'participant' ? events.filter((e) => e.status === 'published') : role === 'organizer' ? events.filter((e) => e.status !== 'draft' || e.organizerId === userId) : events;
    const evs: Item[] = visible.filter((e) => has(e.title + e.category + (e.tagline ?? ''))).slice(0, term ? 6 : 4).map((e) => ({
      id: e.id, label: e.title, sub: `${catShort(e.category)} · ${fmtDate(e.date)}`, icon: CalendarDays, group: 'Events',
      run: go(role === 'participant' ? '/guest/access' : `${base}/events/${e.id}`),
    }));
    const people: Item[] = staff && term ? users.filter((u) => u.role === 'participant' && has(`${u.name} ${u.email} ${u.department}`)).slice(0, 5).map((u) => ({
      id: u.id, label: u.name, sub: `${u.jobTitle ?? 'Attendee'} · ${u.department}`, icon: User, group: 'Attendees', run: go(`${base}/attendees?q=${encodeURIComponent(u.name)}`),
    })) : [];
    const rooms: Item[] = venues.filter((v) => !v.partner && has(v.name + v.type)).slice(0, term ? 4 : 0).map((v) => ({
      id: v.id, label: v.name, sub: `${v.type} · ${v.capacity} guests`, icon: MapPin, group: 'Venues', run: go(staff ? `${base}/bookings?venue=${v.id}` : '/guest/access'),
    }));
    const pages: Item[] = flatNav(role).filter((p) => has(p.label)).slice(0, term ? 6 : 8).map((p) => ({ id: p.to, label: p.label, sub: 'Page', icon: p.icon, group: 'Pages', run: go(p.to) }));
    return term ? [...evs, ...people, ...rooms, ...actions, ...pages] : [...actions.slice(0, 4), ...evs, ...pages];
  }, [q, role, events, users, venues, userId, navigate, setUI]);

  useEffect(() => { listRef.current?.querySelector(`[data-i="${idx}"]`)?.scrollIntoView({ block: 'nearest' }); }, [idx]);
  // One highlight element that slides between rows. (It used to be a per-row `layoutId` element, but a
  // layoutId inside the exiting AnimatePresence tree kept the closed palette mounted — invisible, yet
  // blocking every click on the page. Caught by e2e/features.spec.ts.)
  useLayoutEffect(() => {
    if (!open) return;
    const b = listRef.current?.querySelector<HTMLElement>(`[data-i="${idx}"] > button`);
    setHl(b ? { y: b.offsetTop, h: b.offsetHeight } : null);
  }, [open, idx, results]);
  const run = (it: Item) => { onClose(); it.run(); };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center p-3 pt-[calc(var(--safe-top)+0.75rem)] md:pt-[12vh]">
          <motion.div className="glass-overlay absolute inset-0" variants={overlay} initial="initial" animate="enter" exit="exit" onClick={onClose} aria-hidden />
          <motion.div role="dialog" aria-modal="true" aria-label="Command palette" variants={dropdown} initial="initial" animate="enter" exit="exit"
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-champagne/40 bg-surface shadow-lift">
            <div className="flex items-center gap-3 border-b border-sage/30 px-4">
              <Search className="h-5 w-5 text-muted" />
              <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }} placeholder="Search events, attendees, venues, actions…" aria-label="Search"
                className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted/70"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(results.length - 1, i + 1)); }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
                  if (e.key === 'Enter' && results[idx]) run(results[idx]);
                  if (e.key === 'Escape') onClose();
                }} />
              <button onClick={onClose} className="press rounded-md border border-line px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold text-muted">Esc</button>
            </div>
            <ul ref={listRef} className="relative max-h-[60vh] overflow-y-auto p-2" role="listbox">
              {hl && <motion.span className="pointer-events-none absolute inset-x-2 top-0 rounded-xl bg-champagne/15 ring-1 ring-champagne/40" initial={false} animate={{ y: hl.y, height: hl.h }} transition={t.indicator} aria-hidden />}
              {results.map((r, i) => (
                <li key={r.group + r.id} role="option" aria-selected={i === idx} data-i={i}>
                  {(i === 0 || results[i - 1].group !== r.group) && <p className="px-3 pb-1 pt-2 text-[0.62rem] font-bold uppercase tracking-[0.18em] text-muted">{r.group}</p>}
                  <button onMouseEnter={() => setIdx(i)} onClick={() => run(r)} className="relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left active:scale-[0.99]">
                    <span className={cn('relative flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', r.group === 'Actions' ? 'bg-champagne/25 text-gold-ink dark:text-champagne' : 'bg-forest/10 text-forest dark:bg-sage/15 dark:text-sage')}>{r.group === 'Actions' && r.icon === Zap ? <Zap className="h-4 w-4" /> : <r.icon className="h-4 w-4" />}</span>
                    <span className="relative min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.label}</span><span className="block truncate text-xs text-muted">{r.sub}</span></span>
                    {i === idx && <CornerDownLeft className="relative h-4 w-4 text-muted" />}
                  </button>
                </li>
              ))}
              {!results.length && <li className="px-3 py-8 text-center text-sm text-muted">No matches for “{q}”.</li>}
            </ul>
            <div className="flex items-center gap-4 border-t border-sage/30 px-4 py-2 text-[0.68rem] text-muted"><span><kbd className="font-mono">↑↓</kbd> navigate</span><span><kbd className="font-mono">↵</kbd> open</span><span className="ml-auto"><kbd className="font-mono">⌘K</kbd> toggle</span></div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
