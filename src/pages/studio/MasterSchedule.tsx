import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CalendarClock, Clock, LayoutList, Columns3, MapPin, Mic2, Minus, Pencil, Plus, Trash2, Users } from 'lucide-react';
import type { Role, Session } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { PageHeader, EmptyState } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Field, Input, NumberInput, Select, Textarea } from '@/components/ui/Field';
import { capacityNote } from '@/lib/capacity';
import { Drawer, Modal } from '@/components/ui/Modal';
import { MagneticButton, LiveDot } from '@/components/motion/MotionPrimitives';
import { Meter } from '@/components/charts/StudioCharts';
import { useScopeEvents, sessionConflicts } from '@/lib/studio';
import { addDaysYMD, cn, fmtDate, fmtTime, timeRange, timeToMin, todayYMD } from '@/lib/utils';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { useDevice } from '@/hooks/useMedia';
import { sortByDate, isUpcoming } from '@/lib/selectors';
import { SwitchPill } from '@/components/motion/SwitchPill';

const PX = 1.5; // px per minute
const KIND_STYLE: Record<NonNullable<Session['kind']>, string> = {
  keynote: 'bg-forest text-ivory border-forest dark:bg-champagne dark:text-forest dark:border-champagne',
  talk: 'bg-surface text-ink border-sage/60',
  panel: 'bg-sage/25 text-ink border-sage/70',
  workshop: 'bg-champagne/20 text-ink border-champagne/70',
  break: 'bg-surface2 text-muted border-line border-dashed',
  dining: 'bg-surface2 text-muted border-line border-dashed',
  performance: 'bg-[#5F5B5C] text-ivory border-[#5F5B5C]',
};
const KINDS: NonNullable<Session['kind']>[] = ['keynote', 'talk', 'panel', 'workshop', 'performance', 'break', 'dining'];

export default function MasterSchedule({ role }: { role: Role }) {
  const me = useCurrentUser()!;
  const sessions = useData((s) => s.sessions);
  const venues = useData((s) => s.venues).filter((v) => !v.partner);
  const adjust = useData((s) => s.adjustSessionCount);
  const deleteSession = useData((s) => s.deleteSession);
  const events = useScopeEvents(role);
  const { isMobile } = useDevice();
  const [sp, setSp] = useSearchParams();

  const withSessions = useMemo(() => {
    const list = events.filter((e) => e.status !== 'cancelled' && (sessions.some((x) => x.eventId === e.id) || isUpcoming(e)));
    return list.sort((a, b) => Number(isUpcoming(b)) - Number(isUpcoming(a)) || sortByDate(a, b));
  }, [events, sessions]);
  const linked = sessions.find((x) => x.id === sp.get('session'));
  const eventId = sp.get('event') && withSessions.some((e) => e.id === sp.get('event')) ? sp.get('event')! : linked?.eventId ?? withSessions.find((e) => sessions.some((x) => x.eventId === e.id) && isUpcoming(e))?.id ?? withSessions[0]?.id ?? '';
  const event = events.find((e) => e.id === eventId);
  const setParam = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };

  const evSessions = useMemo(() => sessions.filter((x) => x.eventId === eventId), [sessions, eventId]);
  const days = useMemo(() => {
    const ds = new Set(evSessions.map((x) => x.date));
    if (event) for (let i = 0; i < (event.days ?? 1); i++) ds.add(addDaysYMD(event.date, i));
    return [...ds].sort();
  }, [evSessions, event]);
  const [day, setDay] = useState(days[0] ?? '');
  useEffect(() => { if (!days.includes(day)) setDay(linked?.date && days.includes(linked.date) ? linked.date : days[0] ?? ''); }, [days, day, linked?.date]);

  const tracks = useMemo(() => [...new Set(evSessions.map((x) => x.track))], [evSessions]);
  const [track, setTrack] = useState('all');
  const [room, setRoom] = useState('all');
  useEffect(() => { setTrack('all'); setRoom('all'); }, [eventId]);
  const [view, setView] = useState<'timeline' | 'list'>('timeline');
  const mode = isMobile ? 'list' : view;

  const visible = evSessions.filter((x) => x.date === day && (track === 'all' || x.track === track) && (room === 'all' || x.venueId === room)).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const cols = (track === 'all' ? tracks : [track]).filter((tr) => visible.some((x) => x.track === tr) || track !== 'all');
  const daySessions = evSessions.filter((x) => x.date === day);
  const startMin = Math.floor(Math.min(8 * 60, ...daySessions.map((x) => timeToMin(x.startTime))) / 60) * 60;
  const endMin = Math.ceil(Math.max(18 * 60, ...daySessions.map((x) => timeToMin(x.endTime))) / 60) * 60;
  const hours = Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, i) => startMin + i * 60);
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
  const isToday = day === todayYMD();

  const open = sessions.find((x) => x.id === sp.get('session')) ?? null;
  const [edit, setEdit] = useState<Session | 'new' | null>(null);

  const conflictsOf = (x: Session) => sessionConflicts(evSessions, x).length > 0;

  return (
    <div>
      <PageHeader eyebrow="Core Ops" title="Master Schedule" description="Multi-day, multi-track agenda. Filter by track or venue, open any session for live headcount, and add slots with automatic overlap checks."
        actions={<MagneticButton icon={<Plus className="h-4 w-4" />} onClick={() => setEdit('new')} disabled={!event} data-testid="add-slot">Add slot</MagneticButton>} />

      {!withSessions.length ? <EmptyState icon={CalendarClock} title="No events to schedule" message="Create an event first, then build its agenda here." /> : (
        <>
          <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
            <Select value={eventId} onChange={(e) => { setParam('event', e.target.value); setParam('session', null); }} aria-label="Event" className="lg:max-w-sm">
              {withSessions.map((e) => <option key={e.id} value={e.id}>{e.title} · {fmtDate(e.date, 'MMM d')}</option>)}
            </Select>
            <div className="flex rounded-xl border border-sage/40 bg-surface p-1" role="tablist" aria-label="Day">
              {days.map((d, i) => (
                <button key={d} role="tab" aria-selected={day === d} onClick={() => setDay(d)} className={cn('relative h-9 rounded-lg px-3 text-sm font-semibold', day === d ? 'text-ivory dark:text-forest' : 'text-muted hover:text-ink')}>
                  {day === d && <SwitchPill layoutId="sched-day" className="absolute inset-0 rounded-lg bg-forest dark:bg-champagne" />}
                  <span className="relative">Day {i + 1} <span className="font-mono text-xs opacity-75">{fmtDate(d, 'MMM d')}</span></span>
                </button>
              ))}
            </div>
            <div className="flex flex-1 items-center gap-2 lg:justify-end">
              <Select value={room} onChange={(e) => setRoom(e.target.value)} aria-label="Venue" className="lg:max-w-[13rem]">
                <option value="all">All venues</option>
                {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
              <div className="hidden rounded-xl border border-sage/40 bg-surface p-1 md:flex" role="radiogroup" aria-label="View">
                {([['timeline', Columns3], ['list', LayoutList]] as const).map(([v, I]) => (
                  <button key={v} role="radio" aria-checked={view === v} onClick={() => setView(v)} className={cn('relative flex h-9 w-10 items-center justify-center rounded-lg', view === v ? 'text-ivory dark:text-forest' : 'text-muted')} aria-label={v}>
                    {view === v && <SwitchPill layoutId="sched-view" className="absolute inset-0 rounded-lg bg-forest dark:bg-champagne" />}<I className="relative h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto" role="radiogroup" aria-label="Track">
            {['all', ...tracks].map((tr) => (
              <button key={tr} role="radio" aria-checked={track === tr} onClick={() => setTrack(tr)} className={cn('relative h-9 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors', track === tr ? 'border-champagne text-ink' : 'border-sage/40 text-muted hover:text-ink')}>
                {track === tr && <SwitchPill layoutId="sched-track" className="absolute inset-0 rounded-full bg-champagne/20" />}
                <span className="relative">{tr === 'all' ? 'All tracks' : tr}</span>
              </button>
            ))}
          </div>

          <AnimatePresence mode="wait">
            <motion.div key={`${eventId}-${day}-${mode}-${track}-${room}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}>
              {!visible.length ? (
                <div className="bento"><EmptyState icon={CalendarClock} title="No sessions match" message={evSessions.length ? 'Try another day, track or venue.' : 'This event has no agenda yet — add the first slot.'} action={<Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setEdit('new')}>Add slot</Button>} /></div>
              ) : mode === 'timeline' ? (
                <div className="bento scroll-x overflow-x-auto">
                  <div className="relative" style={{ minWidth: 80 + cols.length * 220 }}>
                    <div className="sticky top-0 z-[3] flex border-b border-sage/30 bg-surface/95 backdrop-blur">
                      <div className="w-20 shrink-0" />
                      {cols.map((tr) => <div key={tr} className="min-w-0 flex-1 border-l border-sage/25 px-3 py-3"><p className="truncate text-sm font-semibold">{tr}</p><p className="truncate text-xs text-muted">{venues.find((v) => v.id === evSessions.find((x) => x.track === tr)?.venueId)?.name ?? '—'}</p></div>)}
                    </div>
                    <div className="relative flex" style={{ height: (endMin - startMin) * PX + 24 }}>
                      <div className="relative w-20 shrink-0">
                        {hours.map((h) => <span key={h} className="absolute right-3 -translate-y-1/2 font-mono text-[0.68rem] text-muted" style={{ top: (h - startMin) * PX + 12 }}>{fmtTime(`${String(h / 60).padStart(2, '0')}:00`)}</span>)}
                      </div>
                      {hours.map((h) => <span key={h} className="pointer-events-none absolute left-20 right-0 border-t border-dashed border-sage/25" style={{ top: (h - startMin) * PX + 12 }} />)}
                      {isToday && nowMin >= startMin && nowMin <= endMin && (
                        <span className="pointer-events-none absolute left-16 right-0 z-[2] flex items-center" style={{ top: (nowMin - startMin) * PX + 12 }}>
                          <span className="h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-champagne ring-4 ring-champagne/25" /><span className="h-px flex-1 -translate-y-1/2 bg-champagne" />
                        </span>
                      )}
                      {cols.map((tr) => (
                        <div key={tr} className="relative min-w-0 flex-1 border-l border-sage/25">
                          {visible.filter((x) => x.track === tr).map((x, i) => {
                            const top = (timeToMin(x.startTime) - startMin) * PX + 12;
                            const h = Math.max(34, (timeToMin(x.endTime) - timeToMin(x.startTime)) * PX - 4);
                            const live = isToday && timeToMin(x.startTime) <= nowMin && nowMin <= timeToMin(x.endTime);
                            const clash = conflictsOf(x);
                            return (
                              <motion.button key={x.id} layoutId={`sess-${x.id}`} onClick={() => setParam('session', x.id)} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.3 }}
                                className={cn('absolute inset-x-1.5 overflow-hidden rounded-xl border px-2.5 py-1.5 text-left shadow-sm transition-shadow hover:shadow-glow', KIND_STYLE[x.kind ?? 'talk'], live && 'ring-2 ring-champagne', clash && 'outline outline-2 outline-offset-1 outline-danger/70')}
                                style={{ top, height: h }} aria-label={`${x.title}, ${timeRange(x.startTime, x.endTime)}`}>
                                <p className="flex items-center gap-1.5 font-mono text-[0.64rem] opacity-80">{live && <LiveDot />}{fmtTime(x.startTime)}–{fmtTime(x.endTime)}{clash && <AlertTriangle className="h-3 w-3 text-danger" />}</p>
                                <p className="line-clamp-2 text-[0.8rem] font-semibold leading-snug">{x.title}</p>
                                {h > 70 && <p className="mt-0.5 truncate text-[0.7rem] opacity-75">{x.speaker}</p>}
                              </motion.button>
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <ol className="space-y-2.5">
                  {visible.map((x, i) => {
                    const live = isToday && timeToMin(x.startTime) <= nowMin && nowMin <= timeToMin(x.endTime);
                    return (
                      <motion.li key={x.id} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                        <button onClick={() => setParam('session', x.id)} className={cn('bento flex w-full items-stretch gap-3 p-3.5 text-left hover:border-champagne', live && 'border-champagne')}>
                          <div className="w-16 shrink-0 text-center"><p className="font-mono text-sm font-semibold">{fmtTime(x.startTime).replace(' ', '\u00a0')}</p><p className="font-mono text-[0.68rem] text-muted">{timeToMin(x.endTime) - timeToMin(x.startTime)}m</p></div>
                          <span className={cn('w-1 shrink-0 rounded-full', x.kind === 'keynote' ? 'bg-forest dark:bg-champagne' : x.kind === 'workshop' ? 'bg-champagne' : 'bg-sage')} />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-2 text-[0.7rem] font-semibold uppercase tracking-wider text-muted">{live && <LiveDot />}{x.track} · {x.kind}{conflictsOf(x) && <span className="flex items-center gap-1 text-danger"><AlertTriangle className="h-3 w-3" />overlap</span>}</p>
                            <p className="mt-0.5 font-semibold leading-snug">{x.title}</p>
                            <p className="mt-0.5 truncate text-xs text-muted">{x.speaker} · {venues.find((v) => v.id === x.venueId)?.name}</p>
                          </div>
                          <div className="hidden w-28 shrink-0 self-center sm:block"><p className="mb-1 text-right font-mono text-xs"><b>{x.attended}</b>/{x.capacity}</p><Meter value={x.capacity ? x.attended / x.capacity : 0} tone="auto" height={6} /></div>
                        </button>
                      </motion.li>
                    );
                  })}
                </ol>
              )}
            </motion.div>
          </AnimatePresence>
        </>
      )}

      <Drawer open={!!open} onClose={() => setParam('session', null)} title="Session"
        footer={open && <div className="flex gap-2"><Button variant="secondary" className="flex-1" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(open)}>Edit</Button><Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={async () => { if (await confirm({ title: 'Delete session?', message: `“${open.title}” will be removed from the agenda.`, confirmLabel: 'Delete', tone: 'danger' })) { deleteSession(open.id, me.id); setParam('session', null); toast.success('Session deleted'); } }}>Delete</Button></div>}>
        {open && (
          <div className="space-y-5">
            <div>
              <span className={cn('inline-flex rounded-full border px-2.5 py-0.5 text-[0.68rem] font-semibold uppercase tracking-wider', KIND_STYLE[open.kind ?? 'talk'])}>{open.kind}</span>
              <h3 className="mt-2 font-display text-2xl font-semibold leading-tight">{open.title}</h3>
              <p className="mt-1 text-sm text-muted">{open.description}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-surface2/60 p-3"><dt className="flex items-center gap-1.5 text-xs text-muted"><Clock className="h-3.5 w-3.5" />When</dt><dd className="mt-1 font-medium">{fmtDate(open.date, 'EEE, MMM d')}<br /><span className="font-mono text-xs">{timeRange(open.startTime, open.endTime)}</span></dd></div>
              <div className="rounded-xl bg-surface2/60 p-3"><dt className="flex items-center gap-1.5 text-xs text-muted"><MapPin className="h-3.5 w-3.5" />Venue</dt><dd className="mt-1 font-medium">{venues.find((v) => v.id === open.venueId)?.name}<br /><span className="text-xs text-muted">{open.track}</span></dd></div>
              <div className="col-span-2 rounded-xl bg-surface2/60 p-3"><dt className="flex items-center gap-1.5 text-xs text-muted"><Mic2 className="h-3.5 w-3.5" />Speaker</dt><dd className="mt-1 font-medium">{open.speaker}{open.speakerRole && <span className="block text-xs font-normal text-muted">{open.speakerRole}</span>}</dd></div>
            </dl>
            <div className="rounded-2xl border border-sage/40 p-4">
              <div className="mb-2 flex items-center justify-between"><p className="flex items-center gap-1.5 text-sm font-semibold"><Users className="h-4 w-4" />Live headcount</p><p className="font-mono text-sm"><b className="text-lg">{open.attended}</b> / {open.capacity}</p></div>
              <Meter value={open.capacity ? open.attended / open.capacity : 0} tone="auto" height={10} label="Headcount" />
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="secondary" icon={<Minus className="h-4 w-4" />} onClick={() => adjust(open.id, -1)} disabled={open.attended <= 0} aria-label="Remove one from headcount">Out</Button>
                <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => adjust(open.id, 1)} disabled={open.attended >= open.capacity} aria-label="Add one to headcount">In</Button>
                <span className="ml-auto self-center text-xs text-muted">{open.capacity ? Math.round((open.attended / open.capacity) * 100) : 0}% full</span>
              </div>
            </div>
            {sessionConflicts(evSessions, open).length > 0 && (
              <div className="flex gap-2 rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm text-danger"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><p>Overlaps with {sessionConflicts(evSessions, open).map((c) => `“${c.title}”`).join(', ')}.</p></div>
            )}
          </div>
        )}
      </Drawer>

      {edit && event && <SlotModal key={edit === 'new' ? 'new' : edit.id} initial={edit === 'new' ? undefined : edit} eventId={event.id} days={days} defaultDay={day} tracks={tracks} onClose={() => setEdit(null)} />}
    </div>
  );
}

function SlotModal({ initial, eventId, days, defaultDay, tracks, onClose }: { initial?: Session; eventId: string; days: string[]; defaultDay: string; tracks: string[]; onClose: () => void }) {
  const me = useCurrentUser()!;
  const sessions = useData((s) => s.sessions);
  const venues = useData((s) => s.venues).filter((v) => !v.partner);
  const saveSession = useData((s) => s.saveSession);
  const event = useData((s) => s.events.find((e) => e.id === eventId))!;
  const [f, setF] = useState({
    title: initial?.title ?? '', track: initial?.track ?? tracks[0] ?? 'Main Stage', newTrack: '', venueId: initial?.venueId ?? event.venueId, date: initial?.date ?? defaultDay ?? event.date,
    startTime: initial?.startTime ?? '10:00', endTime: initial?.endTime ?? '11:00', speaker: initial?.speaker ?? '', speakerRole: initial?.speakerRole ?? '', kind: initial?.kind ?? 'talk',
    capacity: String(initial?.capacity ?? Math.min(event.maxParticipants, venues.find((v) => v.id === event.venueId)?.capacity ?? 100)), description: initial?.description ?? '',
  });
  const [ack, setAck] = useState(false);
  const set = (p: Partial<typeof f>) => { setF((x) => ({ ...x, ...p })); setAck(false); };
  const trackName = f.track === '__new' ? f.newTrack.trim() : f.track;
  // A new event has no tracks yet: still list the default one so the picker shows what will be saved.
  const trackOptions = useMemo(() => [...new Set([...tracks, initial?.track ?? tracks[0] ?? 'Main Stage'])], [tracks, initial?.track]);
  const conflicts = sessionConflicts(sessions, { id: initial?.id, eventId, date: f.date, startTime: f.startTime, endTime: f.endTime, venueId: f.venueId, track: trackName });
  const timeErr = timeToMin(f.endTime) <= timeToMin(f.startTime) ? 'End must be after start' : undefined;
  const cap = venues.find((v) => v.id === f.venueId)?.capacity ?? 0;
  const capNote = capacityNote(Number(f.capacity) || 0, cap);
  const valid = f.title.trim().length >= 3 && trackName && f.speaker.trim() && !timeErr;

  const submit = () => {
    if (!valid) { toast.error('Check the form', 'Title, track, speaker and a valid time are required.'); return; }
    if (capNote?.tone === 'error') { toast.error('Capacity too high', capNote.text); return; }
    if (conflicts.length && !ack) { setAck(true); return; }
    saveSession({ id: initial?.id, eventId, title: f.title.trim(), track: trackName, venueId: f.venueId, date: f.date, startTime: f.startTime, endTime: f.endTime, speaker: f.speaker.trim(), speakerRole: f.speakerRole.trim() || undefined, kind: f.kind as Session['kind'], capacity: Math.min(Number(f.capacity) || cap, cap), description: f.description.trim() || `${f.title.trim()} with ${f.speaker.trim()}.`, attended: initial?.attended }, me.id);
    toast.success(initial ? 'Session updated' : 'Slot added', conflicts.length ? 'Saved with an overlap — keep an eye on the venue.' : `${f.title.trim()} · ${timeRange(f.startTime, f.endTime)}`);
    onClose();
  };

  return (
    <Modal open onClose={onClose} title={initial ? 'Edit session' : 'Add slot'} description={event.title} size="lg"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button variant={conflicts.length && ack ? 'danger' : 'primary'} onClick={submit} data-testid="save-slot">{conflicts.length && ack ? 'Save anyway' : initial ? 'Save changes' : 'Add slot'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title" required className="sm:col-span-2"><Input value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Fireside: Designing with daylight" /></Field>
        <Field label="Track" required>
          <Select value={f.track} onChange={(e) => set({ track: e.target.value })}>{trackOptions.map((tr) => <option key={tr}>{tr}</option>)}<option value="__new">+ New track…</option></Select>
        </Field>
        {f.track === '__new' ? <Field label="New track name" required><Input value={f.newTrack} onChange={(e) => set({ newTrack: e.target.value })} placeholder="e.g. Garden Stage" /></Field> : (
          <Field label="Venue" required><Select value={f.venueId} onChange={(e) => set({ venueId: e.target.value })} data-testid="slot-venue">{venues.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.capacity}</option>)}</Select></Field>
        )}
        {f.track === '__new' && <Field label="Venue" required><Select value={f.venueId} onChange={(e) => set({ venueId: e.target.value })} data-testid="slot-venue">{venues.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.capacity}</option>)}</Select></Field>}
        <Field label="Day" required><Select value={f.date} onChange={(e) => set({ date: e.target.value })}>{days.map((d, i) => <option key={d} value={d}>Day {i + 1} · {fmtDate(d, 'EEE MMM d')}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3 sm:col-span-2">
          <Field label="Start" required><Input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} /></Field>
          <Field label="End" required error={timeErr}><Input type="time" value={f.endTime} onChange={(e) => set({ endTime: e.target.value })} invalid={!!timeErr} /></Field>
        </div>
        <Field label="Speaker" required><Input placeholder="e.g. Dr. Lena Ortiz" value={f.speaker} onChange={(e) => set({ speaker: e.target.value })} /></Field>
        <Field label="Speaker role"><Input placeholder="e.g. Head of Research, Atlas Labs" value={f.speakerRole} onChange={(e) => set({ speakerRole: e.target.value })} /></Field>
        <Field label="Format"><Select value={f.kind} onChange={(e) => set({ kind: e.target.value as typeof f.kind })}>{KINDS.map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}</Select></Field>
        <Field label="Capacity" error={capNote?.tone === 'error' ? capNote.text : undefined} warning={capNote?.tone === 'warning' ? capNote.text : undefined} hint={capNote?.tone === 'hint' ? capNote.text : undefined}>
          <div className="relative">
            <NumberInput placeholder={`Up to ${cap}`} max={10000} value={Number(f.capacity) || 0} onValue={(n) => set({ capacity: n ? String(n) : '' })} className={cn(capNote?.overBy ? 'pr-[5.5rem]' : undefined)} invalid={capNote?.tone === 'error'} data-warn={capNote?.tone === 'warning' ? 'true' : undefined} data-testid="slot-capacity" />
            {!!capNote?.overBy && <button type="button" onClick={() => set({ capacity: String(cap) })} className="absolute right-1.5 top-1/2 z-[1] -translate-y-1/2 rounded-lg bg-danger/10 px-2.5 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger/20">Use {cap}</button>}
          </div>
        </Field>
        <Field label="Description" className="sm:col-span-2"><Textarea placeholder="What attendees will take away from this session" rows={2} value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
      </div>
      <AnimatePresence>
        {conflicts.length > 0 && !timeErr && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden" role="alert" data-testid="overlap-warning">
            <div className="mt-4 flex gap-3 rounded-xl border border-danger/30 bg-danger/5 p-3.5 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
              <div>
                <p className="font-semibold text-danger">Overlap warning</p>
                <ul className="mt-1 space-y-0.5 text-muted">{conflicts.map((c) => <li key={c.id}>“{c.title}” · {timeRange(c.startTime, c.endTime)} · {c.venueId === f.venueId ? venues.find((v) => v.id === c.venueId)?.name : `${c.track} track`}</li>)}</ul>
                {ack && <p className="mt-1.5 text-xs font-medium text-danger">Press “Save anyway” to keep both slots.</p>}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
}
