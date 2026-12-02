import type { Allergen, DietPref, DietaryInfo, Registration } from '@/types';

/** Dietary preferences offered on the RSVP form, in display order. */
export const DIET_PREFS: { value: DietPref; label: string }[] = [
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'pescatarian', label: 'Pescatarian' },
  { value: 'halal', label: 'Halal' },
  { value: 'kosher', label: 'Kosher' },
  { value: 'gluten_free', label: 'Gluten-free' },
  { value: 'dairy_free', label: 'Dairy-free' },
  { value: 'no_pork', label: 'No pork' },
  { value: 'no_beef', label: 'No beef' },
];

/** Common allergens, in display order. */
export const ALLERGENS: { value: Allergen; label: string }[] = [
  { value: 'peanuts', label: 'Peanuts' },
  { value: 'tree_nuts', label: 'Tree nuts' },
  { value: 'shellfish', label: 'Shellfish' },
  { value: 'fish', label: 'Fish' },
  { value: 'eggs', label: 'Eggs' },
  { value: 'milk', label: 'Milk' },
  { value: 'soy', label: 'Soy' },
  { value: 'wheat', label: 'Wheat' },
  { value: 'sesame', label: 'Sesame' },
];

export const DIET_LABEL = Object.fromEntries(DIET_PREFS.map((x) => [x.value, x.label])) as Record<DietPref, string>;
export const ALLERGEN_LABEL = Object.fromEntries(ALLERGENS.map((x) => [x.value, x.label])) as Record<Allergen, string>;
export const DIET_TEXT_MAX = { otherAllergies: 120, notes: 200 } as const;

export type DietaryDraft = Omit<DietaryInfo, 'updatedAt'>;
export const emptyDietary = (): DietaryDraft => ({ none: false, prefs: [], allergies: [], otherAllergies: '', notes: '' });
export const draftOf = (d?: DietaryInfo): DietaryDraft =>
  d ? { none: d.none, prefs: [...d.prefs], allergies: [...d.allergies], otherAllergies: d.otherAllergies ?? '', notes: d.notes ?? '' } : emptyDietary();

/** True when the guest hasn't told us anything. */
export const isBlank = (d?: Partial<DietaryDraft> | null) =>
  !d || (!d.none && !d.prefs?.length && !d.allergies?.length && !d.otherAllergies?.trim() && !d.notes?.trim());

/**
 * Validate and tidy what the browser sent: known values only, no duplicates, trimmed and length-capped text,
 * "no restrictions" never combined with preferences. Returns undefined when nothing was given.
 * Runs in the store, so the server (which applies the same store logic) enforces it too.
 */
export function cleanDietary(input: unknown, at: string): DietaryInfo | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const d = input as Partial<DietaryDraft>;
  const prefs = [...new Set((Array.isArray(d.prefs) ? d.prefs : []).filter((x): x is DietPref => x in DIET_LABEL))];
  const allergies = [...new Set((Array.isArray(d.allergies) ? d.allergies : []).filter((x): x is Allergen => x in ALLERGEN_LABEL))];
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const otherAllergies = text(d.otherAllergies, DIET_TEXT_MAX.otherAllergies);
  const notes = text(d.notes, DIET_TEXT_MAX.notes);
  const none = !!d.none && !prefs.length;
  if (!none && !prefs.length && !allergies.length && !otherAllergies && !notes) return undefined;
  return { none, prefs, allergies, ...(otherAllergies ? { otherAllergies } : {}), ...(notes ? { notes } : {}), updatedAt: at };
}

/** All allergies as display labels (chips + free text). */
export const allergyList = (d?: DietaryInfo) => (d ? [...d.allergies.map((a) => ALLERGEN_LABEL[a]), ...(d.otherAllergies ? [d.otherAllergies] : [])] : []);
export const hasAllergy = (d?: DietaryInfo) => allergyList(d).length > 0;

/** One line for lists: "Vegetarian, Halal · Allergies: Peanuts, Shellfish · “No spicy food”". */
export function dietarySummary(d?: DietaryInfo, { notes = true }: { notes?: boolean } = {}) {
  if (!d) return '';
  const parts: string[] = [];
  if (d.none) parts.push('No restrictions');
  if (d.prefs.length) parts.push(d.prefs.map((p) => DIET_LABEL[p]).join(', '));
  const al = allergyList(d);
  if (al.length) parts.push(`Allergies: ${al.join(', ')}`);
  if (notes && d.notes) parts.push(`“${d.notes}”`);
  return parts.join(' · ');
}

/** Catering summary for an event's confirmed guests. */
export function cateringSummary(regs: Registration[]) {
  const replied = regs.filter((r) => r.dietary);
  const prefCounts = DIET_PREFS.map((p) => ({ ...p, count: replied.filter((r) => r.dietary!.prefs.includes(p.value)).length })).filter((x) => x.count);
  const allergyCounts = ALLERGENS.map((a) => ({ ...a, count: replied.filter((r) => r.dietary!.allergies.includes(a.value)).length })).filter((x) => x.count);
  return {
    total: regs.length, replied: replied.length,
    none: replied.filter((r) => r.dietary!.none).length,
    prefCounts, allergyCounts,
    /** Guests with any allergy or note the kitchen must see individually. */
    special: replied.filter((r) => hasAllergy(r.dietary) || r.dietary!.notes),
  };
}
