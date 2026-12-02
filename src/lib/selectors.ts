/**
 * Pure derived calculations. Everything shown on dashboards is computed from
 * the current store state through these helpers, so numbers respond to user actions.
 */
import type { DataSnapshot } from '@/types';
import type { CampusEvent, Registration } from '@/types';
import { timeToMin, todayYMD, toYMD } from '@/lib/utils';

type S = Pick<DataSnapshot, 'events' | 'registrations' | 'evaluationForms' | 'evaluationResponses' | 'certificateTemplates'>;

export type Phase = 'draft' | 'cancelled' | 'upcoming' | 'live' | 'today' | 'completed';

export function eventPhase(e: CampusEvent, at = new Date()): Phase {
  if (e.status === 'draft') return 'draft';
  if (e.status === 'cancelled') return 'cancelled';
  const t = toYMD(at);
  if (e.date > t) return 'upcoming';
  if (e.date < t) return 'completed';
  const m = at.getHours() * 60 + at.getMinutes();
  if (m >= timeToMin(e.startTime) && m <= timeToMin(e.endTime)) return 'live';
  if (m > timeToMin(e.endTime)) return 'completed';
  return 'today';
}
export const isUpcoming = (e: CampusEvent) => ['upcoming', 'today', 'live'].includes(eventPhase(e));
export const isCompleted = (e: CampusEvent) => eventPhase(e) === 'completed';

export function eventStats(s: Pick<DataSnapshot, 'registrations'>, e: CampusEvent) {
  // The public catalogue never includes guest rows: `/public/data` sends counts only. Prefer those counts
  // whenever present so "seats left" is honest and cannot be thrown off by a visitor's own application row.
  if (e.availability) {
    const a = e.availability;
    const taken = Math.max(0, a.taken);
    const confirmed = Math.max(0, Math.min(a.confirmed, taken));
    return {
      total: taken, approved: confirmed, pending: taken - confirmed, rejected: 0, cancelled: 0,
      attended: Math.max(0, a.attended), taken, confirmed, awaiting: 0, declined: 0,
      slotsLeft: Math.max(0, e.maxParticipants - taken),
      fill: e.maxParticipants ? taken / e.maxParticipants : 0,
      attendanceRate: confirmed ? Math.min(1, Math.max(0, a.attended) / confirmed) : 0,
    };
  }
  const regs = s.registrations.filter((r) => r.eventId === e.id);
  const approved = regs.filter((r) => r.status === 'approved').length;
  const pending = regs.filter((r) => r.status === 'pending').length;
  const rejected = regs.filter((r) => r.status === 'rejected').length;
  const cancelled = regs.filter((r) => r.status === 'cancelled').length;
  const attended = regs.filter((r) => r.checkedInAt).length;
  const taken = approved + pending;
  /** RSVP funnel (v6): approved = invited + confirmed. */
  const confirmed = regs.filter((r) => r.status === 'approved' && (r.rsvp === undefined || r.rsvp === 'accepted')).length;
  const awaiting = regs.filter((r) => r.status === 'approved' && r.rsvp === 'invited').length;
  const declined = regs.filter((r) => r.rsvp === 'declined').length;
  return {
    total: regs.length, approved, pending, rejected, cancelled, attended, taken, confirmed, awaiting, declined,
    slotsLeft: Math.max(0, e.maxParticipants - taken),
    fill: e.maxParticipants ? taken / e.maxParticipants : 0,
    attendanceRate: approved ? attended / approved : 0,
  };
}

export function registrationOpen(e: CampusEvent, s: Pick<DataSnapshot, 'registrations'>) {
  if (e.status !== 'published') return { open: false, reason: e.status === 'cancelled' ? 'Cancelled' : 'Not published' };
  if (e.registrationDeadline < todayYMD()) return { open: false, reason: 'Registration closed' };
  if (eventStats(s, e).slotsLeft <= 0) return { open: false, reason: 'Fully booked' };
  return { open: true, reason: '' };
}

export function isEligibleForCertificate(s: S, reg: Registration) {
  const tpl = s.certificateTemplates.find((t) => t.eventId === reg.eventId);
  const form = s.evaluationForms.find((f) => f.eventId === reg.eventId && f.published);
  const requireEval = !!form && (tpl ? tpl.requireEvaluation : true);
  const approved = reg.status === 'approved';
  const attended = !!reg.checkedInAt;
  const evaluated = !form || s.evaluationResponses.some((r) => r.formId === form.id && r.userId === reg.userId);
  const eligible = approved && attended && (!requireEval || evaluated);
  return { eligible, approved, attended, evaluated, requireEval, hasForm: !!form };
}

export function budgetSummary(s: Pick<DataSnapshot, 'expenses'>, e: CampusEvent) {
  const xs = s.expenses.filter((x) => x.eventId === e.id);
  const spent = xs.reduce((a, b) => a + b.amount, 0);
  const estimated = xs.reduce((a, b) => a + b.estimated, 0);
  return { spent, estimated, budget: e.budget, remaining: e.budget - spent, utilization: e.budget ? spent / e.budget : 0, count: xs.length };
}

export function venueUtilization(s: Pick<DataSnapshot, 'events'>, venues: { id: string; name: string; partner?: boolean }[]) {
  return venues.filter((v) => !v.partner).map((v) => {
    const evs = s.events.filter((e) => e.venueId === v.id && e.status !== 'cancelled' && e.status !== 'draft');
    const hours = evs.reduce((a, e) => a + (timeToMin(e.endTime) - timeToMin(e.startTime)) / 60, 0);
    return { name: v.name.replace('Main Building ', '').replace(' Auditorium', ''), events: evs.length, hours: Math.round(hours) };
  }).sort((a, b) => b.hours - a.hours);
}

export function satisfaction(s: Pick<DataSnapshot, 'evaluationForms' | 'evaluationResponses'>, eventIds?: string[]) {
  const forms = s.evaluationForms.filter((f) => !eventIds || eventIds.includes(f.eventId));
  const ratingIds = new Set(forms.flatMap((f) => f.questions.filter((q) => q.type === 'rating').map((q) => q.id)));
  const values: number[] = [];
  s.evaluationResponses.filter((r) => forms.some((f) => f.id === r.formId)).forEach((r) =>
    Object.entries(r.answers).forEach(([k, v]) => { if (ratingIds.has(k) && typeof v === 'number') values.push(v); }));
  const dist = [1, 2, 3, 4, 5].map((n) => ({ rating: `${n}★`, count: values.filter((v) => v === n).length }));
  return { avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0, count: values.length, dist, responses: s.evaluationResponses.filter((r) => forms.some((f) => f.id === r.formId)).length };
}

export const sortByDate = (a: CampusEvent, b: CampusEvent) => (a.date + a.startTime).localeCompare(b.date + b.startTime);
