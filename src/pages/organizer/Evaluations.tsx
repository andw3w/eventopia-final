import { useEffect, useMemo, useState } from 'react';
import { Reorder, useDragControls } from 'framer-motion';
import { BarChart } from '@/components/charts/StudioCharts';
import { MessageSquareHeart, Plus, Trash2, Star, ListChecks, AlignLeft, GripVertical, Eye, Send, EyeOff, Save, BarChart3, Wand2, Download } from 'lucide-react';
import type { EvalQuestion, EvaluationForm, QuestionType } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useMyEvents, useEventParam } from '@/hooks/useMyEvents';
import { PageHeader, Card, CardHeader, EmptyState, Tabs, Avatar } from '@/components/ui/Misc';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Field, Input, Textarea, Switch } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import { EventPicker } from '@/components/event/EventPicker';
import { InsightTile } from '@/components/event/InsightTile';
import { ProgressTrail } from '@/components/event/ProgressTrail';
import { cn, downloadText, pct, relTime, toCSV, uid } from '@/lib/utils';
import { toast } from '@/store/toast';
import { confirm } from '@/store/confirm';
import { Stagger } from '@/components/animated/Stagger';
import { TabPanel } from '@/components/animated/TabPanel';

const TYPE_META: Record<QuestionType, { label: string; icon: typeof Star }> = { rating: { label: 'Rating (1–5)', icon: Star }, choice: { label: 'Multiple choice', icon: ListChecks }, text: { label: 'Text answer', icon: AlignLeft } };
const starter = (): EvalQuestion[] => [
  { id: uid('q'), type: 'rating', label: 'Overall, how satisfied were you with the event?', required: true },
  { id: uid('q'), type: 'rating', label: 'How relevant was the content to you?', required: true },
  { id: uid('q'), type: 'choice', label: 'How did you hear about this event?', options: ['Instagram', 'A friend or colleague', 'Newsletter', 'Eventopia'], required: false },
  { id: uid('q'), type: 'text', label: 'What should we improve next time?', required: false },
];
type Draft = Pick<EvaluationForm, 'title' | 'intro' | 'questions' | 'published'> & { id?: string };

export default function Evaluations() {
  const me = useCurrentUser()!;
  const mine = useMyEvents().filter((e) => e.status !== 'cancelled');
  const { evaluationForms, evaluationResponses, registrations, saveForm, setFormPublished, deleteForm } = useData();
  const [eventId, setEventId] = useEventParam(mine.find((e) => evaluationForms.some((f) => f.eventId === e.id))?.id ?? mine[0]?.id, false, mine);
  const event = mine.find((e) => e.id === eventId);
  const form = evaluationForms.find((f) => f.eventId === eventId);
  const [tab, setTab] = useState<'builder' | 'results'>(form && evaluationResponses.some((r) => r.formId === form.id) ? 'results' : 'builder');
  const toDraft = (f?: EvaluationForm): Draft | null => (f ? { id: f.id, title: f.title, intro: f.intro, questions: f.questions, published: f.published } : null);
  const [draft, setDraft] = useState<Draft | null>(() => toDraft(form));
  const [preview, setPreview] = useState(false);

  useEffect(() => { setDraft(toDraft(form)); }, [form?.id, eventId]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = useMemo(() => !!draft && (!form || JSON.stringify({ t: draft.title, i: draft.intro, q: draft.questions }) !== JSON.stringify({ t: form.title, i: form.intro, q: form.questions })), [draft, form]);

  if (!event) return <div><PageHeader title="Evaluations" /><Card><EmptyState icon={MessageSquareHeart} title="No events yet" action={<ButtonLink to="/organizer/events/new">Create event</ButtonLink>} /></Card></div>;
  const responses = form ? evaluationResponses.filter((r) => r.formId === form.id) : [];
  const attendees = registrations.filter((r) => r.eventId === eventId && r.checkedInAt).length;

  const setQ = (id: string, patch: Partial<EvalQuestion>) => setDraft((d) => d && { ...d, questions: d.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const addQ = (type: QuestionType) => setDraft((d) => d && { ...d, questions: [...d.questions, { id: uid('q'), type, label: '', required: type === 'rating', options: type === 'choice' ? ['Option 1', 'Option 2'] : undefined }] });
  const save = (publish?: boolean) => {
    if (!draft) return;
    if (!draft.title.trim()) return toast.error('Add a form title');
    if (!draft.questions.length) return toast.error('Add at least one question');
    const bad = draft.questions.find((q) => !q.label.trim() || (q.type === 'choice' && (q.options ?? []).filter((o) => o.trim()).length < 2));
    if (bad) return toast.error('Incomplete question', bad.label.trim() ? 'Multiple choice needs at least two options.' : 'Every question needs a prompt.');
    if (responses.length && form && JSON.stringify(form.questions.map((q) => q.id)) !== JSON.stringify(draft.questions.map((q) => q.id))) toast.warning('Heads up', 'Changing questions after responses may leave some answers without a matching question.');
    saveForm({ id: draft.id, eventId: event.id, title: draft.title.trim(), intro: draft.intro, questions: draft.questions.map((q) => ({ ...q, options: q.options?.filter((o) => o.trim()) })), published: publish ?? form?.published ?? false }, me.id);
    toast.success(publish ? 'Evaluation published' : 'Evaluation saved', publish ? 'Attendees were notified in-app.' : undefined);
  };

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Outcomes" title="Evaluations" description="Build feedback forms with ratings, multiple choice and open answers. Participants can respond after they've checked in." />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <EventPicker events={mine} value={eventId} onChange={setEventId} />
        {form && <Badge tone={form.published ? 'success' : 'neutral'} dot className="self-start sm:self-center">{form.published ? 'Published' : 'Not published'}</Badge>}
        {form && <Tabs className="sm:ml-auto" value={tab} onChange={setTab} layoutId="eval-tab" items={[{ value: 'builder', label: 'Form builder' }, { value: 'results', label: 'Results', count: responses.length }]} />}
      </div>

      <TabPanel tabKey={!draft ? 'none' : tab === 'builder' || !form ? 'builder' : 'results'}>
      {!draft ? (
        <Card><EmptyState icon={MessageSquareHeart} title="No evaluation form yet" message={`Create a feedback form for “${event.title}”. Start from a template or a blank form.`}
          action={<div className="flex flex-wrap justify-center gap-2"><Button icon={<Wand2 className="h-4 w-4" />} onClick={() => setDraft({ title: `${event.title} — Evaluation`, intro: 'Thank you for joining! Your feedback helps us shape future evenings.', questions: starter(), published: false })}>Use template</Button><Button variant="secondary" onClick={() => setDraft({ title: `${event.title} — Evaluation`, intro: '', questions: [], published: false })}>Blank form</Button></div>} /></Card>
      ) : tab === 'builder' || !form ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card className="space-y-4 p-5">
              <Field label="Form title" required><Input placeholder="e.g. Post-event feedback" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
              <Field label="Introduction" hint="Shown above the questions"><Textarea placeholder="A short note shown above the questions" rows={2} value={draft.intro} onChange={(e) => setDraft({ ...draft, intro: e.target.value })} /></Field>
            </Card>
            <Reorder.Group axis="y" values={draft.questions} onReorder={(qs) => setDraft({ ...draft, questions: qs })} className="space-y-3">
              {draft.questions.map((q, i) => <QuestionEditor key={q.id} q={q} index={i} onChange={(p) => setQ(q.id, p)} onRemove={() => setDraft({ ...draft, questions: draft.questions.filter((x) => x.id !== q.id) })} />)}
            </Reorder.Group>
            {!draft.questions.length && <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Add your first question below.</p>}
            <div className="flex flex-wrap gap-2">{(Object.keys(TYPE_META) as QuestionType[]).map((t) => { const M = TYPE_META[t]; return <Button key={t} variant="soft" size="sm" icon={<M.icon className="h-4 w-4" />} onClick={() => addQ(t)}>{M.label}</Button>; })}</div>
          </div>
          <div className="space-y-4">
            <Card className="sticky top-20 space-y-3 p-5">
              <p className="text-sm font-semibold">{draft.questions.length} question{draft.questions.length === 1 ? '' : 's'} · {draft.questions.filter((q) => q.required).length} required</p>
              <Button className="w-full" variant="secondary" icon={<Eye className="h-4 w-4" />} onClick={() => setPreview(true)}>Preview as participant</Button>
              <Button className="w-full" variant="secondary" icon={<Save className="h-4 w-4" />} onClick={() => save()} disabled={!!form && !dirty}>{form ? (dirty ? 'Save changes' : 'Saved') : 'Save draft'}</Button>
              {form?.published
                ? <Button className="w-full" variant="ghost" icon={<EyeOff className="h-4 w-4" />} onClick={() => { if (form) { setFormPublished(form.id, false, me.id); toast.info('Evaluation unpublished'); } }}>Unpublish</Button>
                : <Button className="w-full" icon={<Send className="h-4 w-4" />} onClick={() => save(true)}>Save & publish</Button>}
              {form && <Button className="w-full" variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={async () => { if (await confirm({ title: 'Delete evaluation form?', message: `This also removes ${responses.length} response(s).`, confirmLabel: 'Delete', tone: 'danger' })) { deleteForm(form.id); setDraft(null); toast.success('Form deleted'); } }}>Delete form</Button>}
              <p className="text-xs text-muted">Certificates for this event require a submitted evaluation when the form is published (configurable in Certificates).</p>
            </Card>
          </div>
        </div>
      ) : (
        <Results form={form} responses={responses} attendees={attendees} />
      )}
      </TabPanel>
      {draft && <Modal open={preview} onClose={() => setPreview(false)} title={draft.title || 'Untitled form'} description="Participant preview — inputs are not saved." footer={<Button onClick={() => setPreview(false)}>Close preview</Button>}><EvalFormView form={{ ...draft, id: 'preview', eventId: event.id, createdAt: '' }} onSubmit={() => toast.info('Preview only', 'Responses are not recorded in preview.')} /></Modal>}
    </div>
  );
}

function QuestionEditor({ q, index, onChange, onRemove }: { q: EvalQuestion; index: number; onChange: (p: Partial<EvalQuestion>) => void; onRemove: () => void }) {
  const controls = useDragControls();
  const M = TYPE_META[q.type];
  return (
    <Reorder.Item value={q} dragListener={false} dragControls={controls} className="card-flat list-none p-4">
      <div className="flex items-start gap-2">
        <button type="button" onPointerDown={(e) => controls.start(e)} className="tap-target -ml-2 flex cursor-grab touch-none items-center justify-center text-muted" aria-label="Drag to reorder"><GripVertical className="h-4 w-4" /></button>
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2"><Badge tone="brand"><M.icon className="h-3 w-3" />{M.label}</Badge><span className="text-xs text-muted">Question {index + 1}</span></div>
          <Input value={q.label} onChange={(e) => onChange({ label: e.target.value })} placeholder="Type the question…" aria-label={`Question ${index + 1} prompt`} invalid={!q.label.trim()} />
          {q.type === 'rating' && <div className="flex gap-1 text-gold-ink" aria-hidden>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className="h-5 w-5" />)}</div>}
          {q.type === 'choice' && (
            <div className="space-y-2">
              {(q.options ?? []).map((o, i) => (
                <div key={i} className="flex items-center gap-2"><span className="h-4 w-4 shrink-0 rounded-full border-2 border-line" /><Input placeholder={`Option ${i + 1}`} value={o} onChange={(e) => onChange({ options: q.options!.map((x, j) => (j === i ? e.target.value : x)) })} aria-label={`Option ${i + 1}`} className="h-9" /><Button variant="ghost" size="icon-sm" aria-label="Remove option" disabled={(q.options?.length ?? 0) <= 2} onClick={() => onChange({ options: q.options!.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button></div>
              ))}
              <Button variant="ghost" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => onChange({ options: [...(q.options ?? []), `Option ${(q.options?.length ?? 0) + 1}`] })}>Add option</Button>
            </div>
          )}
          {q.type === 'text' && <div className="h-10 rounded-lg border border-dashed border-line" aria-hidden />}
          <Switch checked={q.required} onChange={(v) => onChange({ required: v })} label="Required" />
        </div>
        <Button variant="ghost" size="icon-sm" aria-label="Delete question" onClick={onRemove}><Trash2 className="h-4 w-4" /></Button>
      </div>
    </Reorder.Item>
  );
}

function Results({ form, responses, attendees }: { form: EvaluationForm; responses: { userId: string; answers: Record<string, string | number>; submittedAt: string }[]; attendees: number }) {
  const users = useData((s) => s.users);
  const ratings = form.questions.filter((q) => q.type === 'rating');
  const allRatings = responses.flatMap((r) => ratings.map((q) => r.answers[q.id]).filter((v): v is number => typeof v === 'number'));
  const avg = allRatings.length ? allRatings.reduce((a, b) => a + b, 0) / allRatings.length : 0;
  if (!responses.length) return <Card><EmptyState icon={BarChart3} title="No responses yet" message={form.published ? 'Responses will appear as attendees submit feedback.' : 'Publish the form so attendees can respond.'} /></Card>;
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button variant="secondary" size="sm" icon={<Download className="h-4 w-4" />} onClick={() => { downloadText(`evaluation-${form.eventId}.csv`, toCSV(responses.map((r) => ({ participant: users.find((u) => u.id === r.userId)?.name, submittedAt: r.submittedAt, ...Object.fromEntries(form.questions.map((q) => [q.label, r.answers[q.id] ?? ''])) })))); toast.success('Responses exported'); }}>Export responses</Button></div>
      <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <InsightTile accent label="Responses" value={responses.length} icon={MessageSquareHeart} context={`of ${attendees} attendees`} />
        <InsightTile label="Average rating" value={avg ? `${avg.toFixed(2)} ★` : '—'} icon={Star} context="across rating questions" />
        <Card className="col-span-2 flex flex-col justify-center p-5 lg:col-span-1"><ProgressTrail value={responses.length} max={Math.max(1, attendees)} label="Response rate" detail={pct(attendees ? (responses.length / attendees) * 100 : 0)} tone="lime" /></Card>
      </Stagger>
      <div className="grid gap-4 lg:grid-cols-2">
        {form.questions.map((q) => {
          const vals = responses.map((r) => r.answers[q.id]).filter((v) => v !== undefined && v !== '');
          if (q.type === 'rating') {
            const dist = [1, 2, 3, 4, 5].map((n) => ({ rating: `${n}★`, count: vals.filter((v) => v === n).length }));
            const a = vals.length ? (vals as number[]).reduce((x, y) => x + y, 0) / vals.length : 0;
            return <Card key={q.id}><CardHeader icon={Star} title={q.label} subtitle={`${a.toFixed(2)} average · ${vals.length} answers`} /><div className="px-4 pb-4 pt-2"><BarChart height={176} names={['Responses']} data={dist.map((d) => ({ label: d.rating, a: d.count }))} label={`Rating distribution for ${q.label}: ${dist.map((d) => `${d.rating.replace('★', d.rating === '1★' ? ' star' : ' stars')}: ${d.count}`).join(', ')}`} /></div></Card>;
          }
          if (q.type === 'choice') return (
            <Card key={q.id}><CardHeader icon={ListChecks} title={q.label} subtitle={`${vals.length} answers`} />
              <ul className="space-y-3 px-5 pb-5">{(q.options ?? []).map((o) => { const n = vals.filter((v) => v === o).length; return <li key={o}><ProgressTrail value={n} max={Math.max(1, vals.length)} label={o} detail={`${n} · ${pct(vals.length ? (n / vals.length) * 100 : 0)}`} size="sm" tone="sage" /></li>; })}</ul></Card>
          );
          return (
            <Card key={q.id} className="lg:col-span-2"><CardHeader icon={AlignLeft} title={q.label} subtitle={`${vals.length} written answers`} />
              <ul className="grid gap-2 px-5 pb-5 sm:grid-cols-2">{responses.filter((r) => r.answers[q.id]).slice(0, 12).map((r, i) => { const u = users.find((x) => x.id === r.userId); return <li key={i} className="rounded-xl bg-surface2/70 p-3 text-sm"><p className="italic">“{String(r.answers[q.id])}”</p><p className="mt-2 flex items-center gap-2 text-xs text-muted"><Avatar name={u?.name ?? '?'} size={18} />{u?.name} · {relTime(r.submittedAt)}</p></li>; })}
                {!vals.length && <li className="text-sm text-muted">No written answers.</li>}</ul></Card>
          );
        })}
      </div>
    </div>
  );
}

/** Shared participant-facing form renderer (also used by participant MyEvaluations). */
export function EvalFormView({ form, onSubmit, submitting }: { form: EvaluationForm; onSubmit: (answers: Record<string, string | number>) => void; submitting?: boolean }) {
  const [a, setA] = useState<Record<string, string | number>>({});
  const [errs, setErrs] = useState<Record<string, boolean>>({});
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const missing = Object.fromEntries(form.questions.filter((q) => q.required && (a[q.id] === undefined || a[q.id] === '')).map((q) => [q.id, true]));
    setErrs(missing);
    if (Object.keys(missing).length) { toast.error('Please answer the required questions'); document.getElementById(`q-${Object.keys(missing)[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    onSubmit(a);
  };
  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      {form.intro && <p className="text-sm text-muted">{form.intro}</p>}
      {form.questions.map((q, i) => (
        <fieldset key={q.id} id={`q-${q.id}`} className={cn('rounded-xl border p-4', errs[q.id] ? 'border-danger/60 bg-danger/5' : 'border-line')}>
          <legend className="px-1 text-sm font-semibold">{i + 1}. {q.label}{q.required && <span className="text-danger"> *</span>}</legend>
          {q.type === 'rating' && (
            <div className="mt-2 flex gap-1" role="radiogroup" aria-label={q.label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" role="radio" aria-checked={a[q.id] === n} aria-label={`${n} star${n > 1 ? 's' : ''}`} onClick={() => { setA({ ...a, [q.id]: n }); setErrs({ ...errs, [q.id]: false }); }} className="tap-target flex items-center justify-center rounded-lg">
                  <Star className={cn('h-7 w-7 transition', (a[q.id] as number) >= n ? 'fill-champagne text-gold' : 'text-line')} />
                </button>
              ))}
              {typeof a[q.id] === 'number' && <span className="ml-2 self-center text-sm text-muted">{['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'][a[q.id] as number]}</span>}
            </div>
          )}
          {q.type === 'choice' && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {(q.options ?? []).map((o) => (
                <label key={o} className={cn('tap-target flex cursor-pointer items-center gap-3 rounded-lg border px-3 text-sm', a[q.id] === o ? 'border-gold bg-brand/5' : 'border-line')}>
                  <input type="radio" name={q.id} checked={a[q.id] === o} onChange={() => { setA({ ...a, [q.id]: o }); setErrs({ ...errs, [q.id]: false }); }} className="h-4 w-4 accent-[rgb(var(--c-brand))]" />{o}
                </label>
              ))}
            </div>
          )}
          {q.type === 'text' && <Textarea placeholder="Your answer" className="mt-2" rows={3} value={(a[q.id] as string) ?? ''} onChange={(e) => { setA({ ...a, [q.id]: e.target.value }); setErrs({ ...errs, [q.id]: false }); }} aria-label={q.label} maxLength={1000} />}
          {errs[q.id] && <p className="mt-2 text-xs font-medium text-danger">This question is required.</p>}
        </fieldset>
      ))}
      <Button type="submit" className="w-full sm:w-auto" loading={submitting} loadingText="Submitting…" icon={<Send className="h-4 w-4" />}>Submit evaluation</Button>
    </form>
  );
}
