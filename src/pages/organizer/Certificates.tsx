import { useEffect, useMemo, useState } from 'react';
import { Award, Download, Save, Send, ShieldCheck, Search, CheckCircle2, XCircle, Info, Palette } from 'lucide-react';
import type { CertificateTemplate } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useMyEvents, useEventParam } from '@/hooks/useMyEvents';
import { PageHeader, Card, CardHeader, EmptyState, Avatar, Tabs } from '@/components/ui/Misc';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Checkbox, Field, Input, Switch } from '@/components/ui/Field';
import { Badge } from '@/components/ui/Badge';
import { DataTable, type Column } from '@/components/ui/DataTable';
import { EventPicker } from '@/components/event/EventPicker';
import { CertificatePreview } from '@/components/event/CertificatePreview';
import { downloadCertificate } from '@/lib/pdf';
import { certDataFor, defaultTemplate, verifyCertificate } from '@/lib/certs';
import { eventPhase, isEligibleForCertificate } from '@/lib/selectors';
import { cn, fmtDate, sleep } from '@/lib/utils';
import { toast } from '@/store/toast';
import type { Registration } from '@/types';
import { TabPanel } from '@/components/animated/TabPanel';
import { errorMessage } from '@/api';
import { loadWorkspace, settled } from '@/store/sync';

export default function Certificates() {
  const me = useCurrentUser()!;
  const mine = useMyEvents().filter((e) => e.status === 'published');
  const state = useData();
  const { certificateTemplates, registrations, users, saveCertificateTemplate, notifyCertificates } = state;
  const [eventId, setEventId] = useEventParam(mine.find((e) => certificateTemplates.some((t) => t.eventId === e.id))?.id ?? mine[0]?.id, false, mine);
  const event = mine.find((e) => e.id === eventId);
  const saved = certificateTemplates.find((t) => t.eventId === eventId);
  const [tpl, setTpl] = useState<CertificateTemplate | null>(null);
  const [tab, setTab] = useState<'design' | 'recipients' | 'verify'>('design');
  const [busy, setBusy] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => { if (event) setTpl(saved ?? defaultTemplate(event.id, event.title, me.name)); }, [eventId, saved, event?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSelectedIds([]), [eventId]);
  const dirty = !!tpl && JSON.stringify(tpl) !== JSON.stringify(saved);
  const rows = useMemo(() => registrations.filter((r) => r.eventId === eventId && r.status === 'approved').map((r) => ({ r, el: isEligibleForCertificate(state, r) })), [registrations, eventId, state]);
  const eligible = rows.filter((x) => x.el.eligible);
  const releasedIds = new Set(saved?.releasedRegistrationIds ?? []);
  const emailedIds = new Set(state.outbox.filter((message) => message.kind === 'certificate' && message.deliveryStatus === 'sent').map((message) => message.registrationId));
  const queuedIds = new Set(state.outbox.filter((message) => message.kind === 'certificate' && message.deliveryStatus === 'queued').map((message) => message.registrationId));
  const releaseable = eligible.filter((x) => !releasedIds.has(x.r.id) || (!emailedIds.has(x.r.id) && !queuedIds.has(x.r.id)));
  const selected = releaseable.filter((x) => selectedIds.includes(x.r.id));

  if (!event || !tpl) return <div><PageHeader title="Certificates" /><Card><EmptyState icon={Award} title="No published events" action={<ButtonLink to="/organizer/events">My events</ButtonLink>} /></Card></div>;
  const sample = certDataFor(state, rows[0]?.r ?? ({ id: 'preview', eventId: event.id, userId: '' } as Registration), tpl, rows[0] ? undefined : 'Participant Name')!;
  const set = (p: Partial<CertificateTemplate>) => setTpl({ ...tpl, ...p });
  const save = () => { if (!tpl.title.trim() || !tpl.body.trim()) return toast.error('Title and body are required'); saveCertificateTemplate(tpl, me.id); toast.success('Template saved'); };
  const dl = async (r: Registration) => { if (dirty) save(); setBusy(r.id); const d = certDataFor(state, r, tpl); if (d) await downloadCertificate(d); setBusy(null); };
  const done = eventPhase(event) === 'completed';
  const toggleSelected = (id: string, checked: boolean) => setSelectedIds((current) =>
    checked ? [...new Set([...current, id])] : current.filter((value) => value !== id),
  );
  const releaseSelected = async () => {
    if (!selected.length) return;
    setBusy('release');
    try {
      if (dirty) save();
      const result = notifyCertificates(event.id, selected.map(({ r }) => r.id), me.id);
      if (!result.registrationIds.length) {
        toast.info('No certificates released', 'The selected participants may no longer be eligible.');
        return;
      }
      await settled();
      await loadWorkspace();
      const mail = useData.getState().outbox.filter((message) => result.mailIds.includes(message.id));
      const delivered = mail.filter((message) => message.deliveryStatus === 'sent').length;
      const notDelivered = result.registrationIds.length - delivered;
      setSelectedIds((current) => current.filter((id) => !result.registrationIds.includes(id)));
      if (notDelivered === 0) {
        toast.success(`Released to ${delivered} participant(s)`, 'Certificate emails were sent to their Gmail inboxes.');
      } else {
        toast.error('Some certificate emails were not delivered', `${delivered} sent; ${notDelivered} not confirmed. Check the email outbox and backend SMTP settings.`);
      }
    } catch (error) {
      toast.error('Certificate release could not be completed', errorMessage(error));
    } finally {
      setBusy(null);
    }
  };

  const columns: Column<(typeof rows)[number]>[] = [
    { key: 'select', header: <Checkbox label="Select all eligible participants" checked={releaseable.length > 0 && selected.length === releaseable.length} indeterminate={selected.length > 0 && selected.length < releaseable.length} onChange={(checked) => setSelectedIds(checked ? releaseable.map(({ r }) => r.id) : [])} />, cell: ({ r, el }) => <Checkbox label={`Select ${users.find((u) => u.id === r.userId)?.name ?? 'participant'}`} checked={selectedIds.includes(r.id)} disabled={!el.eligible || emailedIds.has(r.id) || queuedIds.has(r.id)} onChange={(checked) => toggleSelected(r.id, checked)} /> },
    { key: 'n', header: 'Participant', cell: ({ r }) => { const u = users.find((x) => x.id === r.userId); return <div className="flex items-center gap-2.5"><Avatar name={u?.name ?? '?'} src={u?.avatar} size={30} /><div><p className="font-medium">{u?.name}</p><p className="text-xs text-muted">{u?.department}</p></div></div>; }, sort: ({ r }) => users.find((x) => x.id === r.userId)?.name ?? '' },
    { key: 'a', header: 'Attended', cell: ({ el }) => <Check ok={el.attended} /> },
    { key: 'e', header: 'Evaluated', cell: ({ el }) => el.hasForm ? <Check ok={el.evaluated} /> : <span className="text-xs text-muted">no form</span> },
    { key: 's', header: 'Status', cell: ({ el }) => <Badge tone={el.eligible ? 'success' : 'neutral'} dot>{el.eligible ? 'Eligible' : 'Not yet'}</Badge>, sort: ({ el }) => (el.eligible ? 0 : 1) },
    { key: 'released', header: 'Release', cell: ({ r }) => <Badge tone={emailedIds.has(r.id) ? 'success' : releasedIds.has(r.id) ? 'warning' : 'neutral'}>{emailedIds.has(r.id) ? 'Emailed' : queuedIds.has(r.id) ? 'Sending' : releasedIds.has(r.id) ? 'Email failed · retry' : 'Not released'}</Badge> },
    { key: 'd', header: <span className="sr-only">Download</span>, cell: ({ r, el }) => <div className="text-right"><Button size="sm" variant="ghost" disabled={!el.eligible} loading={busy === r.id} icon={<Download className="h-4 w-4" />} onClick={() => dl(r)}>PDF</Button></div> },
  ];

  return (
    <div className="space-y-5">
      <PageHeader eyebrow="Outcomes" title="Certificates" description="Design a certificate, preview it live and issue PDFs to eligible participants (attended + evaluated)." />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <EventPicker events={mine} value={eventId} onChange={setEventId} />
        <Tabs className="sm:ml-auto" value={tab} onChange={setTab} layoutId="cert-tab" items={[{ value: 'design', label: 'Design' }, { value: 'recipients', label: 'Recipients', count: eligible.length }, { value: 'verify', label: 'Verify' }]} />
      </div>

      <TabPanel tabKey={tab}>
      {tab === 'design' && (
        <div className="grid gap-4 xl:grid-cols-5">
          <div className="space-y-3 xl:col-span-3">
            <CertificatePreview d={sample} />
            <p className="flex items-center gap-2 text-xs text-muted"><Info className="h-3.5 w-3.5" /> Preview shows {rows[0] ? 'your first approved participant' : 'a placeholder name'}. The PDF mirrors this layout.</p>
          </div>
          <Card className="space-y-4 p-5 xl:col-span-2">
            <div>
              <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Palette className="h-4 w-4" /> Template style</p>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Template style">
                {(['classic', 'modern', 'minimal'] as const).map((s) => <button key={s} role="radio" aria-checked={tpl.style === s} onClick={() => set({ style: s })} className={cn('tap-target rounded-xl border px-3 py-2 text-sm font-semibold capitalize', tpl.style === s ? 'border-gold bg-brand text-brand-ink' : 'border-line hover:border-gold')}>{s}</button>)}
              </div>
            </div>
            <Field label="Title" required><Input placeholder="e.g. Certificate of Attendance" value={tpl.title} onChange={(e) => set({ title: e.target.value })} maxLength={48} /></Field>
            <Field label="Subtitle"><Input placeholder="e.g. Presented to" value={tpl.subtitle} onChange={(e) => set({ subtitle: e.target.value })} maxLength={60} /></Field>
            <Field label="Body" hint="Followed automatically by the event date and venue" required><Input placeholder="e.g. For attending the summit" value={tpl.body} onChange={(e) => set({ body: e.target.value })} maxLength={140} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Signatory 1"><Input placeholder="e.g. Amelia Cruz" value={tpl.signatory1} onChange={(e) => set({ signatory1: e.target.value })} /></Field>
              <Field label="Title"><Input placeholder="e.g. Event Director" value={tpl.signatory1Title} onChange={(e) => set({ signatory1Title: e.target.value })} /></Field>
              <Field label="Signatory 2"><Input value={tpl.signatory2} onChange={(e) => set({ signatory2: e.target.value })} placeholder="Optional" /></Field>
              <Field label="Title"><Input placeholder="e.g. Programme Lead" value={tpl.signatory2Title} onChange={(e) => set({ signatory2Title: e.target.value })} /></Field>
            </div>
            <Switch checked={tpl.requireEvaluation} onChange={(v) => set({ requireEvaluation: v })} label="Require evaluation" description="Participants must submit the event evaluation (if published) before downloading." />
            <div className="flex flex-wrap gap-2 pt-1">
              <Button icon={<Save className="h-4 w-4" />} onClick={save} disabled={!dirty && !!saved}>{saved ? (dirty ? 'Save changes' : 'Saved') : 'Save template'}</Button>
              <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={async () => { await downloadCertificate(sample); toast.success('Preview PDF downloaded'); }}>Sample PDF</Button>
            </div>
          </Card>
        </div>
      )}

      {tab === 'recipients' && (
        <div className="space-y-4">
          <Card className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center">
            <div className="flex-1"><p className="font-semibold">{eligible.length} of {rows.length} approved participants are eligible · {selected.length} selected</p><p className="text-sm text-muted">{done ? 'Choose who should receive a private Event Passport link by email. Released participants can download their certificate there.' : 'This event has not finished yet — eligibility updates as people check in and evaluate.'}</p></div>
            <Button variant="secondary" disabled={!eligible.length} loading={busy === 'all'} icon={<Download className="h-4 w-4" />} onClick={async () => { setBusy('all'); for (const x of eligible) { const d = certDataFor(state, x.r, tpl); if (d) await downloadCertificate(d); await sleep(300); } setBusy(null); toast.success('Certificates downloaded', `${eligible.length} saved`); }}>Download all</Button>
            <div className="flex gap-2">
              <Button variant="ghost" disabled={!releaseable.length} onClick={() => setSelectedIds(releaseable.map(({ r }) => r.id))}>Select eligible</Button>
              <Button disabled={!selected.length || !saved || busy === 'release'} loading={busy === 'release'} icon={<Send className="h-4 w-4" />} onClick={releaseSelected}>Release & email</Button>
            </div>
          </Card>
          {!saved && <p className="text-sm text-warning">Save the template first to release certificates.</p>}
          {!!saved && dirty && <p className="text-sm text-warning">Your template has unsaved changes. Save it before releasing certificates.</p>}
          <DataTable rows={rows} columns={columns} rowKey={(x) => x.r.id} initialSort={{ key: 's', dir: 'asc' }}
            empty={<EmptyState icon={Award} title="No approved participants" />}
            mobileCard={({ r, el }) => { const u = users.find((x) => x.id === r.userId); return (
              <div className="flex items-center gap-3"><Checkbox label={`Select ${u?.name ?? 'participant'}`} checked={selectedIds.includes(r.id)} disabled={!el.eligible || emailedIds.has(r.id) || queuedIds.has(r.id)} onChange={(checked) => toggleSelected(r.id, checked)} /><Avatar name={u?.name ?? '?'} size={36} /><div className="min-w-0 flex-1"><p className="truncate font-semibold">{u?.name}</p><p className="flex gap-3 text-xs text-muted"><span>Attended <Check ok={el.attended} /></span>{el.hasForm && <span>Evaluated <Check ok={el.evaluated} /></span>}</p><p className="mt-1 text-xs text-muted">{emailedIds.has(r.id) ? 'Email sent' : queuedIds.has(r.id) ? 'Email sending' : releasedIds.has(r.id) ? 'Email failed · can retry' : 'Not released'}</p></div>
                <Button size="sm" variant={el.eligible ? 'primary' : 'ghost'} disabled={!el.eligible} loading={busy === r.id} onClick={() => dl(r)} aria-label="Download certificate"><Download className="h-4 w-4" /></Button></div>); }} />
        </div>
      )}

      {tab === 'verify' && <VerifyPanel />}
      </TabPanel>
    </div>
  );
}

function Check({ ok }: { ok: boolean }) {
  return ok ? <CheckCircle2 className="inline h-4 w-4 text-success" aria-label="Yes" /> : <XCircle className="inline h-4 w-4 text-muted/60" aria-label="No" />;
}

export function VerifyPanel() {
  const state = useData();
  const [code, setCode] = useState('');
  const [res, setRes] = useState<ReturnType<typeof verifyCertificate> | 'none' | null>(null);
  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader icon={ShieldCheck} title="Verify a certificate" subtitle="Enter the CERT- code printed beside the QR on a certificate." />
      <form className="flex gap-2 px-5 pb-5" onSubmit={(e) => { e.preventDefault(); setRes(verifyCertificate(state, code) ?? 'none'); }}>
        <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CERT-XXXXXXX" className="font-mono" aria-label="Certificate code" />
        <Button type="submit" icon={<Search className="h-4 w-4" />} disabled={!code.trim()}>Verify</Button>
      </form>
      {res && (
        <div className={cn('mx-5 mb-5 rounded-xl border p-4', res === 'none' ? 'border-danger/40 bg-danger/5' : 'border-success/40 bg-success/5')} role="status">
          {res === 'none' ? <p className="flex items-center gap-2 text-sm font-semibold text-danger"><XCircle className="h-5 w-5" /> No matching certificate found.</p> : (
            <div className="flex items-start gap-3"><CheckCircle2 className="h-6 w-6 shrink-0 text-success" /><div><p className="font-semibold">Valid certificate</p><p className="text-sm">{res.user?.name} — {res.event?.title}</p><p className="text-xs text-muted">{res.event && fmtDate(res.event.date, 'MMMM d, yyyy')} · checked in {res.reg.checkedInAt && fmtDate(res.reg.checkedInAt.slice(0, 10), 'MMM d')}</p></div></div>
          )}
        </div>
      )}
    </Card>
  );
}
