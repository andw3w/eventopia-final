/**
 * AI Event Concierge — asks Gemini using role-scoped, privacy-filtered server context. Local system
 * answers remain available as an explicit fallback if the model endpoint is unavailable.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useSpring } from 'framer-motion';
import { ArrowUpRight, Send, Sparkles, X } from 'lucide-react';
import type { Role } from '@/types';
import { TIER_SHORT } from '@/types';
import { useUI } from '@/store/ui';
import { useData, type DataState } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { computeKpis, ledger, opsInsights, recommendFor, scopeEvents, venueOccupancy } from '@/lib/studio';
import { eventPhase, isUpcoming, sortByDate } from '@/lib/selectors';
import { cn, fmtDate, fmtTime, money, timeToMin, todayYMD } from '@/lib/utils';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { assistantApi } from '@/api/assistant';
import { errorMessage } from '@/api/client';

interface Msg { id: number; from: 'ai' | 'me'; text: string; links?: { label: string; to: string }[] }
type Ask = { id: string; label: string };

const CHIPS: Record<Role, Ask[]> = {
  admin: [
    { id: 'events', label: 'Events' }, { id: 'pending', label: 'Approvals' }, { id: 'checkin', label: 'Attendance' },
    { id: 'next', label: 'Schedules' }, { id: 'rooms', label: 'Venues' }, { id: 'budget', label: 'Budgets' },
  ],
  organizer: [
    { id: 'events', label: 'Events' }, { id: 'pending', label: 'Approvals' }, { id: 'checkin', label: 'Attendance' },
    { id: 'next', label: 'Schedules' }, { id: 'rooms', label: 'Venues' }, { id: 'budget', label: 'Budgets' },
  ],
  participant: [
    { id: 'recommend', label: 'Recommend events for me' }, { id: 'mynext', label: 'My next event' }, { id: 'vip', label: 'Where can I go VIP?' }, { id: 'next', label: 'What’s on now?' },
  ],
};

function answer(id: string, s: DataState, role: Role, userId: string): Omit<Msg, 'id' | 'from'> {
  const base = `/${role}`;
  const events = role === 'participant' ? s.events : scopeEvents(s.events, role, userId);
  const me = s.users.find((u) => u.id === userId);
  switch (id) {
    case 'events': {
      const live = events.filter((e) => eventPhase(e) === 'live');
      const upcoming = events.filter((e) => e.status === 'published' && isUpcoming(e)).sort(sortByDate);
      const drafts = events.filter((e) => e.status === 'draft').length;
      const next = upcoming.length ? ` Next up: ${upcoming.slice(0, 3).map((e) => `${e.title} (${fmtDate(e.date, 'MMM d')})`).join(', ')}.` : '';
      return {
        text: `${events.length} event${events.length === 1 ? '' : 's'} in your workspace: ${live.length} live, ${upcoming.length} upcoming, ${drafts} draft.${next}`,
        links: [{ label: 'Open events', to: `${base}/events` }],
      };
    }
    case 'checkin': {
      const k = computeKpis(s, events);
      if (!k.expected) return { text: 'No events are running today in your portfolio, so there is nothing to check in yet.' };
      return { text: `Today ${k.checkedIn} of ${k.expected} confirmed guests have arrived — a ${Math.round(k.checkinRate * 100)}% check-in rate.${k.checkinRate < 0.5 ? ' Doors are still filling; consider opening a second scan lane.' : ' Flow looks healthy.'}`, links: [{ label: 'Open scanner', to: `${base}/scanner` }] };
    }
    case 'rooms': {
      const occ = venueOccupancy(s).sort((a, b) => b.rate - a.rate);
      const top = occ[0];
      if (!top || !top.current) return { text: 'Every room is quiet right now. The next activity starts ' + (occ.find((o) => o.next)?.next ? `at ${fmtTime(occ.find((o) => o.next)!.next!.startTime)}.` : 'later.'), links: [{ label: 'Venues', to: `${base}/bookings` }] };
      return { text: `${top.venue.name} is the fullest at ${top.current}/${top.capacity} (${Math.round(top.rate * 100)}%)${top.running ? ` for “${top.running.title}”` : ''}. ${occ.slice(1).filter((o) => o.current).map((o) => `${o.venue.name} ${Math.round(o.rate * 100)}%`).join(', ') || 'Other rooms are empty.'}`, links: [{ label: 'Venues', to: `${base}/bookings` }] };
    }
    case 'budget': {
      const up = events.filter((e) => isUpcoming(e) && e.status === 'published');
      const risky = up.map((e) => ({ e, spent: s.expenses.filter((x) => x.eventId === e.id).reduce((a, x) => a + x.amount, 0) })).filter((x) => x.e.budget && x.spent / x.e.budget >= 0.85).sort((a, b) => b.spent / b.e.budget - a.spent / a.e.budget);
      const l = ledger(s, up);
      if (!risky.length) return { text: `Nothing is above the 85% alert line. Upcoming events have used ${money(l.actual, { compact: true })} of ${money(l.planned, { compact: true })} (${Math.round(l.use * 100)}%).`, links: [{ label: 'Budget ledger', to: `${base}/budget` }] };
      return { text: `${risky.length} event${risky.length > 1 ? 's are' : ' is'} above 85%: ${risky.map((x) => `${x.e.title} at ${Math.round((x.spent / x.e.budget) * 100)}%`).join('; ')}. The biggest overrun is usually Speakers or Production/AV.`, links: [{ label: 'Review ledger', to: `${base}/budget?event=${risky[0].e.id}` }] };
    }
    case 'pending': {
      const ids = new Set(events.map((e) => e.id));
      const p = s.registrations.filter((r) => r.status === 'pending' && ids.has(r.eventId));
      if (!p.length) return { text: 'Inbox zero — no registrations are waiting for approval.' };
      const by = Object.entries(p.reduce<Record<string, number>>((a, r) => ((a[r.eventId] = (a[r.eventId] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
      return { text: `${p.length} request${p.length > 1 ? 's' : ''} pending: ${by.slice(0, 3).map(([id, n]) => `${s.events.find((e) => e.id === id)?.title} (${n})`).join(', ')}. Select them in the attendee table and approve in one go.`, links: [{ label: 'Review pending', to: `${base === '/participant' ? '/organizer' : base}/attendees?f=pending` }] };
    }
    case 'next': {
      const today = todayYMD();
      const m = new Date().getHours() * 60 + new Date().getMinutes();
      const sess = s.sessions.filter((x) => x.date >= today).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
      const now = sess.find((x) => x.date === today && timeToMin(x.startTime) <= m && m <= timeToMin(x.endTime));
      const nxt = sess.find((x) => x.date > today || timeToMin(x.startTime) > m);
      const parts = [];
      if (now) parts.push(`Now: “${now.title}” with ${now.speaker} in ${s.venues.find((v) => v.id === now.venueId)?.name} (${now.attended}/${now.capacity} in the room).`);
      if (nxt) parts.push(`Next: “${nxt.title}” ${nxt.date === today ? 'at' : `on ${fmtDate(nxt.date, 'EEE MMM d')} at`} ${fmtTime(nxt.startTime)}, ${nxt.track}.`);
      return { text: parts.join(' ') || 'No sessions are scheduled.', links: [{ label: 'Schedule', to: role === 'participant' ? '/guest/access' : `${base}/schedule` }] };
    }
    case 'insight': {
      const ins = opsInsights(s, events, base).slice(0, 3);
      if (!ins.length) return { text: 'Everything is on track. A good moment to publish next month’s evaluation forms.' };
      return { text: ins.map((x, i) => `${i + 1}. ${x.title} — ${x.detail}`).join('\n'), links: ins.filter((x) => x.to).slice(0, 2).map((x) => ({ label: x.title.length > 26 ? x.title.slice(0, 25) + '…' : x.title, to: x.to! })) };
    }
    case 'recommend': {
      if (!me) return { text: 'Sign in to get recommendations.' };
      const recs = recommendFor(s, me).slice(0, 3);
      if (!recs.length) return { text: 'You are already registered for everything upcoming — impressive.' };
      return { text: `Based on ${(me.interests ?? []).join(', ') || 'your history'}: ${recs.map((r) => `${r.event.title} (${r.score}% match — ${r.reasons[0] ?? 'new for you'})`).join('; ')}.`, links: recs.slice(0, 2).map((r) => ({ label: r.event.title.split(' ').slice(0, 3).join(' '), to: '/guest/access' })) };
    }
    case 'mynext': {
      const mine = s.registrations.filter((r) => r.userId === userId && r.status === 'approved').map((r) => ({ r, e: s.events.find((e) => e.id === r.eventId)! })).filter((x) => x.e && isUpcoming(x.e)).sort((a, b) => sortByDate(a.e, b.e));
      const n = mine[0];
      if (!n) return { text: 'You have no confirmed upcoming events yet.', links: [{ label: 'Browse events', to: '/guest/access' }] };
      return { text: `${n.e.title} — ${fmtDate(n.e.date, 'EEEE, MMM d')} at ${fmtTime(n.e.startTime)}, ${s.venues.find((v) => v.id === n.e.venueId)?.name}. Your ${TIER_SHORT[n.r.tier ?? 'general']} pass is ${n.r.ticketCode}.`, links: [{ label: 'Open pass', to: '/guest/access' }] };
    }
    case 'vip': {
      const v = s.events.filter((e) => e.status === 'published' && isUpcoming(e) && (e.vipSeats ?? 0) > 0).map((e) => ({ e, left: (e.vipSeats ?? 0) - s.registrations.filter((r) => r.eventId === e.id && r.tier === 'vip' && (r.status === 'approved' || r.status === 'pending')).length })).filter((x) => x.left > 0);
      if (!v.length) return { text: 'VIP Access Passes are sold out across upcoming events.' };
      return { text: `VIP Access Passes remain for ${v.slice(0, 4).map((x) => `${x.e.title} (${x.left} left, ${money(x.e.prices?.vip ?? 0)})`).join('; ')}.`, links: [{ label: 'Browse', to: '/guest/access' }] };
    }
  }
  return { text: '' };
}

function route(text: string, role: Role): string {
  const t = text.toLowerCase();
  if (role === 'participant') {
    if (/vip|champagne/.test(t)) return 'vip';
    if (/recommend|suggest|for me|interest/.test(t)) return 'recommend';
    if (/my|pass|ticket/.test(t)) return 'mynext';
    return 'next';
  }
  if (/check.?in|arriv|scan/.test(t)) return 'checkin';
  if (/room|venue|full|capacity|occup/.test(t)) return 'rooms';
  if (/budget|spend|cost|money|over/.test(t)) return 'budget';
  if (/pending|approv|request/.test(t)) return 'pending';
  if (/session|schedule|next|now|agenda/.test(t)) return 'next';
  if (/event|draft|publish|upcoming|live/.test(t)) return 'events';
  return 'insight';
}

function renderAssistantText(text: string) {
  return text.split(/(\*\*[\s\S]+?\*\*)/g).map((part, index) => {
    const bold = /^\*\*([\s\S]+)\*\*$/.exec(part);
    return bold ? <strong key={index}>{bold[1]}</strong> : part.replace(/\*\*/g, '');
  });
}

export function Concierge({ role }: { role: Role }) {
  const open = useUI((s) => s.conciergeOpen);
  const set = useUI((s) => s.set);
  const me = useCurrentUser();
  const navigate = useNavigate();
  const reduced = useReducedMotionPref();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [typing, setTyping] = useState(false);
  const [input, setInput] = useState('');
  const seq = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const x = useSpring(0, { stiffness: 250, damping: 18 });
  const y = useSpring(0, { stiffness: 250, damping: 18 });

  useEffect(() => {
    if (open && !msgs.length) setMsgs([{ id: ++seq.current, from: 'ai', text: role === 'participant'
      ? `Hello ${me?.name.split(' ')[0] ?? 'there'} — I can help with your Eventopia events and passes. What would you like to know?`
      : `Hello ${me?.name.split(' ')[0] ?? 'there'} — I can help with your current Eventopia data. What would you like to work on: events, approvals, attendance, schedules, venues, or budgets?` }]);
  }, [open, msgs.length, me?.name, role]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: reduced ? 'auto' : 'smooth' }); }, [msgs, typing, reduced]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && set({ conciergeOpen: false });
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, set]);

  const ask = async (id: string, label: string) => {
    setMsgs((m) => [...m, { id: ++seq.current, from: 'me', text: label }]);
    setTyping(true);
    const local = answer(id, useData.getState(), role, me?.id ?? '');
    try {
      const { reply } = await assistantApi.chat({
        surface: 'concierge',
        message: label,
        history: msgs.slice(-8).map((m) => ({ role: m.from === 'ai' ? 'assistant' : 'user', text: m.text })),
      });
      setTyping(false);
      setMsgs((m) => [...m, { id: ++seq.current, from: 'ai', text: reply, links: local.links }]);
    } catch (error) {
      setTyping(false);
      setMsgs((m) => [...m, {
        id: ++seq.current,
        from: 'ai',
        text: `${local.text}\n\nAI is unavailable: ${errorMessage(error)}`,
        links: local.links,
      }]);
    }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); const v = input.trim(); if (!v) return; setInput(''); ask(route(v, role), v); };

  return (
    <>
      {/* Floating magnetic trigger */}
      <span className="fixed bottom-[calc(var(--safe-bottom)+1rem)] right-1 z-fab p-3 md:bottom-4 md:right-4"
        onPointerMove={(e) => { if (reduced || e.pointerType === 'touch') return; const r = e.currentTarget.getBoundingClientRect(); x.set((e.clientX - r.left - r.width / 2) * 0.3); y.set((e.clientY - r.top - r.height / 2) * 0.3); }}
        onPointerLeave={() => { x.set(0); y.set(0); }}>
        <motion.button style={{ x, y }} onClick={() => set({ conciergeOpen: !open })} aria-expanded={open} aria-label={open ? 'Close AI Concierge' : 'Open AI Concierge'} data-testid="concierge-btn"
          className="sheen relative flex h-12 w-12 items-center md:h-14 md:w-14 justify-center rounded-full bg-forest text-champagne shadow-[0_0_0_1px_rgb(var(--c-champagne)/0.5),0_18px_40px_-14px_rgb(21_23_23/0.85)] dark:bg-champagne dark:text-forest">
          <span className="absolute inset-0 animate-pulseDot rounded-full ring-2 ring-champagne/40" aria-hidden />
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={open ? 'x' : 's'} initial={{ rotate: -45, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 45, opacity: 0 }} transition={{ duration: 0.18 }} className="relative inline-flex">
              {open ? <X className="h-5 w-5 md:h-6 md:w-6" /> : <Sparkles className="h-5 w-5 md:h-6 md:w-6" />}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </span>

      <AnimatePresence>
        {open && (
          <motion.section role="dialog" aria-label="AI Event Concierge" initial={{ opacity: 0, y: 18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.97 }} transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
            className="fixed inset-x-3 bottom-[calc(var(--safe-bottom)+5rem)] z-fab flex max-h-[min(34rem,calc(100dvh-12rem))] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-champagne/40 bg-surface shadow-lift md:inset-x-auto md:bottom-24 md:right-6 md:w-[24rem]">
            <header className="flex items-center gap-3 bg-forest px-4 py-3.5 text-ivory dark:bg-panel">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-champagne text-forest"><Sparkles className="h-4 w-4" /></span>
              <div className="min-w-0 flex-1"><p className="font-display text-base font-semibold leading-tight">AI Concierge</p><p className="text-[0.7rem] text-ivory/65">Gemini uses role-scoped event summaries</p></div>
              <button onClick={() => set({ conciergeOpen: false })} className="press flex h-9 w-9 items-center justify-center rounded-lg text-ivory/75 hover:bg-ivory/10" aria-label="Close"><X className="h-4 w-4" /></button>
            </header>
            <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
              {msgs.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className={cn('flex', m.from === 'me' ? 'justify-end' : 'justify-start')}>
                  <div className={cn('max-w-[85%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[0.84rem] leading-relaxed', m.from === 'me' ? 'rounded-br-md bg-forest text-ivory dark:bg-champagne dark:text-forest' : 'rounded-bl-md border border-sage/35 bg-surface2/70 text-ink')}>
                    {m.from === 'ai' ? renderAssistantText(m.text) : m.text}
                    {m.links && <div className="mt-2 flex flex-wrap gap-1.5">{m.links.map((l) => <button key={l.to + l.label} onClick={() => { navigate(l.to); set({ conciergeOpen: false }); }} className="inline-flex items-center gap-1 rounded-full border border-champagne/60 bg-surface px-2.5 py-1 text-[0.72rem] font-semibold text-gold-ink hover:bg-champagne/15 dark:text-champagne">{l.label}<ArrowUpRight className="h-3 w-3" /></button>)}</div>}
                  </div>
                </motion.div>
              ))}
              {typing && (
                <div className="flex gap-1 rounded-2xl rounded-bl-md border border-sage/35 bg-surface2/70 px-3.5 py-3 w-fit" aria-label="Concierge is typing">
                  {[0, 1, 2].map((i) => <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-gold" animate={{ y: [0, -4, 0] }} transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.12 }} />)}
                </div>
              )}
            </div>
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-t border-sage/30 px-3 pt-3">
              {CHIPS[role].map((c) => <button key={c.id} onClick={() => ask(c.id, c.label)} disabled={typing} className="shrink-0 rounded-full border border-sage/50 bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-champagne hover:bg-champagne/10 disabled:opacity-50">{c.label}</button>)}
            </div>
            <form onSubmit={submit} className="flex items-center gap-2 p-3">
              <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about the live event…" aria-label="Message the concierge" className="h-11 min-w-0 flex-1 rounded-xl border border-sage/50 bg-surface px-3 text-sm outline-none focus:border-champagne" />
              <button type="submit" disabled={!input.trim() || typing} className="press flex h-11 w-11 items-center justify-center rounded-xl bg-forest text-ivory disabled:opacity-40 dark:bg-champagne dark:text-forest" aria-label="Send"><Send className="h-4 w-4" /></button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  );
}

