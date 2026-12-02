import { useEffect, useRef, useState, type DragEvent as RDragEvent, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Armchair, Copy, Eraser, GripVertical, Minus, PanelLeftClose, PanelLeftOpen, Plus, RotateCcw, RotateCw, Search, Sparkles, Trash2, Users, Wand2, X } from 'lucide-react';
import type { Registration, SeatShape, SeatTable } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { PageHeader, EmptyState, Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { useMyEvents, defaultEventId, rsvpOf } from '@/lib/organizer';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { cn } from '@/lib/utils';
import { FLOOR_RATIO, GROUPS, SHAPES, freeSpot, halfExtents, isFixture, nextName, normRotation, specOf } from '@/lib/seating';
import { FloorItem, ShapeIcon, useWidth } from '@/components/seating/FloorItem';
import { EventSelect } from './EventSelect';

/** dataTransfer type for dragging a new item from the palette onto the floor. */
const SHAPE_MIME = 'application/x-eventopia-shape';

type Draft = { shape: SeatShape; x: number; y: number; seats?: number; rotation?: number; name?: string };
/** One-click starting points for an empty floor. */
const PRESETS: { id: string; label: string; hint: string; items: Draft[] }[] = [
  { id: 'banquet', label: 'Banquet', hint: 'Stage and six round tables', items: [
    { shape: 'stage', x: 50, y: 12 }, ...[22, 50, 78].flatMap((x) => [{ shape: 'round' as const, x, y: 44 }, { shape: 'round' as const, x, y: 76 }]) ] },
  { id: 'theatre', label: 'Theatre', hint: 'Stage, podium and rows of chairs', items: [
    { shape: 'stage', x: 50, y: 11 }, { shape: 'podium', x: 76, y: 11 }, ...[33, 43, 53, 63, 73, 83].map((y) => ({ shape: 'row' as const, x: 50, y, seats: 10 })) ] },
  { id: 'boardroom', label: 'Boardroom', hint: 'One oval table facing a screen', items: [
    { shape: 'podium', x: 50, y: 12, name: 'Screen' }, { shape: 'oval', x: 50, y: 52, seats: 14 }, { shape: 'entrance', x: 50, y: 94 } ] },
  { id: 'reception', label: 'Reception', hint: 'Bar, buffet, cocktail tables and lounges', items: [
    { shape: 'bar', x: 22, y: 12 }, { shape: 'buffet', x: 76, y: 12 }, { shape: 'entrance', x: 50, y: 94 },
    ...[[20, 42], [40, 38], [60, 38], [80, 42], [30, 64], [50, 60], [70, 64]].map(([x, y]) => ({ shape: 'cocktail' as const, x, y })),
    { shape: 'sofa', x: 18, y: 82 }, { shape: 'sofa', x: 82, y: 82 } ] },
];

/**
 * Seating — a to-scale floor for the event. Add tables, single chairs, chair rows, sofas and room features
 * (stage, bar, entrance…) from the palette or by dragging them onto the floor; drag to arrange; customise the
 * selected item in the inspector (type, seats, rotation). Drag confirmed guests onto anything with seats, use
 * "Seat…" in the list, or let auto-seat do the first pass. The table name appears on each guest's pass.
 */
export default function Seating() {
  const me = useCurrentUser()!;
  const mine = useMyEvents().filter((e) => e.status !== 'cancelled');
  const [sp, setSp] = useSearchParams();
  const eventId = sp.get('event') && mine.some((e) => e.id === sp.get('event')) ? sp.get('event')! : defaultEventId(mine, (e) => useData.getState().tables.some((t) => t.eventId === e.id));
  const event = mine.find((e) => e.id === eventId);
  // Where an item is shown while it is being moved (pointer drag or arrow keys). The store — and so the server —
  // only gets the final position: one update per drag, one per burst of key presses.
  const [live, setLive] = useState<Record<string, { x: number; y: number }>>({});
  const tables = useData((s) => s.tables).filter((t) => t.eventId === eventId).map((t) => (live[t.id] ? { ...t, ...live[t.id] } : t));
  const regs = useData((s) => s.registrations);
  const users = useData((s) => s.users);
  const { addTable, addTablesBatch, updateTable, deleteTable, assignTable, autoSeat, clearSeating } = useData();
  const reduced = useReducedMotionPref();
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [dragReg, setDragReg] = useState<string | null>(null);
  const [overTable, setOverTable] = useState<string | null>(null);
  const [showGuests, setShowGuests] = useState(true);
  const [paletteDrag, setPaletteDrag] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);
  const floor = useRef<HTMLDivElement>(null);
  const unit = useWidth(floor) / 100;

  const confirmed = regs.filter((r) => r.eventId === eventId && r.status === 'approved' && rsvpOf(r) === 'accepted');
  const seatable = tables.filter((t) => !isFixture(t.shape));
  const unseated = confirmed.filter((r) => !r.tableId || !seatable.some((t) => t.id === r.tableId));
  const name = (r: Registration) => users.find((u) => u.id === r.userId)?.name ?? 'Guest';
  const org = (r: Registration) => users.find((u) => u.id === r.userId)?.department ?? '';
  const filtered = unseated.filter((r) => !q || `${name(r)} ${org(r)}`.toLowerCase().includes(q.toLowerCase()));
  const at = (t: SeatTable) => confirmed.filter((r) => r.tableId === t.id);
  const capacity = seatable.reduce((a, t) => a + t.seats, 0);
  const sel = tables.find((t) => t.id === selected);

  /** Keep an item's whole footprint on the floor (positions are % of width / height). */
  const clampPos = (t: Pick<SeatTable, 'shape' | 'seats' | 'rotation'>, x: number, y: number) => {
    const { hx, hy } = halfExtents(t);
    const fit = (v: number, lo: number, hi: number) => (lo > hi ? 50 : Math.max(lo, Math.min(hi, v)));
    return { x: Math.round(fit(x, hx + 0.5, 99.5 - hx) * 10) / 10, y: Math.round(fit(y, hy * FLOOR_RATIO + 0.8, 99.2 - hy * FLOOR_RATIO) * 10) / 10 };
  };
  const pointerPos = (clientX: number, clientY: number) => {
    const box = floor.current!.getBoundingClientRect();
    return { x: ((clientX - box.left) / box.width) * 100, y: ((clientY - box.top) / box.height) * 100 };
  };

  const seat = (regId: string, tableId: string | null) => {
    const res = assignTable(regId, tableId);
    if (!res.ok) toast.error('Can’t seat there', res.reason);
  };
  const onAuto = () => {
    if (!seatable.length) return toast.info('Add a table or chairs first');
    const n = autoSeat(eventId!, me.id);
    n ? toast.success(`Seated ${n} guest${n > 1 ? 's' : ''}`, 'VIPs first, colleagues kept together.') : toast.info(unseated.length ? 'No free seats left' : 'Everyone already has a seat');
  };
  const onClear = async () => {
    if (!(await confirm({ title: 'Clear the seating plan?', message: 'Every guest is unseated. The layout stays as it is.', confirmLabel: 'Clear seats', tone: 'danger' }))) return;
    clearSeating(eventId!, me.id); toast.success('Seating cleared');
  };
  const onAdd = (shape: SeatShape, at?: { x: number; y: number }) => {
    const seats = SHAPES[shape].seats;
    const pos = at ? clampPos({ shape, seats }, at.x, at.y) : freeSpot({ shape, seats }, tables);
    const id = addTable(eventId!, { shape, seats, ...pos });
    setSelected(id);
  };
  const onPreset = (p: (typeof PRESETS)[number]) => {
    const placed: Pick<SeatTable, 'name'>[] = [];
    // The whole layout goes to the server as one change (validated as a unit: all of it is saved, or none).
    addTablesBatch(eventId!, p.items.map((d) => {
      const nm = d.name ?? nextName(d.shape, placed);
      placed.push({ name: nm });
      return { shape: d.shape, seats: d.seats ?? SHAPES[d.shape].seats, rotation: d.rotation ?? 0, name: nm, ...clampPos({ shape: d.shape, seats: d.seats ?? SHAPES[d.shape].seats }, d.x, d.y) };
    }));
    toast.success(`${p.label} layout added`, 'Drag anything to fine-tune it.');
  };
  const onDuplicate = (t: SeatTable) => {
    const pos = clampPos(t, t.x + 4, t.y + 6);
    const id = addTable(eventId!, { shape: t.shape, seats: t.seats, rotation: t.rotation, name: nextName(t.shape, tables), ...pos });
    setSelected(id);
  };
  const onDelete = async (t: SeatTable) => {
    const n = at(t).length;
    if (n && !(await confirm({ title: `Delete ${t.name}?`, message: `${n} guest${n > 1 ? 's' : ''} will be unseated.`, confirmLabel: 'Delete', tone: 'danger' }))) return;
    deleteTable(t.id); setSelected(null); toast.success(`${t.name} removed`);
  };
  const rotate = (t: SeatTable, by: number) => {
    const rotation = normRotation((t.rotation ?? 0) + by);
    updateTable(t.id, { rotation, ...clampPos({ ...t, rotation }, t.x, t.y) });
  };
  const setSeats = (t: SeatTable, n: number) => {
    const seats = Math.max(at(t).length, n);
    updateTable(t.id, { seats, ...clampPos({ ...t, seats }, t.x, t.y) });
  };
  const setShape = (t: SeatTable, shape: SeatShape) => {
    const spec = SHAPES[shape];
    if (at(t).length > spec.max) return toast.error(`A ${spec.label.toLowerCase()} can’t hold ${at(t).length} guests`, 'Unseat some guests first.');
    const seats = Math.max(spec.min, Math.min(spec.max, t.shape === shape ? t.seats : Math.max(at(t).length, spec.seats)));
    const keepName = !isFixture(shape) && !isFixture(t.shape) && specOf(t.shape).prefix === spec.prefix;
    updateTable(t.id, { shape, seats, name: keepName ? t.name : nextName(shape, tables.filter((x) => x.id !== t.id)), ...clampPos({ ...t, shape, seats }, t.x, t.y) });
  };

  const dropLive = (id: string) => setLive((l) => { if (!(id in l)) return l; const { [id]: _, ...rest } = l; return rest; });
  /** Save an item's final position (skipped when it ended where it started, or was deleted meanwhile). */
  const commitPos = (id: string, pos: { x: number; y: number } | undefined) => {
    const stored = useData.getState().tables.find((x) => x.id === id);
    if (pos && stored && (stored.x !== pos.x || stored.y !== pos.y)) updateTable(id, pos);
    dropLive(id);
  };

  // move items around the floor (pointer events — mouse, pen and touch); keeps the grab point under the pointer.
  // The position is drawn at most once per frame and saved once, on release.
  type Move = { id: string; dx: number; dy: number; base: SeatTable; moved: boolean; pos?: { x: number; y: number }; raf: number };
  const moveRef = useRef<Move | null>(null);
  const endMove = (commit: boolean) => {
    const m = moveRef.current;
    moveRef.current = null;
    if (!m) return null;
    if (m.raf) cancelAnimationFrame(m.raf);
    setMoving(null);
    if (m.moved && commit) commitPos(m.id, m.pos); else dropLive(m.id);
    return m;
  };
  const onItemPointerDown = (e: RPointerEvent, t: SeatTable) => {
    if (e.button !== 0) return;
    flushKeys();
    endMove(false);
    const p = pointerPos(e.clientX, e.clientY);
    moveRef.current = { id: t.id, dx: p.x - t.x, dy: p.y - t.y, base: t, moved: false, raf: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onItemPointerMove = (e: RPointerEvent, t: SeatTable) => {
    const m = moveRef.current;
    if (!m || m.id !== t.id || !(e.buttons & 1)) return;
    const p = pointerPos(e.clientX, e.clientY);
    if (!m.moved && Math.hypot(p.x - m.dx - m.base.x, p.y - m.dy - m.base.y) < 0.4) return;
    if (!m.moved) setMoving(t.id);
    m.moved = true;
    m.pos = clampPos(m.base, p.x - m.dx, p.y - m.dy);
    if (!m.raf) m.raf = requestAnimationFrame(() => { m.raf = 0; if (moveRef.current === m && m.pos) setLive((l) => ({ ...l, [m.id]: m.pos! })); });
  };
  const onItemPointerUp = (t: SeatTable) => { const m = endMove(true); if (m && !m.moved) setSelected((s) => (s === t.id ? null : t.id)); else setSelected(t.id); };
  // The browser took the gesture over (e.g. a scroll on touch) or capture was lost without a release: put it back, save nothing.
  const onItemPointerCancel = () => { endMove(false); };

  // Arrow keys move the item at once; the position is saved 400 ms after the last press (a burst = one save).
  const keyRef = useRef<{ id: string; timer: number } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const flushKeys = () => {
    const k = keyRef.current;
    keyRef.current = null;
    if (!k) return;
    window.clearTimeout(k.timer);
    commitPos(k.id, liveRef.current[k.id]);
  };
  const flushRef = useRef(flushKeys);
  flushRef.current = flushKeys;
  useEffect(() => () => flushRef.current(), []);
  const onItemKey = (e: RKeyboardEvent, t: SeatTable) => {
    const step = e.shiftKey ? 2 : 0.5;
    const nudge = (dx: number, dy: number) => {
      e.preventDefault(); setSelected(t.id);
      if (keyRef.current && keyRef.current.id !== t.id) flushKeys();
      const pos = clampPos(t, t.x + dx, t.y + dy * FLOOR_RATIO);
      liveRef.current = { ...liveRef.current, [t.id]: pos };
      setLive((l) => ({ ...l, [t.id]: pos }));
      if (keyRef.current) window.clearTimeout(keyRef.current.timer);
      keyRef.current = { id: t.id, timer: window.setTimeout(() => flushRef.current(), 400) };
    };
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(selected === t.id ? null : t.id); }
    else if (e.key === 'ArrowLeft') nudge(-step, 0);
    else if (e.key === 'ArrowRight') nudge(step, 0);
    else if (e.key === 'ArrowUp') nudge(0, -step);
    else if (e.key === 'ArrowDown') nudge(0, step);
    else if (e.key.toLowerCase() === 'r') { e.preventDefault(); rotate(t, e.shiftKey ? -15 : 15); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onDelete(t); }
    else if (e.key === 'Escape') setSelected(null);
  };

  // palette → floor
  const onFloorDragOver = (e: RDragEvent) => { if (e.dataTransfer.types.includes(SHAPE_MIME)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } };
  const onFloorDrop = (e: RDragEvent) => {
    const shape = e.dataTransfer.getData(SHAPE_MIME) as SeatShape;
    if (!shape || !SHAPES[shape]) return;
    e.preventDefault(); setPaletteDrag(false);
    onAdd(shape, pointerPos(e.clientX, e.clientY));
  };

  return (
    <div className="w-full">
      <PageHeader eyebrow="Guests" title="Seating plan" description="Lay out the room to scale — tables, chairs, rows, lounges and room features — then drag guests into place or let auto-seat do the first pass. Guests see their table on their pass."
        actions={<div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Eraser className="h-4 w-4" />} onClick={onClear} disabled={!event || confirmed.every((r) => !r.tableId)}>Clear seats</Button>
          <Button variant="lime" icon={<Wand2 className="h-4 w-4" />} onClick={onAuto} disabled={!event}>Auto-seat</Button>
        </div>} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <EventSelect events={mine} value={eventId ?? ''} onChange={(v) => { setSp({ event: v }); setSelected(null); }} />
        {event && <p className="text-sm text-muted"><strong className="text-ink">{confirmed.length - unseated.length}</strong> of {confirmed.length} confirmed guests seated · <strong className="text-ink">{seatable.length}</strong> tables &amp; seating · {capacity} seats</p>}
      </div>

      {!event ? <EmptyState icon={Armchair} title="No events yet" message="Create an event to plan its seating." /> : (
        <div className={cn('grid gap-4', showGuests && 'lg:grid-cols-[17rem_minmax(0,1fr)]')}>
          {/* guest list */}
          {showGuests && (
            <aside className="flex max-h-[420px] flex-col rounded-[22px] border border-ink/10 bg-surface/80 p-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7.5rem)]" aria-labelledby="unseated-h"
              onDragOver={(e) => { if (dragReg) e.preventDefault(); }} onDrop={(e) => { e.preventDefault(); if (dragReg) seat(dragReg, null); setDragReg(null); }}>
              <div className="flex items-center gap-2">
                <h2 id="unseated-h" className="flex flex-1 items-center gap-2 font-extrabold text-ink"><Users className="h-4 w-4 text-gold dark:text-champagne" aria-hidden />Unseated <span className="text-sm font-semibold text-muted">{unseated.length}</span></h2>
                <button type="button" onClick={() => setShowGuests(false)} className="hidden h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink lg:flex" aria-label="Hide guest list (wider floor)" title="Hide guest list"><PanelLeftClose className="h-4 w-4" /></button>
              </div>
              <label className="relative mt-3">
                <span className="sr-only">Search unseated guests</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="input h-10 w-full pl-9" />
              </label>
              <ul className="mt-3 flex-1 space-y-1.5 overflow-y-auto pr-1">
                {filtered.length === 0 && <li className="py-8 text-center text-sm text-muted">{confirmed.length ? (unseated.length ? 'No matches.' : 'Everyone has a seat 🎉') : 'No confirmed guests yet.'}</li>}
                {filtered.map((r) => (
                  <li key={r.id} draggable onDragStart={(e) => { setDragReg(r.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', r.id); }} onDragEnd={() => { setDragReg(null); setOverTable(null); }}
                    className={cn('group relative flex cursor-grab items-center gap-2 rounded-xl border border-ink/10 bg-bg/40 p-2 transition hover:border-champagne/40 active:cursor-grabbing', dragReg === r.id && 'opacity-40')}>
                    <GripVertical className="h-4 w-4 shrink-0 text-muted/60" aria-hidden />
                    <Avatar name={name(r)} size={28} />
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-ink">{name(r)}{r.tier === 'vip' && <span className="ml-1.5 text-[0.62rem] font-extrabold text-gold-ink dark:text-champagne">VIP</span>}</span><span className="block truncate text-[0.72rem] text-muted">{org(r)}</span></span>
                    <label className="shrink-0">
                      <span className="sr-only">Seat {name(r)} at</span>
                      <select className="h-8 max-w-[92px] rounded-lg border border-ink/15 bg-bg px-1.5 text-xs font-semibold text-ink transition hover:border-champagne/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/50 dark:[color-scheme:dark]" value="" onChange={(e) => e.target.value && seat(r.id, e.target.value)}>
                        <option value="">Seat…</option>
                        {seatable.map((t) => <option key={t.id} value={t.id} disabled={at(t).length >= t.seats}>{t.name} ({at(t).length}/{t.seats})</option>)}
                      </select>
                    </label>
                  </li>
                ))}
              </ul>
              <p className="mt-3 border-t border-ink/10 pt-3 text-[0.72rem] text-muted">Only confirmed RSVPs appear. Drop a seated guest back here to unseat them.</p>
            </aside>
          )}

          <div className="min-w-0">
            {/* palette */}
            <div className="mb-3 flex items-stretch gap-x-4 gap-y-3 overflow-x-auto rounded-[22px] sm:flex-wrap sm:overflow-visible border border-ink/10 bg-surface/80 p-3" role="toolbar" aria-label="Add to the floor">
              {!showGuests && (
                <button type="button" onClick={() => setShowGuests(true)} className="flex shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2 text-[0.7rem] font-semibold text-muted hover:bg-ink/5 hover:text-ink" title="Show guest list">
                  <PanelLeftOpen className="h-5 w-5" aria-hidden />Guests
                </button>
              )}
              {GROUPS.map((g) => (
                <div key={g.id} className="shrink-0 sm:shrink sm:min-w-0">
                  <p className="mb-1.5 px-1 text-[0.62rem] font-bold uppercase tracking-[0.16em] text-muted">{g.label}</p>
                  <div className="flex gap-1.5 sm:flex-wrap">
                    {(Object.keys(SHAPES) as SeatShape[]).filter((s) => SHAPES[s].group === g.id).map((s) => (
                      <button key={s} type="button" draggable onClick={() => onAdd(s)} title={`${SHAPES[s].label} — ${SHAPES[s].hint}. Click to add, or drag onto the floor.`}
                        onDragStart={(e) => { e.dataTransfer.setData(SHAPE_MIME, s); e.dataTransfer.effectAllowed = 'copy'; setPaletteDrag(true); }} onDragEnd={() => setPaletteDrag(false)}
                        className="group flex w-[4.6rem] cursor-grab flex-col items-center gap-1 rounded-xl border border-transparent px-1 py-1.5 text-center transition-colors hover:border-champagne/50 hover:bg-champagne/10 active:cursor-grabbing">
                        <ShapeIcon shape={s} className="h-6 w-6 text-ink/70 transition-colors group-hover:text-gold-ink dark:group-hover:text-champagne" />
                        <span className="text-[0.68rem] font-semibold leading-tight text-ink/85">{SHAPES[s].label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* inspector — fixed height so the floor never jumps when the selection changes */}
            <div className="mb-3 flex min-h-[7.25rem] flex-col justify-center gap-2.5 rounded-[22px] border border-champagne/30 bg-surface/90 px-4 py-3" role="region" aria-label={sel ? `${sel.name} settings` : 'Item settings'}>
              {sel ? <Inspector t={sel} guests={at(sel)} name={name} onRename={(v) => updateTable(sel.id, { name: v.slice(0, 32) || specOf(sel.shape).prefix })}
                onShape={(s) => setShape(sel, s)} onSeats={(n) => setSeats(sel, n)} onRotate={(by) => rotate(sel, by)} onResetRotation={() => updateTable(sel.id, { rotation: 0, ...clampPos({ ...sel, rotation: 0 }, sel.x, sel.y) })}
                onDuplicate={() => onDuplicate(sel)} onDelete={() => onDelete(sel)} onClose={() => setSelected(null)} onUnseat={(id) => seat(id, null)} setDragReg={setDragReg} />
                : (
                  <>
                    <p className="text-sm font-semibold text-ink">Select anything on the floor to customise it</p>
                    <p className="text-[0.8rem] text-muted">Change its type, seats or rotation, rename it, duplicate or remove it. Drag items from the bar above onto the floor · <kbd className="rounded border border-ink/15 bg-bg px-1 font-mono text-[0.7rem] text-ink">R</kbd> rotates · arrow keys nudge · <kbd className="rounded border border-ink/15 bg-bg px-1 font-mono text-[0.7rem] text-ink">Delete</kbd> removes</p>
                  </>
                )}
            </div>

            {/* floor */}
            <div className="overflow-x-auto rounded-[22px] border border-ink/10">
              <div ref={floor} className={cn('relative aspect-[16/10] w-full min-w-[720px] touch-none select-none overflow-hidden bg-surface/60 transition-shadow', paletteDrag && 'shadow-[inset_0_0_0_3px_rgb(var(--c-champagne)/0.45)]')}
                style={{ backgroundImage: 'radial-gradient(ellipse at 50% 0%, rgb(var(--c-champagne) / 0.08), transparent 60%), linear-gradient(rgb(var(--c-ink) / 0.04) 1px, transparent 1px), linear-gradient(90deg, rgb(var(--c-ink) / 0.04) 1px, transparent 1px)', backgroundSize: `100% 100%, ${unit * 2.5}px ${unit * 2.5}px, ${unit * 2.5}px ${unit * 2.5}px` }}
                onDragOver={onFloorDragOver} onDrop={onFloorDrop} onPointerDown={(e) => { if (e.target === e.currentTarget) setSelected(null); }}
                role="application" aria-label={`Seating floor for ${event.title}`} data-testid="seating-floor">
                {tables.length === 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-start gap-4 p-6 pt-[9%] text-center">
                    <Armchair className="h-10 w-10 text-gold dark:text-champagne" aria-hidden />
                    <div><p className="font-bold text-ink">An empty room</p><p className="mt-1 max-w-sm text-sm text-muted">Add items from the bar above, drag them in, or start from a layout:</p></div>
                    <div className="flex flex-wrap justify-center gap-2">
                      {PRESETS.map((p) => (
                        <button key={p.id} type="button" onClick={() => onPreset(p)} className="rounded-2xl border border-ink/10 bg-surface px-4 py-2.5 text-left transition-colors hover:border-champagne">
                          <span className="block text-sm font-bold text-ink">{p.label}</span><span className="block text-[0.72rem] text-muted">{p.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {unit > 0 && tables.map((t) => {
                  const guests = at(t); const fixture = isFixture(t.shape); const full = guests.length >= t.seats; const isOver = overTable === t.id; const isSel = selected === t.id;
                  return (
                    <div key={t.id} className={cn('absolute -translate-x-1/2 -translate-y-1/2', isSel ? 'z-20' : fixture ? 'z-0' : 'z-10')} style={{ left: `${t.x}%`, top: `${t.y}%`, transition: reduced || moving === t.id ? 'none' : 'left 220ms var(--ease-out, ease-out), top 220ms var(--ease-out, ease-out)' }}
                      onDragOver={(e) => { if (dragReg && !fixture) { e.preventDefault(); setOverTable(t.id); } }} onDragLeave={() => setOverTable((o) => (o === t.id ? null : o))}
                      onDrop={(e) => { if (!dragReg || fixture) return; e.preventDefault(); e.stopPropagation(); seat(dragReg, t.id); setDragReg(null); setOverTable(null); }}>
                      <button type="button" aria-label={fixture ? `${t.name}. Press to edit.` : `${t.name}: ${guests.length} of ${t.seats} seats taken. Press to edit.`} aria-pressed={isSel}
                        onPointerDown={(e) => onItemPointerDown(e, t)} onPointerMove={(e) => onItemPointerMove(e, t)} onPointerUp={() => onItemPointerUp(t)} onPointerCancel={onItemPointerCancel} onLostPointerCapture={() => { if (moveRef.current?.id === t.id) onItemPointerCancel(); }} onBlur={() => { if (keyRef.current?.id === t.id) flushKeys(); }} onKeyDown={(e) => onItemKey(e, t)}
                        className="block cursor-move rounded-xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-champagne/40" data-testid="floor-item">
                        <FloorItem t={t} unit={unit} taken={guests.length} state={isOver ? (full ? 'overFull' : 'over') : isSel ? 'selected' : 'idle'} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {confirmed.length > 0 && unseated.length > 0 && seatable.length > 0 && (
              <p className="mt-3 flex items-center gap-2 text-sm text-muted"><Sparkles className="h-4 w-4 text-gold dark:text-champagne" aria-hidden />{unseated.length} guest{unseated.length > 1 ? 's' : ''} still need a seat{capacity < confirmed.length ? ` — and you’re ${confirmed.length - capacity} seats short` : ''}.</p>
            )}
            {confirmed.length === 0 && <p className="mt-3 text-sm text-muted">Guests appear in the list once they confirm. <Link className="font-semibold text-ink underline decoration-champagne/60 underline-offset-4" to={`/organizer/invitations?event=${eventId}`}>Manage invitations</Link></p>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Settings for the selected item: name, type, seats, rotation, duplicate / delete, and who is seated there. */
function Inspector({ t, guests, name, onRename, onShape, onSeats, onRotate, onResetRotation, onDuplicate, onDelete, onClose, onUnseat, setDragReg }: {
  t: SeatTable; guests: Registration[]; name: (r: Registration) => string; onRename: (v: string) => void; onShape: (s: SeatShape) => void; onSeats: (n: number) => void;
  onRotate: (by: number) => void; onResetRotation: () => void; onDuplicate: () => void; onDelete: () => void; onClose: () => void; onUnseat: (regId: string) => void; setDragReg: (id: string | null) => void;
}) {
  const spec = specOf(t.shape);
  const fixture = isFixture(t.shape);
  const fixedSeats = spec.min === spec.max;
  const label = 'text-[0.62rem] font-bold uppercase tracking-[0.14em] text-muted';
  const iconBtn = 'flex h-9 w-9 items-center justify-center rounded-lg border border-ink/10 text-ink transition-colors hover:border-champagne hover:bg-champagne/10 disabled:pointer-events-none disabled:opacity-35';
  return (
    <>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-2.5">
        <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-champagne/15 text-gold-ink dark:text-champagne sm:flex"><ShapeIcon shape={t.shape} className="h-5 w-5" /></span>
        <label className="w-40"><span className={label}>Name</span>
          <input className="input mt-1 h-9 w-full" value={t.name} placeholder={spec.prefix} onChange={(e) => onRename(e.target.value)} /></label>
        <label className="w-44"><span className={label}>Type</span>
          <select className="input mt-1 h-9 w-full dark:[color-scheme:dark]" value={t.shape} onChange={(e) => onShape(e.target.value as SeatShape)}>
            {GROUPS.map((g) => (
              <optgroup key={g.id} label={g.label}>
                {(Object.keys(SHAPES) as SeatShape[]).filter((s) => SHAPES[s].group === g.id).map((s) => <option key={s} value={s} disabled={guests.length > SHAPES[s].max}>{SHAPES[s].label}</option>)}
              </optgroup>
            ))}
          </select></label>
        {!fixture && (
          <div><span className={label}>Seats</span>
            {fixedSeats ? <p className="mt-1 flex h-9 items-center text-sm font-semibold text-ink">1 seat</p> : (
              <div className="mt-1 flex items-center gap-1">
                <button type="button" className={iconBtn} onClick={() => onSeats(t.seats - 1)} disabled={t.seats <= Math.max(spec.min, guests.length)} aria-label="One seat fewer"><Minus className="h-4 w-4" /></button>
                <span className="w-9 text-center font-mono text-sm font-semibold text-ink" aria-live="polite">{t.seats}</span>
                <button type="button" className={iconBtn} onClick={() => onSeats(t.seats + 1)} disabled={t.seats >= spec.max} aria-label="One seat more"><Plus className="h-4 w-4" /></button>
              </div>
            )}
          </div>
        )}
        <div><span className={label}>Rotation</span>
          <div className="mt-1 flex items-center gap-1">
            <button type="button" className={iconBtn} onClick={() => onRotate(-15)} aria-label="Rotate 15° anticlockwise"><RotateCcw className="h-4 w-4" /></button>
            <button type="button" onClick={onResetRotation} className="w-11 text-center font-mono text-sm font-semibold text-ink hover:text-gold-ink" title="Reset rotation">{t.rotation ?? 0}°</button>
            <button type="button" className={iconBtn} onClick={() => onRotate(15)} aria-label="Rotate 15° clockwise"><RotateCw className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={onDuplicate}>Duplicate</Button>
          <Button size="sm" variant="secondary" icon={<Trash2 className="h-4 w-4" />} onClick={onDelete}>Delete</Button>
          <button type="button" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink" aria-label="Close settings"><X className="h-4 w-4" /></button>
        </div>
      </div>
      {fixture ? <p className="text-[0.8rem] text-muted">{spec.label}s help guests find their way around — they don’t hold seats.</p> : (
        <ul className="flex gap-2 overflow-x-auto pb-0.5">
          {guests.length === 0 && <li className="text-[0.8rem] text-muted">Nobody here yet — drag guests in, or use “Seat…” in the list.</li>}
          {guests.map((r) => (
            <li key={r.id} draggable onDragStart={(e) => { setDragReg(r.id); e.dataTransfer.setData('text/plain', r.id); }} onDragEnd={() => setDragReg(null)}
              className="flex shrink-0 cursor-grab items-center gap-2 rounded-full border border-ink/10 bg-bg/40 py-1 pl-1 pr-1.5 text-sm">
              <Avatar name={name(r)} size={22} /><span className="font-semibold text-ink">{name(r)}</span>
              <button type="button" onClick={() => onUnseat(r.id)} className="flex h-6 w-6 items-center justify-center rounded-full text-muted hover:bg-danger/10 hover:text-danger" aria-label={`Unseat ${name(r)}`}><X className="h-3.5 w-3.5" /></button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
