import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isFixture } from '@/lib/seating';
import { FloorItem, useWidth } from '@/components/seating/FloorItem';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight, ArrowUpRight, Bell, CalendarPlus, CheckCircle2, Clock, Inbox, MailOpen, Send, Sparkles, Ticket, TriangleAlert, UserCheck, Users,
} from 'lucide-react';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useSeo } from '@/hooks/useSeo';
import { useMyEvents, recommendations, rsvpOf } from '@/lib/organizer';
import { eventPhase, eventStats, isUpcoming } from '@/lib/selectors';
import { eventPhoto, photoSrc, photoXs } from '@/lib/eventImages';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { cn, fmtDate, fmtTime, relTime, timeRange } from '@/lib/utils';
import type { CampusEvent } from '@/types';

const ease = [0.22, 1, 0.36, 1] as const;

function greeting(d = new Date()) {
  const h = d.getHours();
  return h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/**
 * Organizer dashboard — "Nocturne" bento. Tonight/next event with a countdown ring, KPI tiles,
 * RSVP funnel, seating preview, the assistant's reminders and recent activity. Every tile links to
 * the page where you act on it.
 */
export default function OrganizerDashboard() {
  const me = useCurrentUser()!;
  useSeo({ title: 'Dashboard' });
  const s = useData();
  const mine = useMyEvents();
  const reduced = useReducedMotionPref();
  const ids = useMemo(() => new Set(mine.map((e) => e.id)), [mine]);
  const upcoming = mine.filter((e) => e.status === 'published' && isUpcoming(e));
  const next = upcoming[0];
  const regs = s.registrations.filter((r) => ids.has(r.eventId));
  const upIds = new Set(upcoming.map((e) => e.id));
  const upRegs = regs.filter((r) => upIds.has(r.eventId));
  const pending = regs.filter((r) => r.status === 'pending').length;
  const awaiting = upRegs.filter((r) => rsvpOf(r) === 'invited').length;
  const confirmed = upRegs.filter((r) => rsvpOf(r) === 'accepted').length;
  const today = new Date().toISOString().slice(0, 10);
  const checkedToday = regs.filter((r) => r.checkedInAt?.slice(0, 10) === today).length;

  // RSVP funnel across upcoming events (invitations issued with a live state)
  const invs = s.invitations.filter((i) => upIds.has(i.eventId) && !i.revokedAt);
  const regOf = (id: string) => s.registrations.find((r) => r.id === id);
  const accepted = invs.filter((i) => { const r = regOf(i.registrationId); return !!r && rsvpOf(r) === 'accepted'; }).length;
  const declinedN = invs.filter((i) => { const r = regOf(i.registrationId); return !!r && r.rsvp === 'declined'; }).length;
  // accepted/declined guests have necessarily opened their link (pre-invitation registrations count as opened)
  const funnel = { invited: invs.length, opened: invs.filter((i) => i.openedAt || i.response || i.migrated).length, accepted, declined: declinedN };
  const recs = useMemo(() => recommendations(s, mine), [s, mine]);
  const activity = s.activities.filter((a) => a.actorId === me.id || mine.some((e) => a.message.includes(e.title))).slice(0, 7);
  const unread = s.notifications.filter((n) => n.userId === me.id && !n.read).length;
  const seatEvent = upcoming.find((e) => s.tables.some((t) => t.eventId === e.id));

  const tile = (i: number) => ({ initial: reduced ? false as const : { opacity: 0, y: 22 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.7, ease, delay: 0.05 + i * 0.05 } });

  return (
    <div className="mx-auto max-w-[1400px]">
      <motion.header {...tile(0)} className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[0.72rem] font-bold uppercase tracking-[0.22em] text-gold-ink dark:text-champagne">{fmtDate(today, 'EEEE, d MMMM')}</p>
          <h1 className="mt-1.5 font-display text-[clamp(1.9rem,4vw,2.8rem)] leading-tight text-ink">{greeting()}, <em className="foil italic">{me.name.split(' ')[0]}</em></h1>
          <p className="mt-1 text-muted">{upcoming.length ? `${upcoming.length} upcoming event${upcoming.length > 1 ? 's' : ''}${pending ? ` · ${pending} application${pending > 1 ? 's' : ''} to review` : ''}` : 'No upcoming events yet — create your first one.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/organizer/invitations?invite=1" className="pill-ghost !h-11"><Send className="h-4 w-4" aria-hidden />Invite guests</Link>
          <Link to="/organizer/events/new" className="pill-champagne !h-11 !px-5 !text-[0.92rem]"><CalendarPlus className="h-4 w-4" aria-hidden />New event</Link>
        </div>
      </motion.header>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* Tonight / next */}
        <motion.section {...tile(1)} className="lg:col-span-7" aria-labelledby="next-title">
          {next ? <NextEventCard e={next} /> : (
            <Panel className="flex h-full flex-col items-center justify-center py-14 text-center">
              <CalendarPlus className="h-10 w-10 text-gold dark:text-champagne" aria-hidden />
              <h2 id="next-title" className="mt-4 font-display text-2xl text-ink">Your stage is empty</h2>
              <p className="mt-1 max-w-sm text-muted">Create an event, choose “Application required” or “Invite only”, and publish when you’re ready.</p>
              <Link to="/organizer/events/new" className="pill-champagne mt-6 !h-11 !text-[0.92rem]">Create an event</Link>
            </Panel>
          )}
        </motion.section>

        {/* KPIs */}
        <div className="grid grid-cols-2 gap-4 lg:col-span-5">
          <Kpi i={2} icon={Inbox} label="Applications to review" value={pending} to="/organizer/applications" tone={pending ? 'champagne' : 'muted'} />
          <Kpi i={3} icon={MailOpen} label="Awaiting RSVP" value={awaiting} to="/organizer/invitations?status=invited" tone="sage" />
          <Kpi i={4} icon={Users} label="Confirmed guests" value={confirmed} to="/organizer/attendees" tone="sage" sub={upcoming.length ? `across ${upcoming.length} events` : undefined} />
          <Kpi i={5} icon={UserCheck} label="Checked in today" value={checkedToday} to="/organizer/attendance" tone="champagne" />
        </div>

        {/* Funnel */}
        <motion.section {...tile(6)} className="lg:col-span-7" aria-labelledby="funnel-title">
          <Panel>
            <PanelHead id="funnel-title" title="RSVP funnel" sub="Invitations for upcoming events" to="/organizer/invitations" cta="Invitations" />
            <Funnel {...funnel} />
          </Panel>
        </motion.section>

        {/* Seating preview */}
        <motion.section {...tile(7)} className="lg:col-span-5" aria-labelledby="seat-title">
          <Panel className="h-full">
            <PanelHead id="seat-title" title="Seating" sub={seatEvent ? seatEvent.title : 'No seating plan yet'} to={`/organizer/seating${seatEvent ? `?event=${seatEvent.id}` : ''}`} cta="Open plan" />
            {seatEvent ? <SeatPreview eventId={seatEvent.id} /> : <p className="py-8 text-center text-sm text-muted">Add tables to an upcoming event to plan who sits where.</p>}
          </Panel>
        </motion.section>

        {/* Recommendations */}
        <motion.section {...tile(8)} className="lg:col-span-7" aria-labelledby="recs-title">
          <Panel>
            <PanelHead id="recs-title" title="Concerns & reminders" sub="Noticed by your workspace assistant" icon={Sparkles} />
            {recs.length === 0 ? <p className="flex items-center gap-2 py-6 text-sm text-muted"><CheckCircle2 className="h-5 w-5 text-success" aria-hidden />All clear — nothing needs your attention.</p> : (
              <ul className="space-y-2.5">
                {recs.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-ink/10 bg-bg/30 p-3.5 transition hover:border-champagne/35 sm:flex-nowrap">
                    <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', r.tone === 'danger' ? 'bg-danger/15 text-danger' : r.tone === 'champagne' ? 'bg-champagne/15 text-gold-ink dark:text-champagne' : 'bg-sage/20 text-forest dark:text-sage')}>
                      {r.tone === 'danger' ? <TriangleAlert className="h-[18px] w-[18px]" aria-hidden /> : <Sparkles className="h-[18px] w-[18px]" aria-hidden />}
                    </span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-ink sm:truncate">{r.title}</span><span className="block text-[0.82rem] text-muted">{r.detail}</span></span>
                    <Link to={r.to} className="ml-[52px] shrink-0 rounded-full border sm:ml-0 border-ink/15 px-3 py-1.5 text-xs font-bold text-ink transition hover:border-champagne hover:bg-champagne/10">{r.cta}</Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </motion.section>

        {/* Activity */}
        <motion.section {...tile(9)} className="lg:col-span-5" aria-labelledby="act-title">
          <Panel className="h-full">
            <PanelHead id="act-title" title="Activity" sub={unread ? `${unread} unread notifications` : 'Latest across your events'} to="/organizer/notifications" cta="Notifications" icon={Bell} />
            <ol className="relative space-y-4 border-l border-ink/10 pl-5">
              {activity.length === 0 && <li className="text-sm text-muted">Nothing yet.</li>}
              {activity.map((a) => {
                const who = s.users.find((u) => u.id === a.actorId);
                return (
                  <li key={a.id} className="relative">
                    <span className={cn('absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-surface', who?.role === 'participant' ? 'bg-sage' : 'bg-champagne')} aria-hidden />
                    <p className="text-sm text-ink/90"><strong className="font-bold text-ink">{a.actorId === me.id ? 'You' : who?.name ?? 'Someone'}</strong> {a.message}</p>
                    <p className="text-xs text-muted">{relTime(a.createdAt)}</p>
                  </li>
                );
              })}
            </ol>
          </Panel>
        </motion.section>

        {/* Upcoming list */}
        <motion.section {...tile(10)} className="lg:col-span-12" aria-labelledby="up-title">
          <Panel>
            <PanelHead id="up-title" title="Upcoming events" sub="Fill, replies and readiness" to="/organizer/events" cta="All events" />
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[680px] text-sm">
                <thead><tr className="text-left text-[0.7rem] uppercase tracking-[0.14em] text-muted"><th className="px-2 pb-2 font-bold">Event</th><th className="px-2 pb-2 font-bold">Access</th><th className="px-2 pb-2 font-bold">Confirmed</th><th className="px-2 pb-2 font-bold">Awaiting</th><th className="px-2 pb-2 font-bold">Pending</th><th className="px-2 pb-2 font-bold" /></tr></thead>
                <tbody>
                  {mine.filter((e) => e.status !== 'cancelled' && isUpcoming(e)).slice(0, 6).map((e) => {
                    const st = eventStats(s, e);
                    return (
                      <tr key={e.id} className="border-t border-ink/10">
                        <td className="px-2 py-3"><Link to={`/organizer/events/${e.id}`} className="flex items-center gap-3 font-bold text-ink hover:text-champagne"><img src={photoXs(eventPhoto(e))} alt="" className="h-10 w-14 rounded-lg object-cover" loading="lazy" /><span><span className="block">{e.title}</span><span className="text-xs font-medium text-muted">{fmtDate(e.date, 'EEE d MMM')} · {fmtTime(e.startTime)}{e.status === 'draft' ? ' · Draft' : ''}</span></span></Link></td>
                        <td className="px-2 py-3"><span className={cn('rounded-full px-2.5 py-1 text-xs font-bold', e.access === 'invite' ? 'bg-champagne/15 text-gold-ink dark:text-champagne' : 'bg-sage/20 text-forest dark:text-sage')}>{e.access === 'invite' ? 'Invite only' : 'Applications'}</span></td>
                        <td className="px-2 py-3"><Fill value={st.confirmed} max={e.maxParticipants} /></td>
                        <td className="px-2 py-3 font-semibold text-ink">{st.awaiting}</td>
                        <td className="px-2 py-3 font-semibold text-ink">{st.pending}</td>
                        <td className="px-2 py-3 text-right"><Link to={`/organizer/events/${e.id}`} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition hover:bg-champagne/10 hover:text-ink" aria-label={`Open ${e.title}`}><ArrowRight className="h-4 w-4" aria-hidden /></Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
        </motion.section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ pieces */

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('rounded-[24px] border border-ink/10 bg-surface/80 p-5 shadow-[0_24px_60px_-40px_rgb(0_0_0/0.6)] backdrop-blur sm:p-6', className)}>{children}</div>;
}
function PanelHead({ id, title, sub, to, cta, icon: Icon }: { id: string; title: string; sub?: string; to?: string; cta?: string; icon?: typeof Bell }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className="flex items-center gap-2 text-[1.05rem] font-extrabold text-ink">{Icon && <Icon className="h-4 w-4 text-gold dark:text-champagne" aria-hidden />}{title}</h2>
        {sub && <p className="truncate text-[0.82rem] text-muted">{sub}</p>}
      </div>
      {to && <Link to={to} className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-muted transition hover:bg-champagne/10 hover:text-ink">{cta}<ArrowUpRight className="h-3.5 w-3.5" aria-hidden /></Link>}
    </div>
  );
}

function Kpi({ icon: Icon, label, value, to, tone, sub, i }: { icon: typeof Bell; label: string; value: number; to: string; tone: 'champagne' | 'sage' | 'muted'; sub?: string; i: number }) {
  const reduced = useReducedMotionPref();
  return (
    <motion.div initial={reduced ? false : { opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease, delay: 0.05 + i * 0.05 }}>
      <Link to={to} className="group flex h-full flex-col justify-between rounded-[22px] border border-ink/10 bg-surface/80 p-4 backdrop-blur transition hover:-translate-y-0.5 hover:border-champagne/40 sm:p-5">
        <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', tone === 'champagne' ? 'bg-champagne/15 text-gold-ink dark:text-champagne' : tone === 'sage' ? 'bg-sage/20 text-forest dark:text-sage' : 'bg-ink/[0.06] text-muted')}><Icon className="h-[18px] w-[18px]" aria-hidden /></span>
        <span className="mt-4 block">
          <CountUp value={value} className="block font-display text-[2.3rem] leading-none text-ink" />
          <span className="mt-1.5 block text-[0.82rem] font-semibold text-muted">{label}</span>
          {sub && <span className="block text-[0.72rem] text-muted/80">{sub}</span>}
        </span>
      </Link>
    </motion.div>
  );
}

export function CountUp({ value, className }: { value: number; className?: string }) {
  const reduced = useReducedMotionPref();
  const [n, setN] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced) { setN(value); return; }
    let raf = 0; const t0 = performance.now(); const from = 0;
    const step = (t: number) => { const p = Math.min(1, (t - t0) / 900); setN(Math.round(from + (value - from) * (1 - (1 - p) ** 3))); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return <span className={cn('tabular-nums', className)}>{n}</span>;
}

function NextEventCard({ e }: { e: CampusEvent }) {
  const s = useData();
  const st = eventStats(s, e);
  const phase = eventPhase(e);
  const live = phase === 'live';
  const isToday = phase === 'today' || live;
  const start = new Date(`${e.date}T${e.startTime}:00`).getTime();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const ms = Math.max(0, start - now);
  const d = Math.floor(ms / 86400_000), h = Math.floor((ms % 86400_000) / 3600_000), m = Math.floor((ms % 3600_000) / 60_000);
  // ring: check-in progress when live/today, else time remaining within a 30-day window
  const ring = isToday ? (st.confirmed ? st.attended / st.confirmed : 0) : 1 - Math.min(1, ms / (30 * 86400_000));
  const venue = s.venues.find((v) => v.id === e.venueId);
  return (
    <div className="group relative isolate h-full min-h-[300px] overflow-hidden rounded-[26px] border border-ink/10 text-ivory shadow-[0_30px_70px_-40px_rgb(0_0_0/0.8)]">
      <img src={photoSrc(eventPhoto(e))} alt="" className="absolute inset-0 -z-10 h-full w-full object-cover transition-transform duration-[1.4s] group-hover:scale-105" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgb(12_13_12/0.94)_0%,rgb(12_13_12/0.75)_45%,rgb(12_13_12/0.25)_100%)]" />
      <div className="flex h-full flex-col justify-between gap-6 p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-ivory/10 px-3 py-1 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-champagne backdrop-blur">
              {live && <span className="h-2 w-2 animate-pulse rounded-full bg-success" aria-hidden />}{live ? 'Live now' : isToday ? 'Tonight' : 'Next up'}
            </p>
            <h2 id="next-title" className="mt-3 max-w-md font-display text-[clamp(1.6rem,3vw,2.3rem)] leading-[1.08]">{e.title}</h2>
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ivory/75"><Clock className="h-4 w-4" aria-hidden />{fmtDate(e.date, 'EEE d MMM')} · {timeRange(e.startTime, e.endTime)}{venue && <> · {venue.name}</>}</p>
          </div>
          <Ring value={ring} label={isToday ? `${Math.round(ring * 100)}%` : d > 0 ? `${d}d` : `${h}h`} sub={isToday ? 'arrived' : 'to doors'} />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <dl className="flex gap-6">
            <div><dt className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-ivory/60">Confirmed</dt><dd className="font-display text-3xl">{st.confirmed}<span className="text-base text-ivory/50"> / {e.maxParticipants}</span></dd></div>
            <div><dt className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-ivory/60">Awaiting</dt><dd className="font-display text-3xl">{st.awaiting}</dd></div>
            {isToday ? <div><dt className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-ivory/60">Checked in</dt><dd className="font-display text-3xl">{st.attended}</dd></div>
              : <div><dt className="text-[0.68rem] font-bold uppercase tracking-[0.16em] text-ivory/60">Doors in</dt><dd className="font-display text-3xl">{d ? `${d}d ${h}h` : `${h}h ${m}m`}</dd></div>}
          </dl>
          <div className="flex gap-2">
            <Link to={isToday ? '/organizer/scanner' : `/organizer/events/${e.id}`} className="inline-flex h-11 items-center gap-2 rounded-full bg-champagne px-5 text-sm font-extrabold text-forest transition hover:brightness-105">{isToday ? <><Ticket className="h-4 w-4" aria-hidden />Start check-in</> : 'Manage event'}</Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function Ring({ value, label, sub }: { value: number; label: string; sub: string }) {
  const reduced = useReducedMotionPref();
  const r = 34, c = 2 * Math.PI * r;
  return (
    <div className="relative h-[92px] w-[92px] shrink-0" role="img" aria-label={`${label} ${sub}`}>
      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="40" cy="40" r={r} fill="none" stroke="rgb(245 241 238 / 0.14)" strokeWidth="6" />
        <motion.circle cx="40" cy="40" r={r} fill="none" stroke="url(#ring-g)" strokeWidth="6" strokeLinecap="round" strokeDasharray={c}
          initial={reduced ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.max(0.02, value)) }} transition={{ duration: 1.4, ease }} />
        <defs><linearGradient id="ring-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#EFE0C6" /><stop offset="1" stopColor="#CFB68F" /></linearGradient></defs>
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center"><span className="font-display text-xl leading-none">{label}</span><span className="mt-0.5 text-[0.6rem] font-bold uppercase tracking-[0.12em] text-ivory/60">{sub}</span></span>
    </div>
  );
}

function Funnel({ invited, opened, accepted, declined }: { invited: number; opened: number; accepted: number; declined: number }) {
  const reduced = useReducedMotionPref();
  const steps = [
    { k: 'Invited', v: invited, c: 'from-[#E9C9A8] to-[#C99B74]' },
    { k: 'Opened', v: opened, c: 'from-[#F1E6D3] to-[#E2C9A5]' },
    { k: 'Accepted', v: accepted, c: 'from-[#E6E0DA] to-[#A8A098]' },
  ];
  const max = Math.max(1, invited);
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 sm:gap-4">
        {steps.map((st, i) => (
          <FunnelStep key={st.k} {...st} pct={st.v / max} i={i} reduced={reduced} last={i === steps.length - 1} />
        ))}
      </div>
      <div className="mt-5 flex flex-wrap gap-x-6 gap-y-1 border-t border-ink/10 pt-4 text-sm text-muted">
        <span><strong className="text-ink">{invited ? Math.round((accepted / invited) * 100) : 0}%</strong> acceptance</span>
        <span><strong className="text-ink">{invited ? Math.round((opened / invited) * 100) : 0}%</strong> opened</span>
        <span><strong className="text-ink">{declined}</strong> declined</span>
        <span><strong className="text-ink">{Math.max(0, invited - accepted - declined)}</strong> still open</span>
      </div>
    </div>
  );
}
function FunnelStep({ k, v, c, pct, i, reduced, last }: { k: string; v: number; c: string; pct: number; i: number; reduced: boolean; last: boolean }) {
  const size = 56 + pct * 44;
  return (
    <>
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="text-xs font-bold uppercase tracking-[0.14em] text-muted">{k}</span>
        <div className="flex h-[104px] items-center justify-center">
          <motion.span initial={reduced ? false : { scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 16, delay: 0.25 + i * 0.15 }}
            className={cn('flex items-center justify-center rounded-full bg-gradient-to-br font-display text-xl text-forest shadow-[0_10px_30px_-10px_rgb(var(--c-champagne)/0.6)]', c)} style={{ width: size, height: size }}>{v}</motion.span>
        </div>
        <span className="text-xs text-muted">{Math.round(pct * 100)}%</span>
      </div>
      {!last && <ArrowRight className="h-5 w-5 text-muted" aria-hidden />}
    </>
  );
}

function SeatPreview({ eventId }: { eventId: string }) {
  const tables = useData((s) => s.tables).filter((t) => t.eventId === eventId);
  const regs = useData((s) => s.registrations);
  const box = useRef<HTMLDivElement>(null);
  const unit = useWidth(box) / 100;
  const confirmed = regs.filter((r) => r.eventId === eventId && rsvpOf(r) === 'accepted');
  const seated = confirmed.filter((r) => r.tableId).length;
  const seatable = tables.filter((t) => !isFixture(t.shape));
  return (
    <div>
      <div ref={box} className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-dashed border-ink/15 bg-bg/30" role="img" aria-label={`${seated} of ${confirmed.length} confirmed guests seated at ${seatable.length} tables`}>
        {unit > 0 && tables.map((t) => (
          <div key={t.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${t.x}%`, top: `${t.y}%` }}>
            <FloorItem t={t} unit={unit} taken={regs.filter((r) => r.tableId === t.id && rsvpOf(r) === 'accepted').length} labels={false} />
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted"><strong className="text-ink">{seated}</strong> of {confirmed.length} confirmed guests seated · {seatable.length} tables &amp; seating</p>
    </div>
  );
}

function Fill({ value, max }: { value: number; max: number }) {
  const p = max ? Math.min(1, value / max) : 0;
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-ink/10"><span className="block h-full rounded-full bg-gradient-to-r from-sage to-champagne" style={{ width: `${p * 100}%` }} /></span>
      <span className="text-xs font-semibold text-ink">{value}<span className="text-muted">/{max}</span></span>
    </span>
  );
}
