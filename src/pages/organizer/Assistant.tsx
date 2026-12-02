import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sparkles, Send, RotateCcw, Building2, Wallet, ListChecks, CalendarClock, CheckCircle2, AlertCircle, ChevronDown, Info, Heart, Presentation, Trophy, Mic2, Bot } from 'lucide-react';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useMyEvents } from '@/hooks/useMyEvents';
import { PageHeader, Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Select, Textarea } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { LogoMark } from '@/components/brand/Logo';
import { respond, scenarioFromCategory, SCENARIOS, type Ctx, type RecCard, type Reply, type Scenario } from '@/lib/assistant';
import { addDaysYMD, cn, fmtDate, money, todayYMD } from '@/lib/utils';
import { toast } from '@/store/toast';
import { Collapse } from '@/components/animated/Collapse';
import { assistantApi } from '@/api/assistant';
import { errorMessage } from '@/api/client';

type Msg = { id: string; role: 'user' | 'bot'; text: string; reply?: Reply };
const KIND = { venue: { icon: Building2, label: 'Venue' }, budget: { icon: Wallet, label: 'Budget' }, plan: { icon: ListChecks, label: 'Planning' }, schedule: { icon: CalendarClock, label: 'Schedule' } } as const;
const STARTERS: { s: Scenario; icon: typeof Heart; prompt: string }[] = [
  { s: 'wedding', icon: Heart, prompt: 'Product launch for 150 guests with a ₱3.5M budget — which venue and package?' },
  { s: 'seminar', icon: Presentation, prompt: 'Shareholder meeting for 120 guests next month. Venue and schedule?' },
  { s: 'sports', icon: Trophy, prompt: 'Two-day sales training for 40 people — give me a planning checklist and budget' },
  { s: 'conference', icon: Mic2, prompt: 'Industry conference for 200 delegates, ₱5M budget. Best dates and venue?' },
];

/** Conversation for this visit only (memory — cleared on reload, never written to browser storage). */
let history: Msg[] = [];
const load = (): Msg[] => history;

export default function Assistant() {
  const me = useCurrentUser()!;
  const nav = useNavigate();
  const mine = useMyEvents();
  const { venues, events, reservations, setBudget, createTasksBatch, team } = useData();
  const [msgs, setMsgs] = useState<Msg[]>(load);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [link, setLink] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const linked = mine.find((e) => e.id === link);
  const lastCtx = [...msgs].reverse().find((m) => m.reply)?.reply?.ctx;

  useEffect(() => { history = msgs.slice(-30); }, [msgs]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs.length, typing]);

  const ask = async (text: string) => {
    const t = text.trim();
    if (!t || typing) return;
    setInput('');
    setMsgs((m) => [...m, { id: crypto.randomUUID?.() ?? String(Date.now()), role: 'user', text: t }]);
    setTyping(true);
    let prev: Ctx | undefined = lastCtx;
    if (linked && !prev) prev = { scenario: scenarioFromCategory(linked.category), pax: linked.maxParticipants, budget: linked.budget || null, date: linked.date >= todayYMD() ? linked.date : null, hours: SCENARIOS[scenarioFromCategory(linked.category)].hours };
    const planned = respond(t, { venues, events, reservations }, prev);
    let responseText = planned.text;
    try {
      const { reply } = await assistantApi.chat({
        surface: 'planning',
        message: t,
        history: msgs.slice(-8).map((m) => ({ role: m.role === 'bot' ? 'assistant' : 'user', text: m.text })),
      });
      responseText = reply;
    } catch (error) {
      responseText += `\n\nAI is unavailable: ${errorMessage(error)} The venue and planning cards below are generated from your current Eventopia data.`;
    }
    const reply = { ...planned, text: responseText };
    setMsgs((m) => [...m, { id: String(Date.now()) + 'b', role: 'bot', text: responseText, reply }]);
    setTyping(false);
  };

  const act = (c: RecCard, r: Reply) => {
    if (c.kind === 'venue' || c.kind === 'schedule') {
      const q = new URLSearchParams({ reserve: c.meta?.venueId ?? '', pax: String(r.ctx.pax), title: linked?.title ?? `${SCENARIOS[r.ctx.scenario].label} (planned with assistant)` });
      if (c.meta?.date) q.set('date', c.meta.date);
      nav(`/organizer/bookings?${q}`);
    } else if (c.kind === 'budget') {
      if (!linked) return toast.info('Link an event first', 'Choose one of your events in “Planning for” to apply this budget.');
      setBudget(linked.id, c.meta!.budget!, me.id);
      toast.success('Budget applied', `${linked.title} → ${money(c.meta!.budget!)}`, { label: 'Open budget', onClick: () => nav(`/organizer/budget?event=${linked.id}`) });
    } else if (c.kind === 'plan') {
      if (!linked) return toast.info('Link an event first', 'Choose one of your events in “Planning for” to add these tasks.');
      const base = linked.date;
      // The whole plan is one change (one request), validated by the server as a unit.
      createTasksBatch(linked.id, c.meta!.tasks!.map((t, i) => { const dl = addDaysYMD(base, -t.daysBefore); return { title: t.title, priority: t.priority, assigneeId: team[i % team.length]?.id ?? '', deadline: dl < todayYMD() ? todayYMD() : dl, status: 'todo' as const, description: 'Suggested by the planning assistant.' }; }), me.id);
      toast.success(`${c.meta!.tasks!.length} tasks added`, linked.title, { label: 'View board', onClick: () => nav(`/organizer/tasks?event=${linked.id}`) });
    }
  };
  const actionLabel = (c: RecCard) => (c.kind === 'venue' ? 'Request reservation' : c.kind === 'schedule' ? 'Reserve this date' : c.kind === 'budget' ? 'Apply to event budget' : 'Add to task board');

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
      <PageHeader eyebrow="Outcomes" title={<span className="flex items-center gap-2">AI Planning Assistant <Badge tone="lime">Gemini assisted</Badge></span>}
        description="Ask about venues, budgets, planning checklists or schedules. Gemini answers with role-scoped Eventopia context; recommendation cards are calculated from your live venues and bookings."
        actions={<>
          <Select value={link} onChange={(e) => setLink(e.target.value)} aria-label="Planning for"><option value="">Planning for: a new event</option>{mine.filter((e) => e.status !== 'cancelled').map((e) => <option key={e.id} value={e.id}>Planning for: {e.title}</option>)}</Select>
          <Button variant="secondary" icon={<RotateCcw className="h-4 w-4" />} disabled={!msgs.length} onClick={() => setMsgs([])}>New chat</Button>
        </>} />

      <div className="flex-1 space-y-5 pb-4" aria-live="polite">
        {!msgs.length && (
          <div className="mx-auto max-w-3xl py-6 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-forest shadow-lift"><LogoMark size={40} /></div>
            <h2 className="font-display text-2xl font-semibold">What are you planning?</h2>
            <p className="mt-1 text-sm text-muted">Mention the type of event, headcount, budget (₱) and date — I'll recommend venues, packages, plans and schedules.</p>
            <div className="mt-6 grid gap-3 text-left sm:grid-cols-2">
              {STARTERS.map((s) => (
                <button key={s.s} onClick={() => ask(s.prompt)} className="hover-lift card-flat flex gap-3 p-4 text-left">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-gold-ink dark:bg-lime/10"><s.icon className="h-5 w-5" /></span>
                  <span><span className="block text-xs font-semibold uppercase tracking-wider text-muted">{SCENARIOS[s.s].label}</span><span className="text-sm">{s.prompt}</span></span>
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m) => m.role === 'user' ? (
          <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex justify-end gap-2">
            <p className="max-w-[85%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-sm text-brand-ink">{m.text}</p>
            <Avatar name={me.name} src={me.avatar} size={32} className="hidden sm:flex" />
          </motion.div>
        ) : (
          <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2">
            <span className="mt-0.5 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-forest sm:flex"><Bot className="h-4 w-4 text-lime" /></span>
            <div className="min-w-0 flex-1 space-y-3">
              <p className="max-w-3xl rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-2.5 text-sm">{m.text}</p>
              {m.reply && <>
                <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">{m.reply.cards.map((c, i) => <Card key={c.id} c={c} i={i} action={actionLabel(c)} onAct={() => act(c, m.reply!)} />)}</div>
                <div className="flex flex-wrap gap-2">{m.reply.followUps.map((f) => <button key={f} onClick={() => ask(f)} className="chip tap-target">{f}</button>)}</div>
              </>}
            </div>
          </motion.div>
        ))}
        {typing && <div className="flex items-center gap-2 pl-0 sm:pl-10" role="status" aria-label="Assistant is thinking"><span className="flex gap-1 rounded-2xl border border-line bg-surface px-4 py-3">{[0, 1, 2].map((i) => <motion.span key={i} className="h-2 w-2 rounded-full bg-sage" animate={{ opacity: [0.3, 1, 0.3] }} transition={{ duration: 1, repeat: Infinity, delay: i * 0.18 }} />)}</span><span className="text-xs text-muted">Matching against venues & calendar…</span></div>}
        <div ref={endRef} />
      </div>

      <form onSubmit={(e) => { e.preventDefault(); void ask(input); }} className="sticky bottom-[calc(var(--bottom-nav-h,0px)+0.5rem)] z-10 mt-auto rounded-2xl border border-line bg-surface p-2 shadow-lift md:bottom-4">
        <div className="flex items-end gap-2">
          <Textarea rows={1} value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void ask(input); } }} placeholder={linked ? `Ask about “${linked.title}”…` : 'e.g. Seminar for 150 on Dec 10, budget ₱1.7M — venue and plan?'} aria-label="Message the planning assistant" className="max-h-32 min-h-[44px] resize-none border-0 bg-transparent shadow-none focus:ring-0" />
          <Button type="submit" size="icon" aria-label="Send" disabled={!input.trim() || typing}><Send className="h-4 w-4" /></Button>
        </div>
        <p className="flex items-center gap-1.5 px-2 pt-1 text-[0.7rem] text-muted"><Info className="h-3 w-3" /> Gemini answers + system-calculated recommendations · prices are estimates · {linked ? `linked to ${linked.title} (${fmtDate(linked.date, 'MMM d')})` : 'link an event above to apply budgets and tasks'}</p>
      </form>
    </div>
  );
}

function Card({ c, i, action, onAct }: { c: RecCard; i: number; action: string; onAct: () => void }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const K = KIND[c.kind];
  const tone = c.score >= 80 ? 'text-success' : c.score >= 60 ? 'text-warning' : 'text-danger';
  return (
    <motion.article initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className="card-flat flex flex-col overflow-hidden">
      <div className="flex items-start gap-3 p-4">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface2 text-gold-ink"><K.icon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5"><span className="text-[0.65rem] font-semibold uppercase tracking-wider text-muted">{K.label}</span>{c.badge && <Badge tone={c.badge === 'Recommended' || c.badge === 'Start here' ? 'lime' : 'neutral'}>{c.badge}</Badge>}</div>
          <h3 className="mt-0.5 font-semibold leading-snug">{c.title}</h3>
        </div>
        <div className="shrink-0 text-right"><p className={cn('font-display text-2xl font-semibold leading-none tabular', tone)}>{c.score}<span className="text-sm">%</span></p><p className="text-[0.65rem] text-muted">match</p></div>
      </div>
      <p className="px-4 text-sm text-muted">{c.description}</p>
      <div className="mt-3 flex items-baseline justify-between gap-2 px-4"><p className="font-display text-xl font-semibold tabular">{c.price ? money(c.price) : '—'}</p><p className="truncate text-right text-[0.7rem] text-muted">{c.priceNote}</p></div>
      <p className={cn('mx-4 mt-2 flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium', c.availability.ok ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning')}>{c.availability.ok ? <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> : <AlertCircle className="h-3.5 w-3.5 shrink-0" />}<span className="truncate">{c.availability.text}</span></p>
      <ul className="mt-3 space-y-1 px-4 text-xs">{c.reasons.map((r) => <li key={r} className="flex gap-2"><Sparkles className="mt-0.5 h-3 w-3 shrink-0 text-gold" />{r}</li>)}</ul>
      <Collapse open={open} id={detailsId} className="mx-4">
        <dl className="mt-3 divide-y divide-line/70 rounded-lg bg-surface2/70 px-3 text-xs">{c.details.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium capitalize">{v}</dd></div>)}</dl>
      </Collapse>
      <div className="mt-auto flex items-center gap-2 p-4 pt-3">
        <Button variant="ghost" size="sm" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={detailsId}>Details <ChevronDown className="chev h-3.5 w-3.5" aria-hidden /></Button>
        <Button size="sm" variant="soft" className="ml-auto" onClick={onAct} disabled={c.kind !== 'budget' && c.kind !== 'plan' && !c.meta?.venueId}>{action}</Button>
      </div>
    </motion.article>
  );
}
