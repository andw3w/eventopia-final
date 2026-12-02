/**
 * Studio derivations — every number in the Bento dashboard, analytics, concierge and recommendations
 * is computed here from the live store, so every action ripples everywhere.
 */
import { useMemo } from 'react';
import { format, subDays, subHours, subMinutes } from 'date-fns';
import type { CampusEvent, ExpenseCategory, Interest, Registration, Role, Session, TicketTier, User } from '@/types';
import { EXPENSE_CATEGORIES, TICKET_TIERS } from '@/types';
import type { DataState } from '@/store/data';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { eventPhase, eventStats, isUpcoming, sortByDate } from '@/lib/selectors';
import { money, timeToMin, todayYMD } from '@/lib/utils';

export type Range = 'live' | '24h' | '7d' | '30d';
export const RANGE_LABEL: Record<Range, string> = { live: 'Live', '24h': '24H', '7d': '7D', '30d': '30D' };

/** Events this role manages: admins see the whole portfolio, organizers their own. */
export function scopeEvents(events: CampusEvent[], role: Role, userId?: string) {
  return role === 'admin' ? events : events.filter((e) => e.organizerId === userId);
}

export function useScopeEvents(role: Role) {
  const me = useCurrentUser();
  const events = useData((s) => s.events);
  return useMemo(() => scopeEvents(events, role, me?.id), [events, role, me?.id]);
}

const activeReg = (r: Registration) => r.status === 'approved' || r.status === 'pending';

/** Bucketed registrations + check-ins over a time range (for the velocity chart). */
export function velocity(regs: Registration[], range: Range, at = new Date()) {
  const spec = {
    live: { n: 12, step: (i: number) => subMinutes(at, (11 - i) * 5), size: 5 * 60e3, label: (d: Date) => format(d, 'h:mm') },
    '24h': { n: 24, step: (i: number) => subHours(at, 23 - i), size: 3600e3, label: (d: Date) => format(d, 'ha').toLowerCase() },
    '7d': { n: 7, step: (i: number) => subDays(at, 6 - i), size: 86400e3, label: (d: Date) => format(d, 'EEE') },
    '30d': { n: 30, step: (i: number) => subDays(at, 29 - i), size: 86400e3, label: (d: Date) => format(d, 'MMM d') },
  }[range];
  const end = at.getTime();
  const start = end - spec.n * spec.size;
  const r = Array(spec.n).fill(0);
  const c = Array(spec.n).fill(0);
  const idx = (iso: string) => {
    const t = new Date(iso).getTime();
    if (t <= start || t > end) return -1;
    return Math.min(spec.n - 1, Math.floor((t - start) / spec.size));
  };
  for (const x of regs) {
    const a = idx(x.registeredAt);
    if (a >= 0) r[a]++;
    if (x.checkedInAt) { const b = idx(x.checkedInAt); if (b >= 0) c[b]++; }
  }
  return { labels: Array.from({ length: spec.n }, (_, i) => spec.label(spec.step(i))), registrations: r, checkins: c };
}

export function dailyCounts(isos: string[], days = 14, at = new Date()) {
  const out = Array(days).fill(0);
  const keyOf = (d: Date) => format(d, 'yyyy-MM-dd');
  const keys = Array.from({ length: days }, (_, i) => keyOf(subDays(at, days - 1 - i)));
  for (const iso of isos) { const i = keys.indexOf(iso.slice(0, 10)); if (i >= 0) out[i]++; }
  return out;
}

export interface Kpis {
  registrations: number; regDelta: number; regSpark: number[];
  checkinRate: number; checkedIn: number; expected: number; checkinSpark: number[];
  budgetUse: number; spent: number; planned: number; budgetSpark: number[];
  satisfaction: number; responses: number; aiMatch: number; satSpark: number[];
}

export function computeKpis(s: Pick<DataState, 'registrations' | 'expenses' | 'evaluationResponses' | 'evaluationForms' | 'users'>, events: CampusEvent[]): Kpis {
  const ids = new Set(events.map((e) => e.id));
  const upcomingIds = new Set(events.filter(isUpcoming).map((e) => e.id));
  const regs = s.registrations.filter((r) => ids.has(r.eventId));
  const upRegs = regs.filter((r) => upcomingIds.has(r.eventId) && activeReg(r));
  const weekAgo = Date.now() - 7 * 864e5;
  const regDelta = regs.filter((r) => new Date(r.registeredAt).getTime() > weekAgo).length;

  const today = todayYMD();
  const todayIds = new Set(events.filter((e) => e.date === today && e.status === 'published').map((e) => e.id));
  const todayApproved = regs.filter((r) => todayIds.has(r.eventId) && r.status === 'approved');
  const checkedIn = todayApproved.filter((r) => r.checkedInAt).length;
  const hours = Array(12).fill(0);
  const nowH = new Date().getHours();
  for (const r of todayApproved) if (r.checkedInAt && r.checkedInAt.slice(0, 10) === today) {
    const h = new Date(r.checkedInAt).getHours(); const i = 11 - (nowH - h); if (i >= 0 && i < 12) hours[i]++;
  }
  let cum = 0;
  const checkinSpark = hours.map((h) => (cum += h));

  const upEvents = events.filter((e) => isUpcoming(e) && e.status === 'published');
  const planned = upEvents.reduce((a, e) => a + (e.budget || 0), 0);
  const upExp = s.expenses.filter((x) => upEvents.some((e) => e.id === x.eventId));
  const spent = upExp.reduce((a, x) => a + (x.amount || 0), 0);
  const byDay = [...upExp].sort((a, b) => a.date.localeCompare(b.date));
  let run = 0;
  const budgetSpark = byDay.length ? byDay.map((x) => (run += x.amount)) : [0, 0];

  const forms = s.evaluationForms.filter((f) => ids.has(f.eventId));
  const resp = s.evaluationResponses.filter((r) => forms.some((f) => f.id === r.formId));
  const ratings: number[] = [];
  const perResp: number[] = [];
  for (const r of resp) {
    const form = forms.find((f) => f.id === r.formId);
    const vals = (form?.questions ?? []).filter((q) => q.type === 'rating').map((q) => Number(r.answers[q.id])).filter((v) => v > 0);
    ratings.push(...vals);
    if (vals.length) perResp.push(vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  const satisfaction = ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : 0;

  // AI match = mean interest overlap between upcoming attendees and the events they joined.
  let matchSum = 0, matchN = 0;
  for (const r of upRegs) {
    const e = events.find((x) => x.id === r.eventId);
    const u = s.users.find((x) => x.id === r.userId);
    if (!e || !u) continue;
    matchSum += matchScore(u, e).score; matchN++;
  }

  return {
    registrations: upRegs.length, regDelta, regSpark: dailyCounts(regs.map((r) => r.registeredAt), 14),
    checkinRate: todayApproved.length ? checkedIn / todayApproved.length : 0, checkedIn, expected: todayApproved.length, checkinSpark,
    budgetUse: planned ? spent / planned : 0, spent, planned, budgetSpark,
    satisfaction, responses: resp.length, aiMatch: matchN ? matchSum / matchN : 0, satSpark: perResp.slice(-14),
  };
}

/** Planned vs actual per expense category across events. */
export function ledger(s: Pick<DataState, 'expenses'>, events: CampusEvent[]) {
  const rows = EXPENSE_CATEGORIES.map((c) => ({ category: c as ExpenseCategory, planned: 0, actual: 0, estimated: 0 }));
  for (const e of events) {
    const plan = e.budgetPlan ?? {};
    for (const r of rows) r.planned += plan[r.category] ?? 0;
  }
  const ids = new Set(events.map((e) => e.id));
  for (const x of s.expenses) if (ids.has(x.eventId)) {
    const r = rows.find((y) => y.category === x.category);
    if (r) { r.actual += x.amount || 0; r.estimated += x.estimated || 0; }
  }
  const planned = rows.reduce((a, r) => a + r.planned, 0);
  const actual = rows.reduce((a, r) => a + r.actual, 0);
  return { rows, planned, actual, use: planned ? actual / planned : 0 };
}

/** Live room occupancy: the running session's headcount, else checked-in guests at a live event in the room. */
export function venueOccupancy(s: Pick<DataState, 'venues' | 'sessions' | 'events' | 'registrations'>, at = new Date()) {
  const today = todayYMD();
  const m = at.getHours() * 60 + at.getMinutes();
  return s.venues.filter((v) => !v.partner).map((v) => {
    const sess = s.sessions.filter((x) => x.venueId === v.id && x.date === today).sort((a, b) => a.startTime.localeCompare(b.startTime));
    const running = sess.find((x) => timeToMin(x.startTime) <= m && m <= timeToMin(x.endTime));
    const next = sess.find((x) => timeToMin(x.startTime) > m);
    const liveEvent = s.events.find((e) => e.venueId === v.id && e.date === today && e.status === 'published' && eventPhase(e, at) === 'live');
    const evCount = liveEvent ? s.registrations.filter((r) => r.eventId === liveEvent.id && r.checkedInAt).length : 0;
    const current = running ? running.attended : evCount;
    return { venue: v, current, capacity: v.capacity, rate: v.capacity ? current / v.capacity : 0, running, next, liveEvent };
  });
}

export function tierMix(regs: Registration[]) {
  return TICKET_TIERS.map((t) => ({ tier: t as TicketTier, count: regs.filter((r) => (r.tier ?? 'general') === t && activeReg(r)).length, revenue: regs.filter((r) => (r.tier ?? 'general') === t && r.status === 'approved').reduce((a, r) => a + (r.amount ?? 0), 0) }));
}

// ---------------------------------------------------------------- AI recommendations (deterministic scoring)
export interface Match { score: number; reasons: string[] }

export function matchScore(u: Pick<User, 'interests' | 'id'>, e: CampusEvent, ctx?: { history?: CampusEvent[]; fill?: number; peers?: number; interests?: Interest[] }): Match {
  const interests = ctx?.interests ?? u.interests ?? [];
  const tags = e.tags ?? [];
  const overlap = tags.filter((t) => interests.includes(t));
  const reasons: string[] = overlap.map((t) => `Matches ${t}`);
  let score = 52 + (interests.length ? (overlap.length / Math.max(1, Math.min(interests.length, tags.length || 1))) * 34 : 12);
  const sameCat = ctx?.history?.filter((h) => h.category === e.category).length ?? 0;
  if (sameCat) { score += Math.min(8, sameCat * 4); reasons.push(`You attended ${sameCat} ${e.category}${sameCat > 1 ? 's' : ''}`); }
  if ((ctx?.fill ?? 0) >= 0.7) { score += 3; reasons.push(`Trending · ${Math.round((ctx!.fill!) * 100)}% booked`); }
  if ((ctx?.peers ?? 0) > 0) { score += Math.min(4, ctx!.peers!); reasons.push(`${ctx!.peers} from your network`); }
  if ((e.vipSeats ?? 0) > 0 && interests.includes('Executive')) reasons.push('VIP lounge access');
  if (!overlap.length && !sameCat) reasons.push('Broaden your circle');
  return { score: Math.max(41, Math.min(98, Math.round(score))), reasons: reasons.slice(0, 3) };
}

export function recommendFor(s: Pick<DataState, 'events' | 'registrations' | 'users'>, user: User, interests?: Interest[]) {
  const mine = s.registrations.filter((r) => r.userId === user.id && r.status !== 'cancelled' && r.status !== 'rejected');
  const joined = new Set(mine.map((r) => r.eventId));
  const history = mine.filter((r) => r.checkedInAt).map((r) => s.events.find((e) => e.id === r.eventId)).filter(Boolean) as CampusEvent[];
  return s.events
    .filter((e) => e.status === 'published' && isUpcoming(e) && !joined.has(e.id))
    .map((e) => {
      const st = eventStats(s, e);
      const peers = s.registrations.filter((r) => r.eventId === e.id && activeReg(r) && s.users.find((u) => u.id === r.userId)?.department === user.department && r.userId !== user.id).length;
      return { event: e, ...matchScore(user, e, { history, fill: st.fill, peers, interests }), stats: st };
    })
    .sort((a, b) => b.score - a.score || sortByDate(a.event, b.event));
}

/** Operational insights for organizers — the "AI recommendations" tile. */
export interface Insight { id: string; title: string; detail: string; tone: 'champagne' | 'forest' | 'danger' | 'sage'; to?: string; score: number }

export function opsInsights(s: Pick<DataState, 'registrations' | 'expenses' | 'sessions' | 'venues'>, events: CampusEvent[], base: string): Insight[] {
  const out: Insight[] = [];
  for (const e of events.filter((x) => x.status === 'published' && isUpcoming(x))) {
    const st = eventStats(s, e);
    if (st.fill >= 0.85) out.push({ id: `cap-${e.id}`, title: `Open a waitlist for ${short(e.title)}`, detail: `${Math.round(st.fill * 100)}% of ${e.maxParticipants} seats taken — demand is outpacing capacity.`, tone: 'champagne', to: `${base}/attendees?event=${e.id}`, score: 90 + st.fill * 5 });
    if (st.pending >= 3) out.push({ id: `pend-${e.id}`, title: `${st.pending} approvals waiting`, detail: `${short(e.title)} has pending requests. Bulk-approve from the attendee table.`, tone: 'forest', to: `${base}/attendees?event=${e.id}&f=pending`, score: 80 + st.pending });
    const spent = s.expenses.filter((x) => x.eventId === e.id).reduce((a, x) => a + x.amount, 0);
    if (e.budget && spent / e.budget >= 0.85) out.push({ id: `bud-${e.id}`, title: `Rebalance ${short(e.title)} budget`, detail: `${Math.round((spent / e.budget) * 100)}% spent (${money(spent, { compact: true })} of ${money(e.budget, { compact: true })}). Review Speakers and AV lines.`, tone: 'danger', to: `${base}/budget?event=${e.id}`, score: 88 + spent / e.budget });
    if (st.fill < 0.45 && e.date > todayYMD()) out.push({ id: `low-${e.id}`, title: `Boost reach for ${short(e.title)}`, detail: `Only ${Math.round(st.fill * 100)}% booked. Target attendees interested in ${(e.tags ?? ['Design']).join(' & ')}.`, tone: 'sage', to: `${base}/analytics?event=${e.id}`, score: 60 - st.fill * 10 });
  }
  const hot = [...s.sessions].filter((x) => x.capacity && x.attended / x.capacity >= 0.9).sort((a, b) => b.attended / b.capacity - a.attended / a.capacity)[0];
  if (hot) out.push({ id: `sess-${hot.id}`, title: `Overflow room for “${short(hot.title, 28)}”`, detail: `${hot.attended}/${hot.capacity} in ${s.venues.find((v) => v.id === hot.venueId)?.name ?? 'the room'}. Stream to the Courtyard Atrium.`, tone: 'champagne', to: `${base}/schedule`, score: 95 });
  return out.sort((a, b) => b.score - a.score);
}

const short = (t: string, n = 26) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Sessions that collide with a proposed slot in the same room (or same track). */
export function sessionConflicts(sessions: Session[], slot: Pick<Session, 'date' | 'startTime' | 'endTime' | 'venueId' | 'track' | 'eventId'> & { id?: string }) {
  const a = timeToMin(slot.startTime), b = timeToMin(slot.endTime);
  return sessions.filter((x) => x.id !== slot.id && x.date === slot.date && (x.venueId === slot.venueId || (x.eventId === slot.eventId && x.track === slot.track)) && a < timeToMin(x.endTime) && timeToMin(x.startTime) < b);
}
