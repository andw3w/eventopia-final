import { Check, Utensils } from 'lucide-react';
import { ALLERGENS, DIET_PREFS, DIET_TEXT_MAX, type DietaryDraft } from '@/lib/dietary';
import { Field, Input } from '@/components/ui/Field';
import { cn } from '@/lib/utils';

/**
 * Food preferences on the RSVP form: dietary preferences (multi-select, or "No restrictions"), common allergens,
 * free text for other allergies and a note for the kitchen. Controlled; everything is optional.
 */
export function DietaryForm({ value, onChange, idPrefix = 'diet', host, className, heading = true }: {
  value: DietaryDraft; onChange: (v: DietaryDraft) => void; idPrefix?: string; host?: string; className?: string; heading?: boolean;
}) {
  const set = (patch: Partial<DietaryDraft>) => onChange({ ...value, ...patch });
  const togglePref = (p: DietaryDraft['prefs'][number]) =>
    set({ none: false, prefs: value.prefs.includes(p) ? value.prefs.filter((x) => x !== p) : [...value.prefs, p] });
  const toggleAllergy = (a: DietaryDraft['allergies'][number]) =>
    set({ allergies: value.allergies.includes(a) ? value.allergies.filter((x) => x !== a) : [...value.allergies, a] });

  return (
    <fieldset className={cn('rounded-2xl border border-ink/10 bg-bg/40 p-4 text-left sm:p-5', className)} data-testid="dietary-form">
      <legend className="sr-only">Food preferences</legend>
      {heading && (
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-champagne/[0.12] text-gold-ink ring-1 ring-champagne/25 dark:text-champagne"><Utensils className="h-[18px] w-[18px]" aria-hidden /></span>
          <div className="min-w-0">
            <p className="font-semibold text-ink">Food preferences <span className="ml-1 text-xs font-medium text-muted">Optional</span></p>
            <p className="text-sm text-muted">Help {host ?? 'the organizer'} plan the menu. Only the organizer sees this.</p>
          </div>
        </div>
      )}

      <p id={`${idPrefix}-prefs-l`} className={cn('text-[0.68rem] font-bold uppercase tracking-[0.16em] text-muted', heading ? 'mt-5' : '')}>Dietary preference</p>
      <div role="group" aria-labelledby={`${idPrefix}-prefs-l`} className="mt-2 flex flex-wrap gap-2">
        <Chip on={value.none} onClick={() => set({ none: !value.none, prefs: [] })}>No restrictions</Chip>
        {DIET_PREFS.map((p) => <Chip key={p.value} on={value.prefs.includes(p.value)} onClick={() => togglePref(p.value)}>{p.label}</Chip>)}
      </div>

      <p id={`${idPrefix}-allergy-l`} className="mt-5 text-[0.68rem] font-bold uppercase tracking-[0.16em] text-muted">Allergies</p>
      <div role="group" aria-labelledby={`${idPrefix}-allergy-l`} className="mt-2 flex flex-wrap gap-2">
        {ALLERGENS.map((a) => <Chip key={a.value} on={value.allergies.includes(a.value)} onClick={() => toggleAllergy(a.value)}>{a.label}</Chip>)}
      </div>

      <div className="mt-5 grid gap-4">
        <Field label="Other allergies or intolerances" htmlFor={`${idPrefix}-other`}>
          <Input id={`${idPrefix}-other`} value={value.otherAllergies ?? ''} maxLength={DIET_TEXT_MAX.otherAllergies} placeholder="e.g. kiwi, lactose intolerance"
            onChange={(e) => set({ otherAllergies: e.target.value })} />
        </Field>
        <Field label="Anything else for the kitchen?" htmlFor={`${idPrefix}-notes`}>
          <Input id={`${idPrefix}-notes`} value={value.notes ?? ''} maxLength={DIET_TEXT_MAX.notes} placeholder="e.g. no spicy food, smaller portion"
            onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>
    </fieldset>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-[background-color,border-color,color] duration-200',
        on ? 'border-champagne bg-champagne/15 text-ink' : 'border-ink/[0.12] text-muted hover:border-ink/25 hover:text-ink')}>
      {on && <Check className="h-3.5 w-3.5 text-gold-ink dark:text-champagne" aria-hidden />}{children}
    </button>
  );
}
