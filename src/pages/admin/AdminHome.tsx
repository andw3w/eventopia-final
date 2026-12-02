import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowRight, CheckCircle2, Flag, LifeBuoy, ShieldCheck, UserCog } from 'lucide-react';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useSeo } from '@/hooks/useSeo';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { eventStats, isUpcoming } from '@/lib/selectors';
import { ADMIN_LEVEL_LABEL } from '@/types';
import { cn, fmtDate, relTime } from '@/lib/utils';
import { KpiTile, Panel, PanelTitle, levelOf } from './kit';

const ease = [0.22, 1, 0.36, 1] as const;

/** Platform admin overview: health KPIs, things needing a decision, 8-week growth and the latest audit entries. */
export default function AdminHome() {
  useSeo({ title: 'Admin overview' });
  const me = useCurrentUser()!;
  const s = useData();
  const reduced = useReducedMotionPref();
  const organizers = s.users.filter((u) => u.role === 'organizer');
  const pendingOrgs = organizers.filter((u) => u.review === 'pending' && u.status === 'active');
  const suspended = organizers.filter((u) => u.status === 'suspended');
  const live = s.events.filter((e) => e.status === 'published' && isUpcoming(e));
  const openReports = s.reports.filter((r) => r.status === 'open' || r.status === 'reviewing');
  const openTickets = s.tickets.filter((t) => t.status !== 'closed');
  const guests = new Set(s.registrations.filter((r) => r.status === 'approved').map((r) => r.userId)).size;
  const nearCap = live.map((e) => ({ e, st: eventStats(s, e) })).filter((x) => x.st.confirmed / Math.max(1, x.e.maxParticipants) >= 0.9);

  // 8 weeks of applications + confirmations
  const weeks = useMemo(() => {
    const out: { label: string; apps: number; confirmed: number }[] = [];
    const now = Date.now();
    for (let w = 7; w >= 0; w--) {
      const from = now - (w + 1) * 7 * 864e5, to = now - w * 7 * 864e5;
      const inW = (iso?: string) => !!iso && new Date(iso).getTime() >= from && new Date(iso).getTime() < to;
      out.push({ label: fmtDate(new Date(to).toISOString(), 'MMM d'), apps: s.registrations.filter((r) => inW(r.registeredAt)).length, confirmed: s.invitations.filter((i) => i.response === 'accepted' && inW(i.respondedAt)).length });
    }
    return out;
  }, [s.registrations, s.invitations]);
  const max = Math.max(1, ...weeks.map((w) => w.apps));

  const alerts = [
    ...pendingOrgs.map((u) => ({ id: u.id, icon: UserCog, tone: 'champagne', text: `${u.name} is waiting for organizer review`, to: `/admin/organizers?focus=${u.id}`, cta: 'Review' })),
    ...openReports.slice(0, 4).map((r) => ({ id: r.id, icon: Flag, tone: 'danger', text: `“${s.events.find((e) => e.id === r.eventId)?.title}” was reported (${r.reason})`, to: '/admin/moderation', cta: 'Handle' })),
    ...openTickets.filter((t) => t.priority === 'high').map((t) => ({ id: t.id, icon: LifeBuoy, tone: 'warning', text: `High-priority ticket: ${t.subject}`, to: '/admin/moderation?tab=support', cta: 'Reply' })),
    ...nearCap.slice(0, 2).map(({ e, st }) => ({ id: e.id, icon: AlertTriangle, tone: 'sage', text: `${e.title} is ${Math.round((st.confirmed / e.maxParticipants) * 100)}% full`, to: '/admin/oversight', cta: 'View' })),
  ];

  const t = (i: number) => ({ initial: reduced ? false as const : { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.6, ease, delay: i * 0.05 } });

  return (
    <div className="mx-auto max-w-[1400px]">
      <motion.header {...t(0)} className="mb-7">
        <p className="text-[0.72rem] font-bold uppercase tracking-[0.22em] text-gold-ink dark:text-champagne">Platform · {ADMIN_LEVEL_LABEL[levelOf(me)]}</p>
        <h1 className="mt-1.5 font-display text-[clamp(1.9rem,4vw,2.8rem)] leading-tight text-ink">Platform <em className="foil italic">overview</em></h1>
        <p className="mt-1 text-muted">{alerts.length ? `${alerts.length} item${alerts.length > 1 ? 's' : ''} need a decision.` : 'Everything is calm.'}</p>
      </motion.header>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        {[
          { label: 'Active organizers', value: organizers.length - suspended.length, sub: `${suspended.length} suspended`, to: '/admin/organizers' },
          { label: 'Awaiting review', value: pendingOrgs.length, to: '/admin/organizers?filter=pending', tone: pendingOrgs.length ? 'champagne' : 'sage' },
          { label: 'Live events', value: live.length, to: '/admin/oversight', tone: 'sage' },
          { label: 'Open reports', value: openReports.length, to: '/admin/moderation', tone: openReports.length ? 'danger' : 'sage' },
          { label: 'Support tickets', value: openTickets.length, to: '/admin/moderation?tab=support' },
          { label: 'Confirmed guests', value: guests, to: '/admin/analytics', tone: 'sage' },
        ].map((k, i) => <motion.div key={k.label} {...t(i + 1)}><KpiTile {...(k as Parameters<typeof KpiTile>[0])} /></motion.div>)}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <motion.div {...t(7)} className="lg:col-span-7">
          <Panel aria-labelledby="alerts-h" className="h-full">
            <PanelTitle id="alerts-h" sub="Reviews, reports and capacity">Needs attention</PanelTitle>
            {alerts.length === 0 ? <p className="flex items-center gap-2 py-6 text-sm text-muted"><CheckCircle2 className="h-5 w-5 text-success" aria-hidden />Nothing pending.</p> : (
              <ul className="space-y-2">
                {alerts.slice(0, 7).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-bg/30 p-3">
                    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', a.tone === 'danger' ? 'bg-danger/15 text-danger' : a.tone === 'warning' ? 'bg-warning/15 text-warning' : a.tone === 'sage' ? 'bg-sage/20 text-forest dark:text-sage' : 'bg-champagne/15 text-gold-ink dark:text-champagne')}><a.icon className="h-4 w-4" aria-hidden /></span>
                    <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{a.text}</span>
                    <Link to={a.to} className="shrink-0 rounded-full border border-ink/15 px-3 py-1.5 text-xs font-bold text-ink transition hover:border-champagne hover:bg-champagne/10">{a.cta}</Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </motion.div>
        <motion.div {...t(8)} className="lg:col-span-5">
          <Panel aria-labelledby="growth-h" className="h-full">
            <PanelTitle id="growth-h" sub="Applications vs. confirmed RSVPs, last 8 weeks" to="/admin/analytics" cta="Analytics">Momentum</PanelTitle>
            <div className="flex h-44 items-end gap-2" role="img" aria-label={`Applications per week: ${weeks.map((w) => `${w.label} ${w.apps}`).join(', ')}`}>
              {weeks.map((w, i) => (
                <div key={w.label} className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="relative flex h-36 w-full items-end justify-center gap-0.5">
                    <motion.span className="w-1/2 rounded-t-md bg-champagne/80" initial={reduced ? false : { height: 0 }} animate={{ height: `${(w.apps / max) * 100}%` }} transition={{ duration: 0.8, ease, delay: 0.3 + i * 0.04 }} />
                    <motion.span className="w-1/2 rounded-t-md bg-sage/80" initial={reduced ? false : { height: 0 }} animate={{ height: `${(w.confirmed / max) * 100}%` }} transition={{ duration: 0.8, ease, delay: 0.35 + i * 0.04 }} />
                  </div>
                  <span className="text-[0.6rem] text-muted">{w.label}</span>
                </div>
              ))}
            </div>
            <p className="mt-3 flex gap-4 text-xs text-muted"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-champagne" />Applications</span><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-sage" />Confirmed</span></p>
          </Panel>
        </motion.div>
        <motion.div {...t(9)} className="lg:col-span-12">
          <Panel aria-labelledby="audit-h">
            <PanelTitle id="audit-h" sub="Every admin and organizer action is recorded" to="/admin/audit" cta="Audit log">Recent activity</PanelTitle>
            <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
              {s.activities.slice(0, 10).map((a) => {
                const who = s.users.find((u) => u.id === a.actorId);
                return (
                  <li key={a.id} className="flex items-start gap-3 text-sm">
                    <ShieldCheck className={cn('mt-0.5 h-4 w-4 shrink-0', who?.role === 'admin' ? 'text-gold dark:text-champagne' : 'text-muted')} aria-hidden />
                    <span className="min-w-0"><strong className="text-ink">{who?.name ?? 'System'}</strong> <span className="text-ink/85">{a.message}</span><span className="block text-xs text-muted">{relTime(a.createdAt)}</span></span>
                  </li>
                );
              })}
            </ul>
            <Link to="/admin/audit" className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-ink hover:text-champagne">Open the audit log <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </Panel>
        </motion.div>
      </div>
    </div>
  );
}
