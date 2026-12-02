import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ImagePlus, Moon, RefreshCw, Sun, Trash2, Upload } from 'lucide-react';
import type { RsvpBranding } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { confirm } from '@/store/confirm';
import { toast } from '@/store/toast';
import { platformOf } from '@/lib/platform';
import { DEFAULT_BRANDING, LogoError, brandingOf, prepareLogo } from '@/lib/branding';
import { PageHeader } from '@/components/ui/Misc';
import { Button } from '@/components/ui/Button';
import { Field, Input, Switch } from '@/components/ui/Field';
import { LogoMark, Logo } from '@/components/brand/Logo';
import { CompanyLogo, showsIn } from '@/components/guest/CompanyLogo';
import { cn, fmtDate } from '@/lib/utils';
import { Panel, PanelTitle, ReadOnlyNote, can } from './kit';

const SIZES: { value: RsvpBranding['size']; label: string }[] = [{ value: 'sm', label: 'Small' }, { value: 'md', label: 'Medium' }, { value: 'lg', label: 'Large' }];
const PLACES: { value: RsvpBranding['placement']; label: string; hint: string }[] = [
  { value: 'header', label: 'Top bar', hint: 'Replaces the Eventopia logo in the bar at the top' },
  { value: 'invitation', label: 'Invitation card', hint: 'Centred above the invitation and the guest’s event page' },
  { value: 'both', label: 'Both', hint: 'In the top bar and above the invitation' },
];

/** Admin → RSVP branding: the company logo guests see on their RSVP link and private event page. */
export default function Branding() {
  const me = useCurrentUser()!;
  const p = useData((s) => platformOf(s.platform));
  const update = useData((s) => s.updatePlatform);
  const editable = can(me, 'settings');
  const saved = brandingOf(p);
  const [b, setB] = useState<RsvpBranding>(saved);
  const [preview, setPreview] = useState<'light' | 'dark'>(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'));
  useEffect(() => setB(brandingOf(p)), [p.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(b) !== JSON.stringify(saved);
  const set = (patch: Partial<RsvpBranding>) => editable && setB((x) => ({ ...x, ...patch }));
  const nameMissing = !!b.logo && !b.companyName.trim();

  const save = () => {
    if (nameMissing) return toast.error('Add the company name', 'It’s read out by screen readers in place of the logo.');
    update({ rsvpBranding: b }, me.id);
    toast.success(b.logo ? 'Logo published' : 'Branding saved', 'Guests see it on their RSVP and event pages now.');
  };
  const reset = async () => {
    if (!(await confirm({ title: 'Remove the company logo?', message: 'Guest pages go back to the Eventopia logo. You can upload it again at any time.', confirmLabel: 'Remove logo', tone: 'danger' }))) return;
    update({ rsvpBranding: DEFAULT_BRANDING }, me.id);
    toast.success('Company logo removed');
  };

  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader eyebrow="Communication" title="RSVP branding"
        description={`Your company logo on every guest’s RSVP link and private event page.${p.rsvpBranding ? ` Last changed ${fmtDate(p.updatedAt, 'MMM d, yyyy HH:mm')}.` : ''}`} />
      <ReadOnlyNote me={me} need="settings" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="space-y-4">
          <Panel aria-labelledby="logo-h">
            <PanelTitle id="logo-h" sub="PNG, JPG, WebP or SVG · up to 2 MB · transparent PNG or SVG looks best">Company logo</PanelTitle>
            <div className="space-y-4">
              <LogoDrop id="logo-main" label="Logo" value={b.logo} disabled={!editable} onChange={(logo) => set({ logo, ...(logo ? {} : { logoDark: null }) })} />
              <LogoDrop id="logo-dark" label="Dark-theme version" optional hint="A light/white version for the dark theme. Without it, the main logo is used." value={b.logoDark}
                disabled={!editable || !b.logo} dark onChange={(logoDark) => set({ logoDark })} />
              <Field label="Company name" htmlFor="br-name" required={!!b.logo} hint="Used as the logo’s alternative text" error={nameMissing ? 'Add the company name' : undefined}>
                <Input id="br-name" value={b.companyName} maxLength={80} placeholder="e.g. Northwind Hospitality" disabled={!editable} invalid={nameMissing} onChange={(e) => set({ companyName: e.target.value })} />
              </Field>
            </div>
          </Panel>

          <Panel aria-labelledby="disp-h">
            <PanelTitle id="disp-h" sub="How and where the logo appears">Display</PanelTitle>
            <div className="space-y-5">
              <Segmented label="Size" value={b.size} items={SIZES} onChange={(size) => set({ size })} disabled={!editable} />
              <div>
                <Segmented label="Placement" value={b.placement} items={PLACES} onChange={(placement) => set({ placement })} disabled={!editable} />
                <p className="mt-2 text-[0.82rem] text-muted">{PLACES.find((x) => x.value === b.placement)?.hint}</p>
              </div>
              <div className="rounded-2xl border border-ink/10 bg-bg/30 p-3">
                <Switch id="br-plate" checked={b.plate} onChange={(v) => set({ plate: v })} label="White backing" description="A soft white tile behind the logo, so a dark logo stays readable in the dark theme" />
              </div>
              <div className="rounded-2xl border border-ink/10 bg-bg/30 p-3">
                <Switch id="br-cobrand" checked={b.cobrand} onChange={(v) => set({ cobrand: v })} label="Show “via Eventopia”" description="A small Eventopia mark beside your logo in the top bar" />
              </div>
            </div>
          </Panel>
        </div>

        <Panel aria-labelledby="prev-h" className="lg:sticky lg:top-24 lg:self-start">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div><h2 id="prev-h" className="text-[1.05rem] font-extrabold text-ink">Preview</h2><p className="text-[0.82rem] text-muted">The guest’s RSVP page{dirty ? ' · unsaved changes' : ''}</p></div>
            <div className="inline-flex rounded-full border border-ink/[0.12] p-1" role="radiogroup" aria-label="Preview theme">
              {(['light', 'dark'] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={preview === t} onClick={() => setPreview(t)}
                  className={cn('inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition', preview === t ? 'bg-champagne text-forest' : 'text-muted hover:text-ink')}>
                  {t === 'light' ? <Sun className="h-3.5 w-3.5" aria-hidden /> : <Moon className="h-3.5 w-3.5" aria-hidden />}{t === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
          </div>
          <RsvpPreview b={b} theme={preview} />
          {editable && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button variant="lime" onClick={save} disabled={!dirty}>{b.logo && !saved.logo ? 'Publish logo' : 'Save branding'}</Button>
              {dirty && <Button variant="ghost" onClick={() => setB(saved)}>Discard</Button>}
              {saved.logo && !dirty && <Button variant="ghost" icon={<Trash2 className="h-4 w-4" />} onClick={reset} className="ml-auto">Remove from guest pages</Button>}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

/** Upload / replace / remove one logo image: click to browse or drop a file. */
function LogoDrop({ id, label, value, onChange, disabled, optional, hint, dark }: {
  id: string; label: string; value: string | null; onChange: (v: string | null) => void; disabled?: boolean; optional?: boolean; hint?: string; dark?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const take = async (file?: File | null) => {
    if (!file || disabled) return;
    setBusy(true); setError('');
    try { onChange(await prepareLogo(file)); }
    catch (err) { setError(err instanceof LogoError ? err.message : 'That file couldn’t be used.'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files?.[0]); };

  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-ink" id={`${id}-l`}>{label}{optional && <span className="ml-1.5 text-xs font-medium text-muted">Optional</span>}</p>
      <div onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}
        className={cn('flex items-center gap-4 rounded-2xl border border-dashed p-3 transition-colors', over ? 'border-champagne bg-champagne/10' : 'border-ink/20', disabled && 'opacity-60')}>
        <div className={cn('flex h-[72px] w-[132px] shrink-0 items-center justify-center overflow-hidden rounded-xl ring-1 ring-ink/10', dark ? 'bg-[#1D2223]' : 'bg-[#F5EFED]')}>
          {value ? <img src={value} alt={`${label} preview`} className="max-h-[52px] max-w-[112px] object-contain" />
            : <ImagePlus className={cn('h-6 w-6', dark ? 'text-[#9aa0a0]' : 'text-[#8a8580]')} aria-hidden />}
        </div>
        <div className="min-w-0 flex-1">
          <input ref={input} id={id} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={disabled} aria-labelledby={`${id}-l`}
            onChange={(e) => void take(e.target.files?.[0])} data-testid={`${id}-input`} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={value ? <RefreshCw className="h-4 w-4" /> : <Upload className="h-4 w-4" />} disabled={disabled || busy} loading={busy} loadingText="Preparing…"
              onClick={() => input.current?.click()}>{value ? 'Replace' : 'Upload'}</Button>
            {value && <Button size="sm" variant="ghost" icon={<Trash2 className="h-4 w-4" />} disabled={disabled} onClick={() => onChange(null)} aria-label={`Remove ${label.toLowerCase()}`}>Remove</Button>}
          </div>
          <p className="mt-1.5 text-xs text-muted">{error ? <span className="font-semibold text-danger" role="alert">{error}</span> : hint ?? 'Or drop a file here.'}</p>
        </div>
      </div>
    </div>
  );
}

function Segmented<T extends string>({ label, value, items, onChange, disabled }: { label: string; value: T; items: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div>
      <p className="mb-1.5 text-sm font-semibold text-ink">{label}</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={label}>
        {items.map((i) => (
          <button key={i.value} type="button" role="radio" aria-checked={value === i.value} disabled={disabled} onClick={() => onChange(i.value)}
            className={cn('h-9 rounded-full border px-3.5 text-sm font-semibold transition', value === i.value ? 'border-champagne bg-champagne/15 text-ink' : 'border-ink/[0.12] text-muted hover:border-ink/25 hover:text-ink')}>
            {i.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A miniature of the guest RSVP page in a fixed light or dark palette (independent of the admin's own theme). */
function RsvpPreview({ b, theme }: { b: RsvpBranding; theme: 'light' | 'dark' }) {
  const c = theme === 'dark'
    ? { canvas: '#0F100D', card: '#1D2223', ink: '#E5E5E5', muted: '#9BA1A1', line: 'rgba(229,229,229,0.12)', accent: '#CFB68F' }
    : { canvas: '#F2EDEB', card: '#F5EFED', ink: '#151717', muted: '#6E6A66', line: 'rgba(21,23,23,0.1)', accent: '#7D6447' };
  return (
    <div className="overflow-hidden rounded-2xl ring-1 ring-ink/10" style={{ background: c.canvas, color: c.ink }} data-testid="branding-preview" aria-label={`Preview, ${theme} theme`} role="img">
      <div className="p-3">
        <div className="flex h-14 items-center justify-between gap-3 rounded-[14px] px-4" style={{ background: c.card, border: `1px solid ${c.line}` }}>
          {showsIn(b, 'header') ? (
            <>
              <CompanyLogo branding={b} where="header" theme={theme} />
              {b.cobrand && <span className="flex items-center gap-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.18em]" style={{ color: c.muted }}><span className="normal-case tracking-normal">via</span><LogoMark size={14} />Eventopia</span>}
            </>
          ) : <Logo size={22} className="!text-current [&_span]:!text-current" />}
        </div>
      </div>
      <div className="px-6 pb-7 pt-2">
        <div className="mx-auto max-w-[420px] rounded-[22px] px-5 pb-6 pt-6 text-center" style={{ background: c.card, border: `1px solid ${c.line}` }}>
          {showsIn(b, 'invitation') && <div className="mb-4 flex justify-center"><CompanyLogo branding={b} where="invitation" theme={theme} /></div>}
          <p className="text-[0.6rem] font-bold uppercase tracking-[0.26em]" style={{ color: c.accent }}>A personal invitation</p>
          <p className="mt-3 text-sm" style={{ color: c.muted }}>Dear Amelia,</p>
          <p className="text-xs" style={{ color: c.muted }}>Olivia Santos requests the pleasure of your company at</p>
          <p className="mt-2 font-display text-[1.6rem] leading-tight">Harbour Gala Dinner</p>
          <div className="mx-auto mt-4 flex max-w-[260px] justify-center gap-2">
            <span className="h-8 flex-1 rounded-full" style={{ background: theme === 'dark' ? '#CFB68F' : '#E2C9A5' }} />
            <span className="h-8 flex-1 rounded-full" style={{ border: `1px solid ${c.line}` }} />
          </div>
        </div>
        {!b.logo && <p className="mt-3 text-center text-xs" style={{ color: c.muted }}>No logo yet — guests see the Eventopia logo.</p>}
      </div>
    </div>
  );
}
