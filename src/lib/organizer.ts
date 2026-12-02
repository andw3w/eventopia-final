import { useMemo } from 'react';
import type { CampusEvent, Registration } from '@/types';
import type { DataState } from '@/store/data';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { eventPhase, isUpcoming } from '@/lib/selectors';
import { ledger } from '@/lib/studio';

/** Events the signed-in staff member manages (organizers: their own; admins: all). Newest-relevant first. */
export function useMyEvents() {
  const me = useCurrentUser();
  const events = useData((s) => s.events);
  return useMemo(() => (me?.role === 'admin' ? events : events.filter((e) => e.organizerId === me?.id))
    .slice().sort((a, b) => a.date.localeCompare(b.date)), [events, me?.id, me?.role]);
}

/** Default event for per-event tools: the next upcoming event, else the most recent one. */
export function defaultEventId(events: CampusEvent[], prefer?: (e: CampusEvent) => boolean) {
  const up = events.filter((e) => e.status !== 'cancelled' && isUpcoming(e));
  return (prefer ? up.find(prefer) : undefined)?.id ?? up[0]?.id ?? events[events.length - 1]?.id ?? '';
}

export const rsvpOf = (r: Registration) => (r.status === 'pending' ? 'pending' : r.rsvp === 'declined' ? 'declined' : r.status !== 'approved' ? 'other' : r.rsvp === 'invited' ? 'invited' : 'accepted');

export interface Recommendation { id: string; tone: 'danger' | 'champagne' | 'sage'; title: string; detail: string; to: string; cta: string }

/**
 * The workspace assistant's concerns & reminders — computed locally from the organizer's own data
 * (no AI service involved). Ordered by urgency.
 */
export function recommendations(s: Pick<DataState, 'registrations' | 'invitations' | 'tables' | 'expenses' | 'evaluationForms' | 'sessions'>, events: CampusEvent[]): Recommendation[] {
  const out: (Recommendation & { score: number })[] = [];
  const now = Date.now();
  for (const e of events) {
    if (e.status === 'cancelled') continue;
    const regs = s.registrations.filter((r) => r.eventId === e.id);
    const phase = eventPhase(e);
    const days = (new Date(`${e.date}T${e.startTime}:00`).getTime() - now) / 86400_000;
    const upcoming = phase === 'upcoming' || phase === 'today' || phase === 'live';
    if (e.status === 'draft' && days > 0 && days < 75) out.push({ id: `draft-${e.id}`, tone: 'champagne', title: `“${e.title}” is still a draft`, detail: `It’s ${Math.round(days)} days away. Publish it so guests can apply.`, to: `/organizer/events/${e.id}`, cta: 'Review & publish', score: 60 - days / 3 });
    if (!upcoming || e.status !== 'published') {
      if (phase === 'completed' && days > -30 && !s.evaluationForms.some((f) => f.eventId === e.id && f.published) && regs.some((r) => r.checkedInAt))
        out.push({ id: `eval-${e.id}`, tone: 'sage', title: `Ask guests about “${e.title}”`, detail: 'No feedback form is open yet — certificates may depend on it.', to: '/organizer/evaluations', cta: 'Create form', score: 30 });
      continue;
    }
    const pending = regs.filter((r) => r.status === 'pending');
    const stale = pending.filter((r) => now - new Date(r.registeredAt).getTime() > 2 * 86400_000);
    if (pending.length) out.push({ id: `apps-${e.id}`, tone: stale.length ? 'danger' : 'champagne', title: `${pending.length} application${pending.length > 1 ? 's' : ''} waiting — ${e.title}`, detail: stale.length ? `${stale.length} have waited more than 2 days.` : 'Approving sends each guest a private RSVP link.', to: `/organizer/applications?event=${e.id}`, cta: 'Review', score: 80 + stale.length * 2 - days });
    const invited = regs.filter((r) => r.status === 'approved' && r.rsvp === 'invited');
    const soonExpiring = invited.filter((r) => { const inv = s.invitations.find((i) => i.registrationId === r.id); return inv && new Date(inv.expiresAt).getTime() - now < 2 * 86400_000; });
    if (invited.length >= 3 || soonExpiring.length) out.push({ id: `rsvp-${e.id}`, tone: soonExpiring.length ? 'danger' : 'sage', title: `${invited.length} guests haven’t replied — ${e.title}`, detail: soonExpiring.length ? `${soonExpiring.length} invitation${soonExpiring.length > 1 ? 's expire' : ' expires'} within 48 hours. Send a gentle reminder.` : 'A reminder usually lifts the reply rate.', to: `/organizer/invitations?event=${e.id}&status=invited`, cta: 'Send reminders', score: 70 - days + soonExpiring.length * 3 });
    const tables = s.tables.filter((t) => t.eventId === e.id);
    const confirmed = regs.filter((r) => r.status === 'approved' && (r.rsvp === undefined || r.rsvp === 'accepted'));
    const unseated = confirmed.filter((r) => !r.tableId);
    if (tables.length && unseated.length && days < 14) out.push({ id: `seat-${e.id}`, tone: days < 3 ? 'danger' : 'champagne', title: `${unseated.length} confirmed guests without a table`, detail: `${e.title} · ${Math.round(days) <= 0 ? 'today' : Math.round(days) === 1 ? 'tomorrow' : `in ${Math.round(days)} days`}. Auto-seat can place them in one click.`, to: `/organizer/seating?event=${e.id}`, cta: 'Open seating', score: 65 - days });
    const led = ledger(s, [e]);
    if (led.planned > 0 && led.actual > led.planned) out.push({ id: `budget-${e.id}`, tone: 'danger', title: `${e.title} is over budget`, detail: `Spent ${Math.round((led.actual / led.planned - 1) * 100)}% more than planned.`, to: '/organizer/budget', cta: 'Open budget', score: 55 });
    if (!s.sessions.some((x) => x.eventId === e.id) && days < 21) out.push({ id: `sched-${e.id}`, tone: 'sage', title: `Add a programme for ${e.title}`, detail: 'Guests see the schedule on their event page.', to: '/organizer/schedule', cta: 'Add sessions', score: 25 - days });
  }
  return out.sort((a, b) => b.score - a.score).map(({ score: _s, ...r }) => r);
}
