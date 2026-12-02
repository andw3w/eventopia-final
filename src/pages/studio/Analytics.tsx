import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Download, FileText, Loader2, TrendingUp, PieChart, Filter, BarChart3, Star, PhilippinePeso, Users, ScanLine } from 'lucide-react';
import type { Role } from '@/types';
import { TIER_LABEL } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader } from '@/components/ui/Misc';
import { Select } from '@/components/ui/Field';
import { SpotlightTiltCard } from '@/components/motion/MotionPrimitives';
import { AreaChart, BarChart, DonutChart, Funnel } from '@/components/charts/StudioCharts';
import { CountUp } from '@/components/animated/CountUp';
import { TileHeader, seriesColor } from '@/pages/studio/Dashboard';
import { RANGE_LABEL, tierMix, useScopeEvents, velocity, type Range } from '@/lib/studio';
import { eventStats, isUpcoming, satisfaction, sortByDate, isEligibleForCertificate } from '@/lib/selectors';
import { cn, downloadText, fmtDate, money, num, toCSV, todayYMD } from '@/lib/utils';
import { downloadReportPDF } from '@/lib/pdf';
import { toast } from '@/store/toast';
import { useIsDark } from '@/components/ui/Charts';
import { SwitchPill } from '@/components/motion/SwitchPill';

type Phase = 'idle' | 'busy' | 'done';
function ExportButton({ label, icon: Icon, run, primary, testid }: { label: string; icon: typeof Download; run: () => Promise<void> | void; primary?: boolean; testid?: string }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const go = async () => {
    if (phase !== 'idle') return;
    setPhase('busy');
    await Promise.all([Promise.resolve(run()), new Promise((r) => setTimeout(r, 650))]);
    setPhase('done');
    setTimeout(() => setPhase('idle'), 1800);
  };
  return (
    <motion.button onClick={go} data-testid={testid} aria-live="polite"
      className={cn('sheen relative flex h-11 min-w-[9.5rem] items-center justify-center gap-2 overflow-hidden rounded-xl px-4 text-sm font-semibold', primary ? 'bg-forest text-ivory dark:bg-champagne dark:text-forest' : 'border border-sage/50 bg-surface text-ink hover:border-champagne')}>
      {phase === 'busy' && <motion.span className={cn('absolute inset-y-0 left-0', primary ? 'bg-ivory/15' : 'bg-champagne/25')} initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: 0.65, ease: [0.2, 0, 0, 1] }} />}
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={phase} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.16 }} className="relative flex items-center gap-2">
          {phase === 'busy' ? <><Loader2 className="h-4 w-4 animate-spin" />Preparing…</> : phase === 'done' ? <><motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 18 }}><Check className="h-4 w-4" /></motion.span>Exported</> : <><Icon className="h-4 w-4" />{label}</>}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}

export default function Analytics({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const s = useData();
  const dark = useIsDark();
  const events = useScopeEvents(role).filter((e) => e.status !== 'draft');
  const [sp, setSp] = useSearchParams();
  const eventId = sp.get('event') && events.some((e) => e.id === sp.get('event')) ? sp.get('event')! : 'all';
  const scope = eventId === 'all' ? events : events.filter((e) => e.id === eventId);
  const ids = useMemo(() => new Set(scope.map((e) => e.id)), [scope]);
  const regs = useMemo(() => s.registrations.filter((r) => ids.has(r.eventId)), [s.registrations, ids]);
  const [range, setRange] = useState<Range>('30d');
  const vel = useMemo(() => velocity(regs, range), [regs, range]);
  const tiers = useMemo(() => tierMix(regs), [regs]);
  const sat = useMemo(() => satisfaction(s, [...ids]), [s, ids]);
  const active = regs.filter((r) => r.status === 'approved' || r.status === 'pending');
  const approved = regs.filter((r) => r.status === 'approved');
  const checked = regs.filter((r) => r.checkedInAt);
  const evaluated = regs.filter((r) => s.evaluationResponses.some((x) => x.userId === r.userId && x.eventId === r.eventId));
  const certified = regs.filter((r) => isEligibleForCertificate(s, r));
  const revenue = approved.reduce((a, r) => a + (r.amount ?? 0), 0);
  const capacity = scope.reduce((a, e) => a + e.maxParticipants, 0);
  const perEvent = useMemo(() => [...scope].filter((e) => e.status === 'published').sort(sortByDate).slice(-8).map((e) => { const st = eventStats(s, e); return { label: e.title.split(' ').slice(0, 2).join(' '), a: st.taken, b: st.attended, e }; }), [scope, s]);
  const tierColors = { general: 'rgb(var(--c-chart-3))', vip: 'rgb(var(--c-chart-2))', speaker: 'rgb(var(--c-chart-1))' };

  const csv = () => {
    downloadText(`eventopia-analytics-${eventId}-${todayYMD()}.csv`, toCSV(scope.map((e) => {
      const st = eventStats(s, e);
      const rr = s.registrations.filter((r) => r.eventId === e.id && r.status === 'approved');
      return { event: e.title, date: e.date, category: e.category, capacity: e.maxParticipants, registered: st.taken, approved: st.approved, pending: st.pending, checked_in: st.attended, attendance_rate: `${Math.round(st.attendanceRate * 100)}%`, general: rr.filter((r) => (r.tier ?? 'general') === 'general').length, vip: rr.filter((r) => r.tier === 'vip').length, speaker: rr.filter((r) => r.tier === 'speaker').length, revenue: rr.reduce((a, r) => a + (r.amount ?? 0), 0), budget: e.budget };
    })));
    toast.success('CSV exported', `${scope.length} event${scope.length === 1 ? '' : 's'}`);
  };
  const summary = async () => {
    await downloadReportPDF(`Analytics summary — ${eventId === 'all' ? 'Portfolio' : scope[0]?.title}`, `Prepared by ${me.name} · ${fmtDate(todayYMD(), 'MMMM d, yyyy')}`, [
      { heading: 'Headline', kv: [['Registrations', num(active.length)], ['Checked in', num(checked.length)], ['Attendance rate', `${approved.length ? Math.round((checked.length / approved.length) * 100) : 0}%`], ['Ticket revenue', money(revenue)], ['Satisfaction', sat.avg ? `${sat.avg.toFixed(2)} / 5` : '—']] },
      { heading: 'Ticket tiers', table: { head: ['Tier', 'Registrations', 'Revenue'], rows: tiers.map((x) => [TIER_LABEL[x.tier], x.count, money(x.revenue)]) } },
      { heading: 'Funnel', table: { head: ['Stage', 'Count'], rows: [['Registered', regs.length], ['Approved', approved.length], ['Checked in', checked.length], ['Evaluated', evaluated.length], ['Certificate-eligible', certified.length]] } },
      { heading: 'Events', table: { head: ['Event', 'Date', 'Registered', 'Checked in'], rows: perEvent.map((x) => [x.e.title, fmtDate(x.e.date, 'MMM d'), x.a, x.b]) } },
    ], `analytics-summary-${eventId}.pdf`);
    toast.success('Summary downloaded');
  };

  // ⌘K → "Export analytics CSV" deep link
  const did = useRef(false);
  useEffect(() => { if (!did.current && sp.get('export') === 'csv') { did.current = true; csv(); const n = new URLSearchParams(sp); n.delete('export'); setSp(n, { replace: true }); } });

  return (
    <div>
      <PageHeader eyebrow="Intelligence" title="Reports & Analytics" description="Registrations, arrivals, ticket mix and conversion — computed live from the event data."
        actions={<><ExportButton label="Export CSV" icon={Download} run={csv} testid="export-csv" /><ExportButton label="Summary PDF" icon={FileText} run={summary} primary testid="export-summary" /></>} />

      <div className="mb-5 sm:max-w-sm">
        <Select value={eventId} onChange={(e) => { const n = new URLSearchParams(sp); if (e.target.value === 'all') n.delete('event'); else n.set('event', e.target.value); setSp(n, { replace: true }); }} aria-label="Event">
          <option value="all">All events</option>
          {[...events].sort((a, b) => Number(isUpcoming(b)) - Number(isUpcoming(a)) || sortByDate(a, b)).map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
        </Select>
      </div>

      <div className="grid grid-cols-12 gap-4 md:gap-6">
        {[
          { icon: Users, label: 'Registrations', v: num(active.length), sub: `${capacity ? Math.round((active.length / capacity) * 100) : 0}% of capacity` },
          { icon: ScanLine, label: 'Checked in', v: num(checked.length), sub: `${approved.length ? Math.round((checked.length / approved.length) * 100) : 0}% arrival rate` },
          { icon: PhilippinePeso, label: 'Ticket revenue', v: money(revenue, { compact: true }), sub: `${tiers.find((x) => x.tier === 'vip')?.count ?? 0} VIP passes` },
          { icon: Star, label: 'Satisfaction', v: sat.avg ? sat.avg.toFixed(2) : '—', sub: `${num(sat.count)} responses` },
        ].map((k) => (
          <SpotlightTiltCard key={k.label} className="col-span-6 p-4 sm:p-5 xl:col-span-3">
            <p className="relative z-[2] flex items-center gap-2 text-xs font-medium text-muted"><k.icon className="h-4 w-4 text-gold-ink dark:text-champagne" />{k.label}</p>
            <p className="relative z-[2] mt-2 font-mono text-2xl font-semibold tabular-nums"><CountUp value={k.v} /></p>
            <p className="relative z-[2] mt-1 text-xs text-muted">{k.sub}</p>
          </SpotlightTiltCard>
        ))}

        <SpotlightTiltCard tilt={false} className="col-span-12 p-5 sm:p-6 xl:col-span-8">
          <TileHeader icon={TrendingUp} title="Registrations & arrivals" sub={`${RANGE_LABEL[range]} window`} action={
            <div className="flex rounded-full border border-sage/40 bg-surface2/60 p-0.5" role="radiogroup" aria-label="Range">
              {(['24h', '7d', '30d'] as Range[]).map((r) => (
                <button key={r} role="radio" aria-checked={range === r} onClick={() => setRange(r)} className={cn('relative h-8 rounded-full px-3 font-mono text-[0.7rem] font-semibold', range === r ? 'text-ivory dark:text-forest' : 'text-muted hover:text-ink')}>
                  {range === r && <SwitchPill layoutId="an-range" className="absolute inset-0 rounded-full bg-forest dark:bg-champagne" />}<span className="relative">{RANGE_LABEL[r]}</span>
                </button>
              ))}
            </div>} />
          <div className="relative z-[2] mt-4"><AreaChart labels={vel.labels} height={280} series={[{ name: 'Registrations', data: vel.registrations, color: seriesColor(dark) }, { name: 'Check-ins', data: vel.checkins, color: 'rgb(var(--c-champagne))' }]} /></div>
        </SpotlightTiltCard>

        <SpotlightTiltCard className="col-span-12 p-5 sm:p-6 md:col-span-6 xl:col-span-4">
          <TileHeader icon={PieChart} title="Ticket tiers" sub="Share of active registrations" />
          <div className="relative z-[2] mt-5 flex flex-col items-center gap-5">
            <DonutChart size={180} data={tiers.map((x) => ({ label: TIER_LABEL[x.tier], value: x.count, color: tierColors[x.tier] }))} center={<><span className="font-mono text-2xl font-semibold">{num(active.length)}</span><span className="text-[0.65rem] text-muted">passes</span></>} />
            <ul className="w-full space-y-2">
              {tiers.map((x) => (
                <li key={x.tier} className="flex items-center gap-2 text-sm">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: tierColors[x.tier] }} />
                  <span className="flex-1">{TIER_LABEL[x.tier]}</span>
                  <span className="font-mono text-xs text-muted">{active.length ? Math.round((x.count / active.length) * 100) : 0}%</span>
                  <span className="w-16 text-right font-mono text-xs font-semibold">{money(x.revenue, { compact: true })}</span>
                </li>
              ))}
            </ul>
          </div>
        </SpotlightTiltCard>

        <SpotlightTiltCard className="col-span-12 p-5 sm:p-6 md:col-span-6 xl:col-span-5">
          <TileHeader icon={Filter} title="Conversion funnel" sub="From registration to certificate" />
          <div className="relative z-[2] mt-5"><Funnel steps={[{ label: 'Registered', value: regs.length }, { label: 'Approved', value: approved.length }, { label: 'Checked in', value: checked.length }, { label: 'Evaluated', value: evaluated.length }, { label: 'Certificate-eligible', value: certified.length }]} /></div>
        </SpotlightTiltCard>

        <SpotlightTiltCard tilt={false} className="col-span-12 p-5 sm:p-6 xl:col-span-7">
          <TileHeader icon={BarChart3} title="Headcount by event" sub="Registered vs checked in" />
          <div className="relative z-[2] mt-6"><BarChart height={240} names={['Registered', 'Checked in']} colors={[seriesColor(dark), 'rgb(var(--c-chart-2))']} data={perEvent.map(({ label, a, b }) => ({ label, a, b }))} /></div>
        </SpotlightTiltCard>
      </div>
    </div>
  );
}
