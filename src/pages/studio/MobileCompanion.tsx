import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, CalendarClock, Map as MapIcon, RefreshCw, Send, Smartphone, Ticket, Wifi, BatteryFull, Signal, Home, Sparkles, CheckCircle2 } from 'lucide-react';
import type { NotificationType, Role } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader } from '@/components/ui/Misc';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { MagneticButton, SpotlightTiltCard, LiveDot } from '@/components/motion/MotionPrimitives';
import { PassCard } from '@/components/studio/PassCard';
import { LogoMark } from '@/components/brand/Logo';
import { isUpcoming, sortByDate } from '@/lib/selectors';
import { cn, fmtDate, fmtTime, relTime, timeToMin, todayYMD } from '@/lib/utils';
import { toast } from '@/store/toast';
import { NOTIFY_META } from '@/lib/notifyMeta';
import { SwitchPill } from '@/components/motion/SwitchPill';

const TEMPLATES: { title: string; message: string; type: NotificationType }[] = [
  { title: 'Doors are open', message: 'Welcome — have your pass ready at the entrance.', type: 'reminder' },
  { title: 'Room change', message: 'Studio Talks now runs in the Sage Pavilion. Follow the sage markers.', type: 'schedule' },
  { title: 'Champagne reception', message: 'VIP reception begins in 10 minutes on the Champagne Mezzanine.', type: 'announcement' },
  { title: 'Session filling up', message: 'Main Stage is at 90% — overflow seating in the Courtyard Atrium.', type: 'capacity' },
];

export default function MobileCompanion({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const { users, registrations, events, venues, sessions, notifications, notify } = useData();
  const attendees = useMemo(() => users.filter((u) => u.role === 'participant' && u.status === 'active' && registrations.some((r) => r.userId === u.id && r.status === 'approved')).slice(0, 40), [users, registrations]);
  const [userId, setUserId] = useState(attendees.find((u) => u.id === 'u-stu1')?.id ?? attendees[0]?.id ?? '');
  const guest = users.find((u) => u.id === userId);
  const passes = useMemo(() => registrations.filter((r) => r.userId === userId && r.status === 'approved').map((r) => ({ r, e: events.find((e) => e.id === r.eventId)! })).filter((x) => x.e && isUpcoming(x.e)).sort((a, b) => sortByDate(a.e, b.e)), [registrations, events, userId]);
  const [passIdx, setPassIdx] = useState(0);
  useEffect(() => setPassIdx(0), [userId]);
  const pass = passes[passIdx];
  const [tab, setTab] = useState<'pass' | 'agenda' | 'alerts'>('pass');
  const [banner, setBanner] = useState<{ id: number; title: string; message: string; type: NotificationType } | null>(null);
  const [f, setF] = useState(TEMPLATES[0]);
  const [sync, setSync] = useState(Date.now());
  const [spin, setSpin] = useState(false);
  const inbox = notifications.filter((n) => n.userId === userId).slice(0, 8);
  const today = todayYMD();
  const m = new Date().getHours() * 60 + new Date().getMinutes();
  const agenda = pass ? sessions.filter((x) => x.eventId === pass.e.id).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)) : [];

  useEffect(() => { setSync(Date.now()); }, [registrations, notifications]);
  useEffect(() => { if (!banner) return; const id = window.setTimeout(() => setBanner(null), 4200); return () => window.clearTimeout(id); }, [banner]);
  const [, force] = useState(0);
  useEffect(() => { const id = window.setInterval(() => force((x) => x + 1), 5000); return () => window.clearInterval(id); }, []);

  const send = () => {
    if (!guest || f.title.trim().length < 2) { toast.error('Add a title'); return; }
    notify(guest.id, f.type, f.title.trim(), f.message.trim(), '/guest/access');
    setBanner({ id: Date.now(), ...f });
    setTab('alerts');
    if (navigator.vibrate) navigator.vibrate([40, 30, 40]);
    toast.success('Test push sent', `Sent to ${guest.name}’s companion.`);
  };
  const resync = () => { setSpin(true); window.setTimeout(() => { setSpin(false); setSync(Date.now()); toast.info('Companion synced', 'Passes, agenda and alerts are up to date.'); }, 900); };

  return (
    <div>
      <PageHeader eyebrow="Experience" title="Mobile Companion Sync" description="Preview exactly what a guest sees on their phone — passes, live agenda and alerts — and send a test push." />
      <div className="grid grid-cols-12 gap-4 md:gap-6">
        {/* Phone */}
        <div className="col-span-12 flex justify-center lg:col-span-6 xl:col-span-5">
          <div className="relative w-[320px] shrink-0 rounded-[3rem] bg-[#0f1a13] p-3 shadow-[0_40px_80px_-30px_rgb(var(--c-shadow)/0.8),inset_0_0_0_2px_rgb(var(--c-champagne)/0.35)]" data-testid="phone">
            <div className="relative h-[640px] overflow-hidden rounded-[2.4rem] bg-ivory text-[#151717] [--pass-notch:#F2EDEB]">
              {/* status bar */}
              <div className="relative z-20 flex h-11 items-center justify-between px-7 pt-1 text-[0.7rem] font-semibold">
                <span className="font-mono">{new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
                <span className="absolute left-1/2 top-2 h-6 w-24 -translate-x-1/2 rounded-full bg-[#0f1a13]" aria-hidden />
                <span className="flex items-center gap-1"><Signal className="h-3 w-3" /><Wifi className="h-3 w-3" /><BatteryFull className="h-3.5 w-3.5" /></span>
              </div>
              {/* push banner */}
              <AnimatePresence>
                {banner && (
                  <motion.div key={banner.id} initial={{ y: -90, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: -90, opacity: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                    className="absolute inset-x-3 top-12 z-30 flex gap-3 rounded-2xl bg-white/95 p-3 shadow-[0_12px_30px_-10px_rgba(24,46,32,0.45)] ring-1 ring-black/5 backdrop-blur" role="status" data-testid="push-banner">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-forest"><LogoMark size={22} /></span>
                    <div className="min-w-0 flex-1"><p className="flex items-center justify-between text-[0.62rem] font-semibold uppercase tracking-wider text-[#5B5A58]">Eventopia<span className="font-normal normal-case">now</span></p><p className="truncate text-[0.82rem] font-semibold">{banner.title}</p><p className="line-clamp-2 text-[0.72rem] text-[#5B5A58]">{banner.message}</p></div>
                  </motion.div>
                )}
              </AnimatePresence>
              {/* app header */}
              <div className="flex items-center justify-between px-5 pb-3 pt-2">
                <div><p className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-[#9B816B]">Good {m < 720 ? 'morning' : m < 1080 ? 'afternoon' : 'evening'}</p><p className="font-display text-xl font-semibold leading-tight">{guest?.name.split(' ')[0] ?? 'Guest'}</p></div>
                <span className="flex items-center gap-1.5 rounded-full bg-forest/[0.07] px-2.5 py-1 text-[0.62rem] font-semibold text-forest"><span className="h-1.5 w-1.5 rounded-full bg-success" />Synced {relTime(new Date(sync).toISOString())}</span>
              </div>
              <div className="h-[calc(100%-11rem)] overflow-y-auto px-4 pb-4">
                <AnimatePresence mode="wait">
                  {tab === 'pass' && (
                    <motion.div key="pass" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.22 }}>
                      {pass ? (
                        <>
                          <PassCard reg={pass.r} event={pass.e} user={guest} venue={venues.find((v) => v.id === pass.e.venueId)} compact qrSize={84} />
                          {passes.length > 1 && <div className="mt-3 flex justify-center gap-1.5">{passes.map((p, i) => <button key={p.r.id} onClick={() => setPassIdx(i)} className={cn('h-2 rounded-full transition-all', i === passIdx ? 'w-6 bg-forest' : 'w-2 bg-[#A8A098]')} aria-label={`Pass ${i + 1}`} />)}</div>}
                          <p className="mt-3 text-center text-[0.7rem] text-[#5B5A58]">Brightness boosted · works offline</p>
                        </>
                      ) : <p className="py-16 text-center text-sm text-[#5B5A58]">No upcoming passes.</p>}
                    </motion.div>
                  )}
                  {tab === 'agenda' && (
                    <motion.ul key="agenda" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.22 }} className="space-y-2">
                      <li className="px-1 text-[0.7rem] font-semibold uppercase tracking-wider text-[#9B816B]">{pass?.e.title}</li>
                      {agenda.map((x) => { const live = x.date === today && timeToMin(x.startTime) <= m && m <= timeToMin(x.endTime); return (
                        <li key={x.id} className={cn('rounded-xl border p-3', live ? 'border-[#CFB68F] bg-[#CFB68F]/15' : 'border-[#A8A098]/40 bg-white')}>
                          <p className="flex items-center gap-1.5 font-mono text-[0.64rem] text-[#5B5A58]">{live && <span className="h-1.5 w-1.5 rounded-full bg-[#CFB68F]" />}{x.date !== pass?.e.date ? fmtDate(x.date, 'EEE') + ' · ' : ''}{fmtTime(x.startTime)}</p>
                          <p className="text-[0.8rem] font-semibold leading-snug">{x.title}</p>
                          <p className="text-[0.68rem] text-[#5B5A58]">{venues.find((v) => v.id === x.venueId)?.name.replace('The ', '')} · {x.track}</p>
                        </li>); })}
                      {!agenda.length && <li className="py-12 text-center text-sm text-[#5B5A58]">The agenda will appear here.</li>}
                    </motion.ul>
                  )}
                  {tab === 'alerts' && (
                    <motion.ul key="alerts" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.22 }} className="space-y-2">
                      <AnimatePresence initial={false}>
                        {inbox.map((n) => { const meta = NOTIFY_META[n.type]; return (
                          <motion.li key={n.id} layout initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className={cn('flex gap-2.5 rounded-xl border p-3', n.read ? 'border-[#A8A098]/30 bg-white' : 'border-[#CFB68F]/60 bg-[#CFB68F]/10')}>
                            <meta.icon className="mt-0.5 h-4 w-4 shrink-0 text-forest" />
                            <div className="min-w-0"><p className="text-[0.78rem] font-semibold">{n.title}</p><p className="line-clamp-2 text-[0.7rem] text-[#5B5A58]">{n.message}</p><p className="mt-0.5 text-[0.6rem] text-[#5B5A58]/80">{relTime(n.createdAt)}</p></div>
                          </motion.li>); })}
                      </AnimatePresence>
                      {!inbox.length && <li className="py-12 text-center text-sm text-[#5B5A58]">No alerts yet.</li>}
                    </motion.ul>
                  )}
                </AnimatePresence>
              </div>
              {/* tab bar */}
              <nav className="absolute inset-x-0 bottom-0 flex h-20 items-start justify-around border-t border-[#A8A098]/30 bg-white/90 px-4 pt-2 backdrop-blur" aria-label="Companion tabs">
                {([['pass', Ticket, 'Pass'], ['agenda', CalendarClock, 'Agenda'], ['alerts', BellRing, 'Alerts']] as const).map(([v, I, l]) => (
                  <button key={v} onClick={() => setTab(v)} className={cn('relative flex w-16 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[0.62rem] font-semibold', tab === v ? 'text-forest' : 'text-[#5B5A58]/70')}>
                    {tab === v && <SwitchPill layoutId="phone-tab" className="absolute inset-0 rounded-xl bg-[#CFB68F]/25" />}
                    <I className="relative h-5 w-5" /><span className="relative">{l}</span>
                    {v === 'alerts' && inbox.some((n) => !n.read) && <span className="absolute right-3 top-1 h-2 w-2 rounded-full bg-[#CFB68F]" />}
                  </button>
                ))}
              </nav>
              <span className="absolute bottom-1.5 left-1/2 h-1 w-28 -translate-x-1/2 rounded-full bg-[#151717]/80" aria-hidden />
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="col-span-12 space-y-4 md:space-y-6 lg:col-span-6 xl:col-span-7">
          <SpotlightTiltCard tone="forest" className="p-5 sm:p-6">
            <div className="relative z-[2] flex flex-col gap-4 sm:flex-row sm:items-center">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-champagne text-forest"><BellRing className="h-6 w-6" /></span>
              <div className="min-w-0 flex-1"><p className="font-display text-xl font-semibold text-ivory">Send Test Push Notification</p><p className="text-sm text-ivory/70">Drops a banner on the phone and lands in {guest?.name.split(' ')[0] ?? 'the guest'}’s alert centre.</p></div>
              <MagneticButton variant="champagne" size="lg" icon={<Send className="h-4 w-4" />} onClick={send} data-testid="send-push">Send test push</MagneticButton>
            </div>
          </SpotlightTiltCard>

          <div className="bento p-5 sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Preview as" className="sm:col-span-2"><Select value={userId} onChange={(e) => setUserId(e.target.value)}>{attendees.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.department}</option>)}</Select></Field>
              <Field label="Title"><Input placeholder="e.g. Doors open in 10 minutes" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
              <Field label="Category"><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as NotificationType })}>{(['announcement', 'reminder', 'schedule', 'capacity'] as NotificationType[]).map((tp) => <option key={tp} value={tp}>{NOTIFY_META[tp].label}</option>)}</Select></Field>
              <Field label="Message" className="sm:col-span-2"><Textarea placeholder="A short update for guests" rows={2} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">{TEMPLATES.map((tp) => <button key={tp.title} onClick={() => setF(tp)} className={cn('rounded-full border px-3 py-1.5 text-xs font-medium', f.title === tp.title ? 'border-champagne bg-champagne/15' : 'border-sage/45 hover:border-champagne')}>{tp.title}</button>)}</div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 md:gap-6">
            <div className="bento p-5">
              <p className="flex items-center gap-2 text-sm font-semibold"><RefreshCw className={cn('h-4 w-4 text-gold dark:text-champagne', spin && 'animate-spin')} />Sync status</p>
              <ul className="mt-3 space-y-2 text-sm">
                <li className="flex justify-between"><span className="text-muted">Passes</span><span className="font-mono">{passes.length}</span></li>
                <li className="flex justify-between"><span className="text-muted">Agenda items</span><span className="font-mono">{agenda.length}</span></li>
                <li className="flex justify-between"><span className="text-muted">Unread alerts</span><span className="font-mono">{inbox.filter((n) => !n.read).length}</span></li>
                <li className="flex justify-between"><span className="text-muted">Last sync</span><span className="flex items-center gap-1.5 font-mono text-xs"><LiveDot tone="success" />{relTime(new Date(sync).toISOString())}</span></li>
              </ul>
              <button onClick={resync} className="press mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-sage/50 text-sm font-semibold hover:border-champagne"><RefreshCw className="h-4 w-4" />Force sync</button>
            </div>
            <div className="bento p-5">
              <p className="flex items-center gap-2 text-sm font-semibold"><Smartphone className="h-4 w-4 text-gold dark:text-champagne" />Companion features</p>
              <ul className="mt-3 space-y-2 text-sm">
                {[[Ticket, 'Offline QR passes'], [CalendarClock, 'Live multi-track agenda'], [MapIcon, 'Room finder'], [Sparkles, 'AI picks by interest'], [Home, 'Wallet-style home screen']].map(([I, l]) => { const Icon = I as typeof Ticket; return <li key={l as string} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-success" /><Icon className="h-4 w-4 text-muted" />{l as string}</li>; })}
              </ul>
              <p className="mt-3 text-xs text-muted">Preview only — no app store build or real push service is connected.</p>
            </div>
          </div>
          <p className="text-xs text-muted">Signed in as {me.name} ({role}).</p>
        </div>
      </div>
    </div>
  );
}
