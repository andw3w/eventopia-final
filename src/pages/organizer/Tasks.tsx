import { useEffect, useMemo, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, ListTodo, Pencil, Trash2, ChevronRight, ChevronLeft, CalendarClock, UserPlus, Users, GripVertical } from 'lucide-react';
import type { Task, TaskStatus } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useMyEvents, useEventParam } from '@/hooks/useMyEvents';
import { useDevice } from '@/hooks/useMedia';
import { PageHeader, Card, CardHeader, EmptyState, Avatar, Tabs } from '@/components/ui/Misc';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field, Input, Select, Textarea } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { EventPicker } from '@/components/event/EventPicker';
import { ProgressTrail } from '@/components/event/ProgressTrail';
import { cn, daysUntil, fmtDate, todayYMD, addDaysYMD } from '@/lib/utils';
import { toast } from '@/store/toast';
import { confirm } from '@/store/confirm';

const COLS: { id: TaskStatus; label: string; dot: string }[] = [
  { id: 'todo', label: 'To Do', dot: 'bg-champagne' },
  { id: 'in_progress', label: 'In Progress', dot: 'bg-sage' },
  { id: 'completed', label: 'Completed', dot: 'bg-success' },
];
const PRI = { high: { tone: 'danger', label: 'High' }, medium: { tone: 'warning', label: 'Medium' }, low: { tone: 'neutral', label: 'Low' } } as const;

const schema = z.object({
  title: z.string().trim().min(3, 'Give the task a short title.'),
  description: z.string().optional(),
  eventId: z.string().min(1, 'Choose an event.'),
  assigneeId: z.string().min(1, 'Assign someone.'),
  priority: z.enum(['low', 'medium', 'high']),
  deadline: z.string().min(1, 'Set a deadline.'),
  status: z.enum(['todo', 'in_progress', 'completed']),
});
type V = z.infer<typeof schema>;

export default function Tasks() {
  const me = useCurrentUser()!;
  const mine = useMyEvents();
  const { tasks, team, saveTask, deleteTask, setTaskStatus, addTeamMember } = useData();
  const { isMobile } = useDevice();
  const [eventId, setEventId] = useEventParam(undefined, true, mine);
  const [assignee, setAssignee] = useState('all');
  const [priority, setPriority] = useState('all');
  const [edit, setEdit] = useState<Task | 'new' | null>(null);
  const [teamOpen, setTeamOpen] = useState(false);
  const [mobileCol, setMobileCol] = useState<TaskStatus>('todo');
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);

  const ids = useMemo(() => new Set(eventId === 'all' ? mine.map((e) => e.id) : [eventId]), [mine, eventId]);
  const scoped = tasks.filter((t) => ids.has(t.eventId));
  const rows = scoped.filter((t) => (assignee === 'all' || t.assigneeId === assignee) && (priority === 'all' || t.priority === priority));
  const done = scoped.filter((t) => t.status === 'completed').length;

  const move = (t: Task, s: TaskStatus) => { if (t.status === s) return; const prev = t.status; setTaskStatus(t.id, s, me.id); toast.success(`Moved to ${COLS.find((c) => c.id === s)!.label}`, t.title, { label: 'Undo', onClick: () => setTaskStatus(t.id, prev, me.id) }); };
  const remove = async (t: Task) => { if (await confirm({ title: 'Delete task?', message: t.title, confirmLabel: 'Delete', tone: 'danger' })) { deleteTask(t.id); toast.success('Task deleted', undefined, { label: 'Undo', onClick: () => saveTask(t, me.id) }); } };

  if (!mine.length) return <div><PageHeader title="Tasks & Team" /><Card><EmptyState icon={ListTodo} title="No events yet" action={<ButtonLink to="/organizer/events/new">Create event</ButtonLink>} /></Card></div>;

  const column = (col: (typeof COLS)[number]) => {
    const items = rows.filter((t) => t.status === col.id).sort((a, b) => a.deadline.localeCompare(b.deadline) || ['high', 'medium', 'low'].indexOf(a.priority) - ['high', 'medium', 'low'].indexOf(b.priority));
    return (
      <section key={col.id} aria-label={col.label}
        onDragOver={(e) => { e.preventDefault(); setOver(col.id); }} onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); const t = tasks.find((x) => x.id === e.dataTransfer.getData('text/plain')); if (t) move(t, col.id); setOver(null); setDragging(null); }}
        className={cn('flex min-h-[200px] flex-col rounded-2xl border border-line bg-surface2/50 p-3 transition-colors', over === col.id && 'border-gold bg-brand/5')}>
        {!isMobile && <header className="mb-3 flex items-center gap-2 px-1"><span className={cn('h-2.5 w-2.5 rounded-full', col.dot)} /><h2 className="text-sm font-semibold">{col.label}</h2><span className="rounded-full bg-line/70 px-2 text-xs tabular">{items.length}</span>
          {col.id === 'todo' && <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Add task" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /></Button>}</header>}
        <ul className="flex flex-1 flex-col gap-2">
          <AnimatePresence initial={false}>
            {items.map((t) => <TaskCard key={t.id} t={t} showEvent={eventId === 'all'} dragging={dragging === t.id} onDragStart={() => setDragging(t.id)} onDragEnd={() => { setDragging(null); setOver(null); }} onEdit={() => setEdit(t)} onDelete={() => remove(t)} onMove={(s) => move(t, s)} />)}
          </AnimatePresence>
          {!items.length && <li className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-line p-6 text-center text-xs text-muted">{isMobile ? 'Nothing here.' : 'Drop tasks here'}</li>}
        </ul>
      </section>
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Operations" title="Tasks & team" description="Plan the work behind each event. Drag cards between columns on desktop, or use the arrow buttons on touch devices."
        actions={<><Button variant="secondary" icon={<Users className="h-4 w-4" />} onClick={() => setTeamOpen(true)}>Team ({team.length})</Button><Button icon={<Plus className="h-4 w-4" />} onClick={() => setEdit('new')}>New task</Button></>} />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <EventPicker events={mine} value={eventId} onChange={setEventId} allowAll />
        <div className="grid grid-cols-2 gap-2 lg:flex">
          <Select value={assignee} onChange={(e) => setAssignee(e.target.value)} aria-label="Filter by assignee"><option value="all">Everyone</option>{team.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          <Select value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Filter by priority"><option value="all">Any priority</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></Select>
        </div>
        <div className="lg:ml-auto lg:w-64"><ProgressTrail value={done} max={Math.max(1, scoped.length)} label="Progress" detail={`${done}/${scoped.length} done`} tone="sage" /></div>
      </div>
      {isMobile ? (
        <>
          <Tabs value={mobileCol} onChange={setMobileCol} layoutId="task-col" className="w-full" items={COLS.map((c) => ({ value: c.id, label: c.label, count: rows.filter((t) => t.status === c.id).length }))} />
          {column(COLS.find((c) => c.id === mobileCol)!)}
        </>
      ) : <div className="grid gap-4 md:grid-cols-3">{COLS.map(column)}</div>}

      {edit && <TaskModal initial={edit === 'new' ? undefined : edit} defaultEvent={eventId !== 'all' ? eventId : mine[0].id} onClose={() => setEdit(null)} onSave={(v) => { saveTask({ ...v, id: edit === 'new' ? undefined : edit.id }, me.id); toast.success(edit === 'new' ? 'Task created' : 'Task updated', v.title); setEdit(null); }} />}
      <TeamModal open={teamOpen} onClose={() => setTeamOpen(false)} onAdd={(m) => { addTeamMember(m); toast.success('Team member added', m.name); }} />
    </div>
  );
}

function TaskCard({ t, showEvent, dragging, onDragStart, onDragEnd, onEdit, onDelete, onMove }: { t: Task; showEvent: boolean; dragging: boolean; onDragStart: () => void; onDragEnd: () => void; onEdit: () => void; onDelete: () => void; onMove: (s: TaskStatus) => void }) {
  const { team, events } = useData();
  const a = team.find((m) => m.id === t.assigneeId);
  const d = daysUntil(t.deadline);
  const idx = COLS.findIndex((c) => c.id === t.status);
  const late = d < 0 && t.status !== 'completed';
  return (
    <motion.li layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: dragging ? 0.4 : 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
      draggable onDragStart={(e) => { (e as unknown as React.DragEvent).dataTransfer.setData('text/plain', t.id); onDragStart(); }} onDragEnd={onDragEnd}
      className={cn('group rounded-xl border bg-surface p-3 shadow-soft', late ? 'border-danger/40' : 'border-line')}>
      <div className="flex items-start gap-2">
        <GripVertical className="mt-0.5 hidden h-4 w-4 shrink-0 cursor-grab text-muted/60 md:block" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className={cn('text-sm font-semibold', t.status === 'completed' && 'text-muted line-through')}>{t.title}</p>
          {showEvent && <p className="truncate text-xs text-muted">{events.find((e) => e.id === t.eventId)?.title}</p>}
          {t.description && <p className="mt-1 line-clamp-2 text-xs text-muted">{t.description}</p>}
        </div>
        <div className="flex shrink-0 opacity-100 can-hover:opacity-0 can-hover:group-hover:opacity-100 can-hover:group-focus-within:opacity-100">
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${t.title}`} onClick={onEdit}><Pencil className="h-3.5 w-3.5" /></Button>
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${t.title}`} onClick={onDelete}><Trash2 className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge tone={PRI[t.priority].tone}>{PRI[t.priority].label}</Badge>
        <Badge tone={late ? 'danger' : d <= 1 && t.status !== 'completed' ? 'warning' : 'neutral'}><CalendarClock className="h-3 w-3" />{late ? `${-d}d overdue` : fmtDate(t.deadline, 'MMM d')}</Badge>
        <span className="ml-auto flex items-center gap-1.5" title={a?.name}><Avatar name={a?.name ?? '?'} size={22} /><span className="max-w-[6rem] truncate text-xs text-muted">{a?.name.split(' ')[0] ?? 'Unassigned'}</span></span>
      </div>
      <div className="mt-2 flex justify-between border-t border-line/60 pt-2">
        <Button variant="ghost" size="sm" disabled={idx === 0} onClick={() => onMove(COLS[idx - 1].id)} aria-label="Move left"><ChevronLeft className="h-4 w-4" />{idx > 0 ? COLS[idx - 1].label : ''}</Button>
        <Button variant="ghost" size="sm" disabled={idx === 2} onClick={() => onMove(COLS[idx + 1].id)} aria-label="Move right">{idx < 2 ? COLS[idx + 1].label : ''}<ChevronRight className="h-4 w-4" /></Button>
      </div>
    </motion.li>
  );
}

function TaskModal({ initial, defaultEvent, onClose, onSave }: { initial?: Task; defaultEvent: string; onClose: () => void; onSave: (v: V) => void }) {
  const mine = useMyEvents();
  const team = useData((s) => s.team);
  const { register, handleSubmit, formState: { errors } } = useForm<V>({ resolver: zodResolver(schema), defaultValues: { title: initial?.title ?? '', description: initial?.description ?? '', eventId: initial?.eventId ?? defaultEvent, assigneeId: initial?.assigneeId ?? team[0]?.id ?? '', priority: initial?.priority ?? 'medium', deadline: initial?.deadline ?? addDaysYMD(todayYMD(), 3), status: initial?.status ?? 'todo' } });
  return (
    <Modal open onClose={onClose} title={initial ? 'Edit task' : 'New task'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="task-form">{initial ? 'Save' : 'Create task'}</Button></>}>
      <form id="task-form" className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit(onSave)} noValidate>
        <Field label="Title" required error={errors.title?.message} className="sm:col-span-2"><Input placeholder="e.g. Confirm catering numbers" {...register('title')} invalid={!!errors.title} autoFocus /></Field>
        <Field label="Details" className="sm:col-span-2"><Textarea placeholder="Notes, links or a checklist" rows={3} {...register('description')} /></Field>
        <Field label="Event" required error={errors.eventId?.message} className="sm:col-span-2"><Select {...register('eventId')}>{mine.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}</Select></Field>
        <Field label="Assignee" required error={errors.assigneeId?.message}><Select {...register('assigneeId')}>{team.map((m) => <option key={m.id} value={m.id}>{m.name} — {m.role}</option>)}</Select></Field>
        <Field label="Priority"><Select {...register('priority')}><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></Select></Field>
        <Field label="Deadline" required error={errors.deadline?.message}><Input type="date" {...register('deadline')} invalid={!!errors.deadline} /></Field>
        <Field label="Status"><Select {...register('status')}>{COLS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
      </form>
    </Modal>
  );
}

type MemberDraft = { name: string; role: string; email: string };
type MemberKey = keyof MemberDraft;
const MEMBER_KEYS: MemberKey[] = ['name', 'role', 'email'];
const EMPTY_MEMBER: MemberDraft = { name: '', role: '', email: '' };
const NAME_CHARS = /^[\p{L}\p{M}][\p{L}\p{M} .'’-]*$/u;
const EMAIL_RE = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)*\.[a-z]{2,}$/i;

/** One message per field (or nothing when it's fine), worded so the fix is obvious. */
function memberErrors(f: MemberDraft, team: { name: string; email: string }[]): Partial<Record<MemberKey, string>> {
  const e: Partial<Record<MemberKey, string>> = {};
  const name = f.name.trim().replace(/\s+/g, ' ');
  const role = f.role.trim();
  const email = f.email.trim().toLowerCase();
  if (!name) e.name = 'Enter the member’s full name.';
  else if (!NAME_CHARS.test(name)) e.name = 'Use letters only — no numbers or symbols.';
  else if (name.replace(/[^\p{L}]/gu, '').length < 2) e.name = 'That name looks too short.';
  else if (name.length > 60) e.name = 'Keep the name under 60 characters.';
  if (!role) e.role = 'Add their role, e.g. Logistics lead.';
  else if (!/\p{L}/u.test(role)) e.role = 'A role needs words, not just numbers or symbols.';
  else if (role.replace(/\s/g, '').length < 2) e.role = 'That role looks too short.';
  else if (role.length > 40) e.role = 'Keep the role under 40 characters.';
  if (!email) e.email = 'Enter an email address.';
  else if (/\s/.test(email)) e.email = 'Emails can’t contain spaces.';
  else if (!email.includes('@')) e.email = 'An email needs an “@”, e.g. name@company.com.';
  else if (!EMAIL_RE.test(email)) e.email = 'Check the email — it should look like name@company.com.';
  else {
    const dupe = team.find((m) => m.email.trim().toLowerCase() === email);
    if (dupe) e.email = `${dupe.name} is already on the team with this email.`;
  }
  return e;
}

function TeamModal({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (m: MemberDraft) => void }) {
  const { team, tasks } = useData();
  const [f, setF] = useState<MemberDraft>(EMPTY_MEMBER);
  // A field shows its message once the user has left it, or after they tried to submit.
  const [touched, setTouched] = useState<Partial<Record<MemberKey, boolean>>>({});
  const [tried, setTried] = useState(false);
  const refs = { name: useRef<HTMLInputElement>(null), role: useRef<HTMLInputElement>(null), email: useRef<HTMLInputElement>(null) };
  const errors = memberErrors(f, team);
  const shown = (k: MemberKey) => (tried || touched[k]) ? errors[k] : undefined;
  const ok = (k: MemberKey) => !!(touched[k] || tried) && !errors[k];
  const missing = MEMBER_KEYS.filter((k) => errors[k]).length;

  useEffect(() => { if (!open) { setF(EMPTY_MEMBER); setTouched({}); setTried(false); } }, [open]);

  const field = (k: MemberKey, label: string, placeholder: string, extra: InputHTMLAttributes<HTMLInputElement> = {}, className?: string) => (
    <Field label={label} htmlFor={`tm-${k}`} required error={shown(k)} valid={ok(k)} className={className}>
      <Input ref={refs[k]} id={`tm-${k}`} placeholder={placeholder} value={f[k]} {...extra}
        invalid={!!shown(k)} data-valid={ok(k) || undefined}
        onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value }))}
        onBlur={() => { if (f[k].trim()) setTouched((t) => ({ ...t, [k]: true })); }} />
    </Field>
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    const first = MEMBER_KEYS.find((k) => errors[k]);
    if (first) { refs[first].current?.focus(); return; }
    onAdd({ name: f.name.trim().replace(/\s+/g, ' '), role: f.role.trim(), email: f.email.trim().toLowerCase() });
    setF(EMPTY_MEMBER); setTouched({}); setTried(false);
    refs.name.current?.focus();
  };

  return (
    <Modal open={open} onClose={onClose} title="Event team" description="Members you can assign tasks to.">
      <ul className="divide-y divide-line/70">
        {team.map((m) => { const open = tasks.filter((t) => t.assigneeId === m.id && t.status !== 'completed').length; return (
          <li key={m.id} className="flex items-center gap-3 py-2.5"><Avatar name={m.name} size={36} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{m.name}</p><p className="truncate text-xs text-muted">{m.role} · {m.email}</p></div><Badge tone={open > 3 ? 'warning' : 'neutral'}>{open} open</Badge></li>); })}
      </ul>
      <form data-testid="team-add-form" className="team-add-form mt-4 grid items-start gap-x-3 gap-y-4 rounded-xl border border-line p-4 sm:grid-cols-2" onSubmit={submit} noValidate>
        <CardHeader className="p-0 sm:col-span-2" icon={UserPlus} title="Add member" />
        {field('name', 'Full name', 'e.g. Amelia Cruz', { autoComplete: 'off', maxLength: 80 })}
        {field('role', 'Role', 'e.g. Logistics lead', { autoComplete: 'off', maxLength: 60 })}
        {field('email', 'Email', 'name@company.com', { type: 'email', inputMode: 'email', autoComplete: 'off', autoCapitalize: 'none', spellCheck: false, maxLength: 120 }, 'sm:col-span-2')}
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Button type="submit">Add to team</Button>
          {tried && missing > 0 && (
            <p role="status" className="text-center text-xs text-muted">Fix {missing === 1 ? 'the highlighted field' : `the ${missing} highlighted fields`} to add this member.</p>
          )}
        </div>
      </form>
    </Modal>
  );
}
