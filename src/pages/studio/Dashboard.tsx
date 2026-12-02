import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowUpRight, CalendarClock, Gauge, Plus, QrCode, ScanLine, Sparkles, TrendingUp, Users, Wallet, Star, ChevronRight, AlertTriangle, type LucideIcon } from 'lucide-react';
import type { Role } from '@/types';
import { EXPENSE_CATEGORIES, TIER_SHORT } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useUI } from '@/store/ui';
import { Stagger, StaggerItem } from '@/components/animated/Stagger';
import { CountUp } from '@/components/animated/CountUp';
import { SpotlightTiltCard, MagneticLink, LiveDot } from '@/components/motion/MotionPrimitives';
import { AreaChart, DonutChart, Meter, Sparkline } from '@/components/charts/StudioCharts';
import { Avatar } from '@/components/ui/Misc';
import { QR } from '@/components/ui/QR';
import { computeKpis, ledger, opsInsights, RANGE_LABEL, useScopeEvents, velocity, venueOccupancy, type Range } from '@/lib/studio';
import { cn, money, num, relTime, fmtTime } from '@/lib/utils';
import { isUpcoming, sortByDate } from '@/lib/selectors';
import { useIsDark } from '@/components/ui/Charts';
import { SwitchPill } from '@/components/motion/SwitchPill';

// Chart palette (theme v2): champagne, gold and warm greys, dusty blue only for extra series.
// The --c-chart-* tokens switch with the theme, so one map serves both.
export const CAT_COLORS: Record<string, string> = {
  Venue: 'rgb(var(--c-chart-1))', Catering: 'rgb(var(--c-chart-2))', 'Production/AV': 'rgb(var(--c-chart-3))', Speakers: 'rgb(var(--c-chart-4))', Marketing: 'rgb(var(--c-chart-5))',
};
export const catColor = (c: string, _dark?: boolean) => CAT_COLORS[c];
export const seriesColor = (_dark?: boolean) => 'rgb(var(--c-chart-1))';

function useNow(ms = 30000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = window.setInterval(() => setNow(new Date()), ms); return () => window.clearInterval(id); }, [ms]);
  return now;
}

const greet = (h: number) => (h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening');

export function TileHeader({ icon: Icon, title, sub, action, light }: { icon: LucideIcon; title: ReactNode; sub?: ReactNode; action?: ReactNode; light?: boolean }) {
  return (
    <div className="relative z-[2] flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', light ? 'bg-ivory/10 text-champagne' : 'bg-forest/[0.07] text-forest dark:bg-sage/15 dark:text-sage')}><Icon className="h-4 w-4" /></span>
        <div className="min-w-0">
          <h2 className={cn('truncate text-[0.92rem] font-semibold', light ? 'text-ivory' : 'text-ink')}>{title}</h2>
          {sub && <p className={cn('truncate text-xs', light ? 'text-ivory/60' : 'text-muted')}>{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

export function KpiCard({ icon: Icon, label, value, delta, deltaTone = 'up', spark, foot, testid }: { icon: LucideIcon; label: string; value: string; delta?: string; deltaTone?: 'up' | 'down' | 'warn'; spark: number[]; foot?: ReactNode; testid?: string }) {
  return (
    <SpotlightTiltCard className="flex h-full flex-col p-5" data-testid={testid}>
      <div className="relative z-[2] flex items-center justify-between">
        <span className="flex items-center gap-2 text-[0.78rem] font-medium text-muted"><Icon className="h-4 w-4 text-gold dark:text-champagne" />{label}</span>
        {delta && <span className={cn('rounded-full px-2 py-0.5 font-mono text-[0.68rem] font-semibold', deltaTone === 'up' ? 'bg-success/10 text-success' : deltaTone === 'warn' ? 'bg-champagne/25 text-gold-ink dark:text-champagne' : 'bg-danger/10 text-danger')}>{delta}</span>}
      </div>
      <p className="relative z-[2] mt-3 font-mono text-[2rem] font-semibold leading-none tracking-tight text-ink tabular-nums"><CountUp value={value} /></p>
      {foot && <p className="relative z-[2] mt-1.5 text-xs text-muted">{foot}</p>}
      <div className="relative z-[2] mt-auto pt-4"><Sparkline data={spark} /></div>
    </SpotlightTiltCard>
  );
}

export default function StudioDashboard({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const navigate = useNavigate();
  const s = useData();
  const events = useScopeEvents(role);
  const setUI = useUI((x) => x.set);
  const now = useNow(30000);
  const [range, setRange] = useState<Range>('7d');
  const dark = useIsDark();
  const base = `/${role}`;

  const ids = useMemo(() => new Set(events.map((e) => e.id)), [events]);
  const regs = useMemo(() => s.registrations.filter((r) => ids.has(r.eventId)), [s.registrations, ids]);
  const k = useMemo(() => computeKpis(s, events), [s, events]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const vel = useMemo(() => velocity(regs, range, now), [regs, range, now]);
  const occ = useMemo(() => venueOccupancy(s, now), [s, now]);
  const insights = useMemo(() => opsInsights(s, events, base).slice(0, 3), [s, events, base]);
  const up = useMemo(() => events.filter((e) => isUpcoming(e) && e.status === 'published'), [events]);
  const led = useMemo(() => ledger(s, up), [s, up]);
  const scans = useMemo(() => regs.filter((r) => r.checkedInAt).sort((a, b) => b.checkedInAt!.localeCompare(a.checkedInAt!)).slice(0, 6), [regs]);
  const nextUp = useMemo(() => up.sort(sortByDate)[0], [up]);
  const totals = { r: vel.registrations.reduce((a, b) => a + b, 0), c: vel.checkins.reduce((a, b) => a + b, 0) };
  const lastScan = scans[0];

  return (
    <div>
      {/* Editorial header */}
      <header className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="eyebrow mb-2">{now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
          <h1 className="font-display text-[2rem] font-semibold leading-[1.05] text-ink sm:text-[2.6rem]">{greet(now.getHours())}, {me.name.split(' ')[0]}.</h1>
          <p className="mt-2 max-w-2xl text-[0.95rem] text-muted">
            {role === 'admin' ? 'The full portfolio at a glance' : 'Your studio at a glance'} — {num(up.length)} live & upcoming events{nextUp ? <>, next up <Link to={`${base}/events/${nextUp.id}`} className="font-medium text-ink underline decoration-champagne decoration-2 underline-offset-4">{nextUp.title}</Link></> : null}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MagneticLink to={`${base}/events/new`} icon={<Plus className="h-4 w-4" />}>New event</MagneticLink>
        </div>
      </header>

      <Stagger className="grid grid-cols-12 gap-4 md:gap-6">
        {/* Row 1 — KPIs */}
        <StaggerItem className="col-span-12 sm:col-span-6 xl:col-span-3">
          <KpiCard testid="kpi-registrations" icon={Users} label="Registrations" value={num(k.registrations)} delta={`+${k.regDelta} 7d`} spark={k.regSpark} foot="Active across upcoming events" />
        </StaggerItem>
        <StaggerItem className="col-span-12 sm:col-span-6 xl:col-span-3">
          <KpiCard testid="kpi-checkin" icon={ScanLine} label="Live check-in rate" value={`${Math.round(k.checkinRate * 100)}%`} delta={`${k.checkedIn}/${k.expected}`} deltaTone="up" spark={k.checkinSpark} foot="Arrived vs confirmed today" />
        </StaggerItem>
        <StaggerItem className="col-span-12 sm:col-span-6 xl:col-span-3">
          <KpiCard testid="kpi-budget" icon={Wallet} label="Budget utilization" value={`${Math.round(k.budgetUse * 100)}%`} delta={k.budgetUse >= 0.85 ? 'Alert' : 'On plan'} deltaTone={k.budgetUse >= 0.85 ? 'warn' : 'up'} spark={k.budgetSpark} foot={`${money(k.spent, { compact: true })} of ${money(k.planned, { compact: true })}`} />
        </StaggerItem>
        <StaggerItem className="col-span-12 sm:col-span-6 xl:col-span-3">
          <KpiCard testid="kpi-satisfaction" icon={Star} label="Satisfaction · AI match" value={k.satisfaction ? k.satisfaction.toFixed(2) : '—'} delta={`${Math.round(k.aiMatch)}% match`} deltaTone="warn" spark={k.satSpark.length > 1 ? k.satSpark : [3, 4, 4.5, 4.2, 4.6]} foot={`${num(k.responses)} evaluations · out of 5`} />
        </StaggerItem>

        {/* Row 2 — velocity + live QR pulse */}
        <StaggerItem className="col-span-12 xl:col-span-8">
          <SpotlightTiltCard tilt={false} className="h-full p-5 sm:p-6">
            <TileHeader icon={TrendingUp} title="Registration velocity" sub={<><span className="font-mono text-ink">{num(totals.r)}</span> registrations · <span className="font-mono text-ink">{num(totals.c)}</span> check-ins · {RANGE_LABEL[range]}</>}
              action={
                <div className="flex rounded-full border border-sage/40 bg-surface2/60 p-0.5" role="radiogroup" aria-label="Range">
                  {(['live', '24h', '7d', '30d'] as Range[]).map((r) => (
                    <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cn('relative h-8 rounded-full px-2.5 font-mono text-[0.7rem] font-semibold sm:px-3', range === r ? 'text-ivory dark:text-forest' : 'text-muted hover:text-ink')}>
                      {range === r && <SwitchPill layoutId="vel-range" className="absolute inset-0 rounded-full bg-forest dark:bg-champagne" />}
                      <span className="relative flex items-center gap-1">{r === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-champagne" />}{RANGE_LABEL[r]}</span>
                    </button>
                  ))}
                </div>
              } />
            <div className="relative z-[2] mt-3 flex gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-forest dark:bg-sage" />Registrations</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-champagne" />Check-ins</span>
            </div>
            <div className="relative z-[2] mt-2">
              <AreaChart labels={vel.labels} height={330} emptyLabel={range === 'live' ? 'Quiet in the last hour' : 'No activity in this window'}
                series={[{ name: 'Registrations', data: vel.registrations, color: seriesColor(dark) }, { name: 'Check-ins', data: vel.checkins, color: 'rgb(var(--c-chart-2))' }]} />
            </div>
          </SpotlightTiltCard>
        </StaggerItem>

        <StaggerItem className="col-span-12 md:col-span-6 xl:col-span-4">
          <SpotlightTiltCard tone="forest" className="flex h-full flex-col p-5 sm:p-6" data-testid="qr-pulse">
            <TileHeader light icon={QrCode} title="Live QR pulse" sub="Scans across today’s doors" action={<span className="flex items-center gap-1.5 rounded-full bg-ivory/10 px-2.5 py-1 text-[0.68rem] font-semibold uppercase tracking-wider text-champagne"><LiveDot />Live</span>} />
            <div className="relative z-[2] mt-5 flex items-center gap-5">
              <div className="relative flex h-[104px] w-[104px] shrink-0 items-center justify-center">
                <AnimatePresence>
                  {lastScan && <motion.span key={lastScan.id + lastScan.checkedInAt} className="absolute inset-0 rounded-2xl border-2 border-champagne" initial={{ scale: 0.8, opacity: 0.9 }} animate={{ scale: 1.45, opacity: 0 }} transition={{ duration: 1.1, ease: [0, 0, 0.2, 1] }} />}
                </AnimatePresence>
                <span className="absolute inset-0 animate-pulseDot rounded-2xl bg-champagne/10" aria-hidden />
                <div className="relative rounded-2xl bg-ivory p-2.5 shadow-glow"><QR value={lastScan ? `EVENTOPIA|${lastScan.id}|${lastScan.ticketCode}` : 'EVENTOPIA|aurelia'} size={76} fg="#151717" bg="#F2EDEB" label="Latest scanned pass" /></div>
              </div>
              <div className="min-w-0">
                <p className="font-mono text-[2.4rem] font-semibold leading-none text-ivory tabular-nums"><CountUp value={num(k.checkedIn)} /></p>
                <p className="mt-1 text-xs text-ivory/65">checked in of <span className="font-mono text-ivory">{num(k.expected)}</span> expected</p>
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-ivory/15"><motion.div className="h-full origin-left rounded-full bg-champagne" animate={{ scaleX: k.checkinRate || 0.001 }} transition={{ duration: 0.8, ease: [0.2, 0, 0, 1] }} /></div>
              </div>
            </div>
            <ul className="relative z-[2] mt-5 flex-1 space-y-1.5" aria-label="Recent scans" aria-live="polite">
              <AnimatePresence initial={false} mode="popLayout">
                {scans.map((r) => {
                  const u = s.users.find((x) => x.id === r.userId);
                  const e = s.events.find((x) => x.id === r.eventId);
                  return (
                    <motion.li key={r.id} layout initial={{ opacity: 0, x: -12, backgroundColor: 'rgb(var(--c-champagne) / 0.25)' }} animate={{ opacity: 1, x: 0, backgroundColor: 'rgb(245 241 238 / 0.04)' }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}
                      className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
                      <Avatar name={u?.name ?? '?'} size={26} />
                      <div className="min-w-0 flex-1"><p className="truncate text-[0.8rem] font-medium text-ivory">{u?.name}</p><p className="truncate text-[0.68rem] text-ivory/55">{e?.title}</p></div>
                      {r.tier && r.tier !== 'general' && <span className="rounded bg-champagne px-1.5 py-0.5 text-[0.58rem] font-bold uppercase text-forest">{TIER_SHORT[r.tier]}</span>}
                      <span className="shrink-0 font-mono text-[0.66rem] text-ivory/55">{relTime(r.checkedInAt!)}</span>
                    </motion.li>
                  );
                })}
              </AnimatePresence>
              {!scans.length && <li className="py-6 text-center text-xs text-ivory/60">No scans yet today.</li>}
            </ul>
            <Link to={`${base}/scanner`} className="relative z-[2] mt-3 inline-flex items-center gap-1 self-start text-xs font-semibold text-champagne hover:underline">Open scanner <ChevronRight className="h-3.5 w-3.5" /></Link>
          </SpotlightTiltCard>
        </StaggerItem>

        {/* Row 3 — AI recommendations · venue capacity · budget allocation */}
        <StaggerItem className="col-span-12 md:col-span-6 xl:col-span-4">
          <SpotlightTiltCard className="flex h-full flex-col p-5 sm:p-6" data-testid="ai-recs">
            <TileHeader icon={Sparkles} title="AI recommendations" sub="Ranked from live signals" action={<span className="rounded-full bg-champagne/25 px-2 py-0.5 text-[0.62rem] font-bold uppercase tracking-wider text-gold-ink dark:text-champagne">AI</span>} />
            <ul className="relative z-[2] mt-4 flex-1 space-y-2.5">
              {insights.map((x) => (
                <li key={x.id}>
                  <button onClick={() => x.to && navigate(x.to)} className="group flex w-full gap-3 rounded-xl border border-sage/30 bg-surface2/40 p-3 text-left transition-colors hover:border-champagne">
                    <span className={cn('mt-0.5 h-8 w-1 shrink-0 rounded-full', x.tone === 'danger' ? 'bg-danger' : x.tone === 'champagne' ? 'bg-champagne' : x.tone === 'forest' ? 'bg-forest dark:bg-sage' : 'bg-sage')} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className="truncate text-[0.84rem] font-semibold text-ink">{x.title}</span></span>
                      <span className="line-clamp-2 text-xs text-muted">{x.detail}</span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-gold" />
                  </button>
                </li>
              ))}
              {!insights.length && <li className="py-8 text-center text-sm text-muted">All clear — nothing needs attention.</li>}
            </ul>
            <button onClick={() => setUI({ conciergeOpen: true })} className="relative z-[2] mt-3 inline-flex items-center gap-1.5 self-start text-xs font-semibold text-gold-ink hover:underline dark:text-champagne"><Sparkles className="h-3.5 w-3.5" />Ask the concierge</button>
          </SpotlightTiltCard>
        </StaggerItem>

        <StaggerItem className="col-span-12 md:col-span-6 xl:col-span-4">
          <SpotlightTiltCard className="flex h-full flex-col p-5 sm:p-6">
            <TileHeader icon={Gauge} title="Venue capacity" sub="Live occupancy by room" action={<Link to={`${base}/bookings`} className="text-xs font-semibold text-gold-ink hover:underline dark:text-champagne">Venues</Link>} />
            <ul className="relative z-[2] mt-4 flex-1 space-y-4">
              {occ.map((o) => (
                <li key={o.venue.id}>
                  <Link to={`${base}/venues?room=${o.venue.id}`} className="block">
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span className="truncate text-[0.84rem] font-medium text-ink">{o.venue.name}</span>
                      <span className="shrink-0 font-mono text-xs text-muted"><span className="font-semibold text-ink">{o.current}</span>/{o.capacity}</span>
                    </div>
                    <Meter value={o.rate} tone="auto" label={`${o.venue.name} occupancy`} />
                    <p className="mt-1 truncate text-[0.7rem] text-muted">{o.running ? <>Now · {o.running.title}</> : o.next ? <>Next {fmtTime(o.next.startTime)} · {o.next.title}</> : o.liveEvent ? <>Live · {o.liveEvent.title}</> : 'Idle today'}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </SpotlightTiltCard>
        </StaggerItem>

        <StaggerItem className="col-span-12 md:col-span-12 xl:col-span-4">
          <SpotlightTiltCard className="flex h-full flex-col p-5 sm:p-6">
            <TileHeader icon={Wallet} title="Budget allocation" sub="Actual spend, upcoming events" action={led.use >= 0.85 ? <span className="flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[0.68rem] font-semibold text-danger"><AlertTriangle className="h-3 w-3" />{Math.round(led.use * 100)}%</span> : undefined} />
            <div className="relative z-[2] mt-4 flex flex-1 flex-col items-center gap-5 sm:flex-row xl:flex-col 2xl:flex-row">
              <DonutChart size={148} thickness={16} data={led.rows.map((r) => ({ label: r.category, value: r.actual, color: catColor(r.category, dark) }))}
                center={<><span className="font-mono text-lg font-semibold text-ink">{money(led.actual, { compact: true })}</span><span className="text-[0.65rem] text-muted">of {money(led.planned, { compact: true })}</span></>} />
              <ul className="w-full min-w-0 flex-1 space-y-2">
                {EXPENSE_CATEGORIES.map((c) => {
                  const r = led.rows.find((x) => x.category === c)!;
                  const over = r.planned && r.actual > r.planned;
                  return (
                    <li key={c} className="flex items-center gap-2 text-xs">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: catColor(c, dark) }} />
                      <span className="min-w-0 flex-1 truncate text-ink">{c}</span>
                      <span className={cn('font-mono', over ? 'font-semibold text-danger' : 'text-muted')}>{r.planned ? Math.round((r.actual / r.planned) * 100) : 0}%</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <Link to={`${base}/budget`} className="relative z-[2] mt-3 inline-flex items-center gap-1 self-start text-xs font-semibold text-gold-ink hover:underline dark:text-champagne">Open ledger <ChevronRight className="h-3.5 w-3.5" /></Link>
          </SpotlightTiltCard>
        </StaggerItem>

        {/* Row 4 — today's agenda strip */}
        <StaggerItem className="col-span-12">
          <TodayAgenda base={base} eventIds={ids} />
        </StaggerItem>
      </Stagger>
    </div>
  );
}

function TodayAgenda({ base, eventIds }: { base: string; eventIds: Set<string> }) {
  const sessions = useData((s) => s.sessions);
  const venues = useData((s) => s.venues);
  const events = useData((s) => s.events);
  const now = new Date();
  const m = now.getHours() * 60 + now.getMinutes();
  const upcoming = sessions.filter((x) => eventIds.has(x.eventId) && x.date >= now.toISOString().slice(0, 10)).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)).slice(0, 8);
  if (!upcoming.length) return null;
  return (
    <SpotlightTiltCard tilt={false} className="p-5 sm:p-6">
      <TileHeader icon={CalendarClock} title="Up next on the master schedule" sub="Sessions across tracks and rooms" action={<Link to={`${base}/schedule`} className="text-xs font-semibold text-gold-ink hover:underline dark:text-champagne">Full schedule</Link>} />
      <div className="scroll-x relative z-[2] -mx-1 mt-4 flex gap-3 overflow-x-auto px-1 pb-1">
        {upcoming.map((x) => {
          const [h, mm] = x.startTime.split(':').map(Number);
          const [eh, em] = x.endTime.split(':').map(Number);
          const isNow = x.date === now.toISOString().slice(0, 10) && h * 60 + mm <= m && m <= eh * 60 + em;
          return (
            <Link key={x.id} to={`${base}/schedule?session=${x.id}`} className={cn('w-[15rem] shrink-0 rounded-xl border p-3.5 transition-colors hover:border-champagne', isNow ? 'border-champagne bg-champagne/10' : 'border-sage/35 bg-surface2/40')}>
              <p className="flex items-center gap-2 font-mono text-[0.7rem] text-muted">{isNow && <LiveDot />}{x.date.slice(5)} · {fmtTime(x.startTime)}</p>
              <p className="mt-1 line-clamp-2 text-[0.85rem] font-semibold leading-snug text-ink">{x.title}</p>
              <p className="mt-1 truncate text-xs text-muted">{x.track} · {venues.find((v) => v.id === x.venueId)?.name}</p>
              <p className="mt-0.5 truncate text-[0.68rem] text-muted/80">{events.find((e) => e.id === x.eventId)?.title}</p>
            </Link>
          );
        })}
      </div>
    </SpotlightTiltCard>
  );
}
