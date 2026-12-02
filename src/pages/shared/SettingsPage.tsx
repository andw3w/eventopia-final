import { useState } from 'react';
import { Camera, Download, Moon, Monitor, Sun, Type, Contrast, Wind, Database, ShieldCheck, Save, Trash2, Rows3 } from 'lucide-react';
import type { Role } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { useUI, type Theme, type Prefs } from '@/store/ui';
import { PageHeader, Card, CardHeader, Avatar } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch, Textarea, PasswordInput } from '@/components/ui/Field';
import { toast } from '@/store/toast';
import { cn, compressImage, downloadText } from '@/lib/utils';
import { ROLE_LABEL } from '@/layouts/nav';
import { authApi, errorMessage } from '@/api';
import { DATA_KEYS } from '@/types';


export function AppearanceCard() {
  const { theme, textScale, highContrast, reduceMotion, density, set } = useUI();
  return (
    <Card>
      <CardHeader icon={Monitor} title="Appearance & accessibility" subtitle="Applies to this visit" />
      <div className="space-y-6 p-5 sm:p-6">
        <div>
          <p className="mb-2 text-sm font-medium">Theme</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
            {([['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'System', Monitor]] as [Theme, string, typeof Sun][]).map(([v, l, I]) => (
              <button key={v} role="radio" aria-checked={theme === v} onClick={() => set({ theme: v })} className={cn('flex min-h-[64px] flex-col items-center justify-center gap-1.5 rounded-xl border text-sm font-semibold', theme === v ? 'border-gold bg-brand/10 text-gold-ink' : 'border-line')}><I className="h-5 w-5" />{l}</button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">System follows your device’s light or dark setting.</p>
        </div>
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Type className="h-4 w-4" />Text size</p>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Text size">
            {([['md', 'Default', 'text-sm'], ['lg', 'Large', 'text-base'], ['xl', 'Extra large', 'text-lg']] as const).map(([v, l, c]) => (
              <button key={v} role="radio" aria-checked={textScale === v} onClick={() => set({ textScale: v })} className={cn('min-h-[52px] rounded-xl border font-semibold', c, textScale === v ? 'border-gold bg-brand/10 text-gold-ink' : 'border-line')}>{l}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Rows3 className="h-4 w-4" />Dashboard density</p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Dashboard density">
            {([['comfortable', 'Comfortable', 'Roomier cards & rows'], ['compact', 'Compact', 'More on screen']] as const).map(([v, l, d]) => (
              <button key={v} role="radio" aria-checked={density === v} onClick={() => set({ density: v })} className={cn('flex min-h-[56px] flex-col items-center justify-center rounded-xl border px-2 text-sm font-semibold', density === v ? 'border-gold bg-brand/10 text-gold-ink' : 'border-line')}>{l}<span className="text-[0.7rem] font-normal text-muted">{d}</span></button>
            ))}
          </div>
        </div>
        <Switch checked={highContrast} onChange={(v) => set({ highContrast: v })} label={<span className="inline-flex items-center gap-2"><Contrast className="h-4 w-4" />High contrast</span>} description="Stronger text and borders for projectors and low-vision users." />
        <Switch checked={reduceMotion} onChange={(v) => set({ reduceMotion: v })} label={<span className="inline-flex items-center gap-2"><Wind className="h-4 w-4" />Reduce motion</span>} description="Removes movement: page and card transitions, count-ups, chart reveals and decorative effects become instant or simple fades. Status feedback stays visible. Your system’s reduced-motion setting is always respected." />
      </div>
    </Card>
  );
}

export function DataCard() {
  const exportData = () => {
    const s = useData.getState();
    const snapshot = Object.fromEntries(DATA_KEYS.map((k) => [k, s[k]]));
    downloadText(`eventopia-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(snapshot, null, 2), 'application/json');
    toast.success('Export ready', 'A JSON copy of your workspace was downloaded.');
  };
  return (
    <Card>
      <CardHeader icon={Database} title="Your data" subtitle="Download a copy of your workspace" />
      <div className="space-y-4 p-5 sm:p-6">
        <p className="flex gap-2 rounded-xl bg-surface2 p-3 text-xs leading-relaxed text-muted"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />Events, guests and records are kept on the Eventopia server. Nothing is stored on this device — signing out clears it.</p>
        <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportData}>Export workspace (JSON)</Button>
      </div>
    </Card>
  );
}

export function ProfileCard() {
  const me = useCurrentUser()!;
  const updateUser = useData((s) => s.updateUser);
  const [f, setF] = useState({ name: me.name, phone: me.phone ?? '', department: me.department, bio: me.bio ?? '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [err, setErr] = useState<Record<string, string>>({});
  const save = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 3) e.name = 'Enter your full name.';
    if (f.phone && !/^[0-9 +()-]{7,}$/.test(f.phone)) e.phone = 'Enter a valid phone number.';
    setErr(e);
    if (Object.keys(e).length) return;
    updateUser(me.id, { name: f.name.trim(), phone: f.phone, department: f.department, bio: f.bio });
    toast.success('Profile saved');
  };
  const [pwBusy, setPwBusy] = useState(false);
  const changePw = async () => {
    if (!pw.current) return setErr({ current: 'Enter your current password.' });
    if (pw.next.length < 8) return setErr({ next: 'Use at least 8 characters.' });
    setPwBusy(true);
    try {
      await authApi.changePassword({ current: pw.current, next: pw.next });
      setPw({ current: '', next: '' }); setErr({}); toast.success('Password updated');
    } catch (error) {
      setErr({ current: errorMessage(error) });
    } finally { setPwBusy(false); }
  };
  return (
    <Card>
      <CardHeader title="Profile" subtitle={ROLE_LABEL[me.role]} />
      <div className="space-y-5 p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar name={me.name} src={me.avatar} size={72} />
            <label className="absolute -bottom-1 -right-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 border-surface bg-brand text-brand-ink focus-within:ring-4 focus-within:ring-lime/50" title="Upload photo">
              <Camera className="h-4 w-4" /><span className="sr-only">Upload profile photo</span>
              <input type="file" accept="image/*" className="sr-only" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; updateUser(me.id, { avatar: await compressImage(file, 240, 0.8) }); toast.success('Photo updated'); }} />
            </label>
          </div>
          <div className="min-w-0"><p className="truncate font-semibold">{me.email}</p>{me.studentId && <p className="text-sm text-muted">Student ID {me.studentId}</p>}{me.avatar && <button onClick={() => updateUser(me.id, { avatar: null })} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-danger"><Trash2 className="h-3 w-3" />Remove photo</button>}</div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="pf-name" error={err.name}><Input placeholder="Your full name" id="pf-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} invalid={!!err.name} /></Field>
          <Field label="Phone" htmlFor="pf-phone" error={err.phone}><Input placeholder="e.g. +63 917 123 4567" id="pf-phone" type="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} invalid={!!err.phone} /></Field>
          <Field label="College / Office" htmlFor="pf-dept" className="sm:col-span-2"><Input placeholder="e.g. Events Office" id="pf-dept" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /></Field>
          <Field label="Short bio" htmlFor="pf-bio" className="sm:col-span-2"><Textarea placeholder="A line or two about you" id="pf-bio" value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} rows={3} /></Field>
        </div>
        <Button icon={<Save className="h-4 w-4" />} onClick={save}>Save profile</Button>
        <div className="divider pt-5">
          <p className="mb-3 text-sm font-semibold">Change password</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Current password" htmlFor="pf-cur" error={err.current}><PasswordInput placeholder="Your current password" id="pf-cur" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></Field>
            <Field label="New password" htmlFor="pf-new" error={err.next}><PasswordInput placeholder="At least 8 characters" id="pf-new" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} autoComplete="new-password" /></Field>
          </div>
          <Button variant="secondary" className="mt-3" onClick={changePw} loading={pwBusy} loadingText="Updating…">Update password</Button>
        </div>
      </div>
    </Card>
  );
}

export function PrefsCard({ role }: { role: Role }) {
  const p = useUI((s) => s.prefs);
  const set = useUI((s) => s.set);
  const upd = (patch: Partial<Prefs>) => { set({ prefs: { ...p, ...patch } }); toast.success('Preference saved'); };
  return (
    <Card>
      <CardHeader title="Notifications & defaults" subtitle="How Eventopia keeps you posted" />
      <div className="divide-y divide-line/70 px-5 sm:px-6">
        <div className="py-3"><Switch checked={p.inApp} onChange={(v) => upd({ inApp: v })} label="In-app notifications" description="Show the unread badge and dropdown." /></div>
        <div className="py-3"><Switch checked={p.reminders} onChange={(v) => upd({ reminders: v })} label="Event reminders" description="Remind me about upcoming events I’m part of." /></div>
        <div className="py-3"><Switch checked={p.digest} onChange={(v) => upd({ digest: v })} label="Weekly email digest" description="A Monday summary of applications and RSVPs." /></div>
        {role !== 'participant' && <div className="py-3"><Switch checked={p.autoApprove} onChange={(v) => upd({ autoApprove: v })} label="Default to auto-approval" description="New events start without the approval requirement." /></div>}
        {role === 'admin' && <div className="py-3"><Switch checked={p.showCapacity} onChange={(v) => upd({ showCapacity: v })} label="Show capacity warnings platform-wide" description="Flag events above 90% of venue capacity." /></div>}
      </div>
    </Card>
  );
}

export default function SettingsPage({ role }: { role: Role }) {
  return (
    <div>
      <PageHeader eyebrow="Settings" title="Settings" description="Personal details, appearance, accessibility and data export." />
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="space-y-5"><ProfileCard /><PrefsCard role={role} /></div>
        <div className="space-y-5"><AppearanceCard /><DataCard /></div>
      </div>
    </div>
  );
}
