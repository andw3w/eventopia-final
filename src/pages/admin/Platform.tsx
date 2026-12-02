import { useEffect, useState } from 'react';
import { platformOf } from '@/lib/platform';
import { Plug } from 'lucide-react';
import type { PlatformSettings } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { PageHeader } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch } from '@/components/ui/Field';
import { fmtDate } from '@/lib/utils';
import { Panel, PanelTitle, Pill, ReadOnlyNote, can } from './kit';

/** Platform settings: policies and integrations. Integrations are switches only — nothing is connected in this frontend build. */
export default function Platform() {
  const me = useCurrentUser()!;
  const p = useData((s) => platformOf(s.platform));
  const update = useData((s) => s.updatePlatform);
  const editable = can(me, 'settings');
  const [pol, setPol] = useState<PlatformSettings['policies'] | undefined>(p?.policies);
  useEffect(() => setPol(p?.policies), [p?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p || !pol) return null;
  const dirty = JSON.stringify(pol) !== JSON.stringify(p.policies);
  const errors = { maxCapacity: pol.maxCapacity < 10 || pol.maxCapacity > 10000 ? 'Between 10 and 10,000.' : '', reportAutoHide: pol.reportAutoHide < 0 || pol.reportAutoHide > 50 ? '0 (off) to 50.' : '', guestDataRetentionDays: pol.guestDataRetentionDays < 7 || pol.guestDataRetentionDays > 1095 ? '7 to 1095 days.' : '' };
  const invalid = Object.values(errors).some(Boolean);

  const save = () => { if (invalid) return toast.error('Check the highlighted fields'); update({ policies: pol }, me.id); toast.success('Policies saved'); };
  const toggleInt = async (id: string, on: boolean) => {
    const it = p.integrations.find((i) => i.id === id);
    if (!on && !(await confirm({ title: `Disable ${it?.name}?`, message: 'Features that depend on it will be hidden.', confirmLabel: 'Disable', tone: 'danger' }))) return;
    update({ integrations: p.integrations.map((i) => (i.id === id ? { ...i, enabled: on } : i)) }, me.id);
    toast.success(`${it?.name} ${on ? 'enabled' : 'disabled'}`);
  };
  const num = (k: keyof PlatformSettings['policies']) => (e: React.ChangeEvent<HTMLInputElement>) => setPol({ ...pol, [k]: Number(e.target.value) });

  return (
    <div className="mx-auto max-w-[1000px]">
      <PageHeader eyebrow="System" title="Platform settings" description={`Policies that apply to every organizer. Last changed ${fmtDate(p.updatedAt, 'MMM d, yyyy HH:mm')}.`} />
      <ReadOnlyNote me={me} need="settings" />
      <div className="space-y-4">
        <Panel aria-labelledby="pol-h">
          <PanelTitle id="pol-h" sub="Saved together">Policies</PanelTitle>
          <div className="space-y-3">
            <div className="rounded-2xl border border-ink/10 bg-bg/30 p-3"><Switch id="p-rev" checked={pol.requireOrganizerReview} onChange={(v) => editable && setPol({ ...pol, requireOrganizerReview: v })} label="Review new organizers" description="New sign-ups appear under Organizers → Awaiting review." /></div>
            <div className="rounded-2xl border border-ink/10 bg-bg/30 p-3"><Switch id="p-inv" checked={pol.allowInviteOnly} onChange={(v) => editable && setPol({ ...pol, allowInviteOnly: v })} label="Allow invite-only events" description="Organizers can list private events shown as “By invitation”." /></div>
            <div className="grid gap-4 pt-2 sm:grid-cols-3">
              <Field label="Max capacity per event" htmlFor="p-cap" error={errors.maxCapacity || undefined}><Input placeholder="e.g. 500" id="p-cap" type="number" value={pol.maxCapacity} disabled={!editable} invalid={!!errors.maxCapacity} onChange={num('maxCapacity')} /></Field>
              <Field label="Auto-hide after N reports" htmlFor="p-hide" hint="0 turns it off" error={errors.reportAutoHide || undefined}><Input placeholder="e.g. 3" id="p-hide" type="number" value={pol.reportAutoHide} disabled={!editable} invalid={!!errors.reportAutoHide} onChange={num('reportAutoHide')} /></Field>
              <Field label="Keep guest data (days after event)" htmlFor="p-ret" error={errors.guestDataRetentionDays || undefined}><Input placeholder="e.g. 30" id="p-ret" type="number" value={pol.guestDataRetentionDays} disabled={!editable} invalid={!!errors.guestDataRetentionDays} onChange={num('guestDataRetentionDays')} /></Field>
            </div>
            {editable && <div className="flex gap-2 pt-1"><Button variant="lime" onClick={save} disabled={!dirty}>Save policies</Button>{dirty && <Button variant="ghost" onClick={() => setPol(p.policies)}>Discard</Button>}</div>}
            <p className="text-xs text-muted">Policies are enforced by the server.</p>
          </div>
        </Panel>
        <Panel aria-labelledby="int-h">
          <PanelTitle id="int-h" sub="Connect external services">Integrations</PanelTitle>
          <ul className="space-y-2">
            {p.integrations.map((i) => (
              <li key={i.id} className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-bg/30 p-3">
                <Plug className="h-5 w-5 shrink-0 text-gold dark:text-champagne" aria-hidden />
                <div className="min-w-0 flex-1"><Switch id={`int-${i.id}`} checked={i.enabled} onChange={(v) => editable && toggleInt(i.id, v)} label={i.name} description={i.description} /></div>
                <Pill tone="muted">{i.enabled ? 'On' : 'Off'}</Pill>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
