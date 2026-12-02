import type { CampusEvent, EventCategory, Invitation, Registration, Session, TicketTier, Venue } from '@/types';
import { TIER_LABEL } from '@/types';
import { eventPhase, eventStats, registrationOpen, sortByDate } from '@/lib/selectors';
import { todayYMD } from '@/lib/utils';

/**
 * Public-site helpers. Everything here works on event-level data only: nothing derived from an
 * applicant (names, emails, answers) may leave this module, so pre-rendered HTML and JSON-LD can
 * never leak guest information.
 */

export const SITE_URL = 'https://eventopia.app';

/** Events the public may see: published or cancelled (cancelled stay reachable so old links explain themselves). */
export const isPublicEvent = (e: CampusEvent) => e.status === 'published' || e.status === 'cancelled';

export const findPublicEvent = (events: CampusEvent[], slugOrId: string | undefined) =>
  slugOrId ? events.find((e) => isPublicEvent(e) && (e.slug === slugOrId || e.id === slugOrId)) : undefined;

/* ------------------------------------------------------------------ filters (URL-synced on /events) */
export type PassFilter = '' | 'free' | 'paid' | 'vip';
export type WhenFilter = 'upcoming' | 'past';
export interface EventFilters { q: string; format: EventCategory | ''; month: string; pass: PassFilter; open: boolean; when: WhenFilter }

export const EMPTY_FILTERS: EventFilters = { q: '', format: '', month: '', pass: '', open: false, when: 'upcoming' };

export function readFilters(sp: URLSearchParams): EventFilters {
  const pass = sp.get('pass');
  return {
    q: sp.get('q') ?? '',
    format: (sp.get('format') ?? '') as EventFilters['format'],
    month: /^\d{4}-\d{2}$/.test(sp.get('month') ?? '') ? sp.get('month')! : '',
    pass: pass === 'free' || pass === 'paid' || pass === 'vip' ? pass : '',
    open: sp.get('open') === '1',
    when: sp.get('when') === 'past' ? 'past' : 'upcoming',
  };
}

export function writeFilters(f: EventFilters): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.q.trim()) sp.set('q', f.q.trim());
  if (f.format) sp.set('format', f.format);
  if (f.month) sp.set('month', f.month);
  if (f.pass) sp.set('pass', f.pass);
  if (f.open) sp.set('open', '1');
  if (f.when === 'past') sp.set('when', 'past');
  return sp;
}

export const activeFilterCount = (f: EventFilters) => [f.q.trim(), f.format, f.month, f.pass, f.open ? '1' : '', f.when === 'past' ? '1' : ''].filter(Boolean).length;

const lowestPrice = (e: CampusEvent) => Math.min(...(['general', 'vip'] as TicketTier[]).filter((t) => t === 'general' || (e.vipSeats ?? 0) > 0).map((t) => e.prices?.[t] ?? 0));

export function filterEvents(events: CampusEvent[], regs: Pick<Registration, 'eventId' | 'status' | 'tier'>[], f: EventFilters) {
  const today = todayYMD();
  const q = f.q.trim().toLowerCase();
  const list = events.filter((e) => {
    if (!isPublicEvent(e)) return false;
    const past = e.date < today || eventPhase(e) === 'completed';
    if (f.when === 'upcoming' ? past : !past) return false;
    if (f.format && e.category !== f.format) return false;
    if (f.month && !e.date.startsWith(f.month)) return false;
    if (f.pass === 'free' && lowestPrice(e) > 0) return false;
    if (f.pass === 'paid' && lowestPrice(e) === 0) return false;
    if (f.pass === 'vip' && !((e.vipSeats ?? 0) > 0)) return false;
    if (f.open && !registrationOpen(e, { registrations: regs as Registration[] }).open) return false;
    if (q && !`${e.title} ${e.tagline ?? ''} ${e.category} ${e.organizerName} ${(e.tags ?? []).join(' ')}`.toLowerCase().includes(q)) return false;
    return true;
  });
  list.sort(sortByDate);
  if (f.when === 'past') list.reverse();
  return list;
}

/** Months (YYYY-MM) that have at least one public event in the chosen time window — keeps the month filter honest. */
export function monthsWithEvents(events: CampusEvent[], when: WhenFilter) {
  const today = todayYMD();
  return [...new Set(events.filter((e) => isPublicEvent(e) && (when === 'past' ? e.date < today : e.date >= today)).map((e) => e.date.slice(0, 7)))].sort();
}

export function similarEvents(events: CampusEvent[], e: CampusEvent, n = 3) {
  const today = todayYMD();
  return events
    .filter((x) => x.id !== e.id && x.status === 'published' && x.date >= today)
    .map((x) => ({ x, s: (x.category === e.category ? 3 : 0) + (x.tags ?? []).filter((t) => e.tags?.includes(t)).length }))
    .sort((a, b) => b.s - a.s || sortByDate(a.x, b.x))
    .slice(0, n)
    .map((o) => o.x);
}

/** Price label for a tier ("Free", "₱2,600", "Complimentary"). */
export function tierPrice(e: CampusEvent, t: TicketTier, money: (n: number) => string) {
  if (t === 'speaker') return 'Complimentary';
  const p = e.prices?.[t] ?? 0;
  return p === 0 ? 'Free' : money(p);
}

/* ------------------------------------------------------------------ calendar file */
export function eventIcs(e: CampusEvent, venue?: Venue, origin = SITE_URL) {
  const dt = (t: string) => `${e.date.replace(/-/g, '')}T${t.replace(':', '')}00`;
  const esc = (s: string) => s.replace(/[,;\\]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eventopia//Events//EN', 'BEGIN:VEVENT',
    `UID:${e.id}@eventopia.app`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    `DTSTART:${dt(e.startTime)}`, `DTEND:${dt(e.endTime)}`, `SUMMARY:${esc(e.title)}`,
    `LOCATION:${esc(venue ? `${venue.name}, ${venue.building}` : 'To be announced')}`,
    `DESCRIPTION:${esc(`${e.tagline ?? e.description.slice(0, 200)}\n${origin}/events/${e.slug}`)}`,
    `URL:${origin}/events/${e.slug}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}

/* ------------------------------------------------------------------ structured data (schema.org/Event) */
export function eventJsonLd(e: CampusEvent, venue: Venue | undefined, regs: Pick<Registration, 'eventId' | 'status' | 'tier'>[], origin = SITE_URL) {
  const url = `${origin}/events/${e.slug}`;
  const st = eventStats({ registrations: regs as Registration[] }, e);
  const open = registrationOpen(e, { registrations: regs as Registration[] }).open;
  const tiers: TicketTier[] = ['general', ...((e.vipSeats ?? 0) > 0 ? (['vip'] as TicketTier[]) : [])];
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    description: (e.tagline ? `${e.tagline}. ` : '') + e.description.slice(0, 300),
    startDate: `${e.date}T${e.startTime}`,
    endDate: `${e.date}T${e.endTime}`,
    eventStatus: e.status === 'cancelled' ? 'https://schema.org/EventCancelled' : 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: venue?.name ?? 'To be announced', address: venue?.building ?? '' },
    organizer: { '@type': 'Organization', name: e.organizerName, url: origin },
    url,
    maximumAttendeeCapacity: e.maxParticipants,
    offers: tiers.map((t) => ({
      '@type': 'Offer', name: TIER_LABEL[t], price: e.prices?.[t] ?? 0, priceCurrency: 'PHP', url: `${url}/apply`,
      availability: e.status === 'cancelled' || !open || st.slotsLeft === 0 ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
      validThrough: `${e.registrationDeadline}T23:59`,
    })),
  };
}

/** Public programme (session titles/speakers are promotional information, safe to show). */
export const programmeFor = (sessions: Session[], e: CampusEvent) =>
  sessions.filter((s) => s.eventId === e.id).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));

/* ------------------------------------------------------------------ application status (public view) */
export type PublicStatus = 'under_review' | 'approved' | 'rejected' | 'withdrawn' | 'invited' | 'accepted' | 'declined' | 'expired' | 'revoked' | 'checked_in';

export interface StatusView {
  reference: string;
  status: PublicStatus;
  eventId: string;
  firstName: string;
  tier?: TicketTier;
  submittedAt: string;
  decidedAt?: string;
  invitation?: Pick<Invitation, 'issuedAt' | 'expiresAt' | 'respondedAt' | 'response' | 'revokedAt'>;
  checkedInAt?: string;
  registrationId: string;
}

export function statusOf(reg: Registration, inv: Invitation | undefined): PublicStatus {
  if (reg.checkedInAt) return 'checked_in';
  if (reg.status === 'pending') return 'under_review';
  if (reg.status === 'rejected') return 'rejected';
  if (inv?.revokedAt) return 'revoked';
  if (reg.rsvp === 'declined' || inv?.response === 'declined') return 'declined';
  if (reg.status === 'cancelled') return 'withdrawn';
  if (!inv) return 'approved';
  if (inv.response === 'accepted') return 'accepted';
  if (inv.response === 'declined') return 'declined';
  if (new Date(inv.expiresAt).getTime() < Date.now()) return 'expired';
  return 'invited';
}

/* Attempt limiter for /status: 5 lookups per rolling minute, per tab (memory only — the server must
   enforce its own rate limit). */
const LIMIT = 5;
const WINDOW_MS = 60_000;
let attempts: number[] = [];
const readAttempts = (): number[] => (attempts = attempts.filter((t) => Date.now() - t < WINDOW_MS));

/** Seconds until another lookup is allowed (0 = allowed now). */
export function lookupCooldown(): number {
  const a = readAttempts();
  return a.length < LIMIT ? 0 : Math.ceil((WINDOW_MS - (Date.now() - a[0])) / 1000);
}

export function recordLookup() {
  const a = readAttempts(); a.push(Date.now());
  attempts = a.slice(-LIMIT);
}

export const normalizeReference = (s: string) => {
  const c = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.startsWith('EVT') ? `EVT-${c.slice(3)}` : `EVT-${c}`;
};

/**
 * Look up an application by reference + email. Both must match: a reference alone reveals nothing,
 * and callers show the same neutral message for "no such reference" and "wrong email".
 */
export function lookupApplication(
  s: { registrations: Registration[]; users: { id: string; email: string; name: string; role: string }[]; invitations: Invitation[] },
  reference: string, email: string,
): StatusView | null {
  const ref = normalizeReference(reference);
  const reg = s.registrations.find((r) => r.reference === ref);
  if (!reg) return null;
  const guest = s.users.find((u) => u.id === reg.userId);
  if (!guest || guest.email.trim().toLowerCase() !== email.trim().toLowerCase()) return null;
  const inv = s.invitations.filter((i) => i.registrationId === reg.id).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))[0];
  return {
    reference: reg.reference, status: statusOf(reg, inv), eventId: reg.eventId, firstName: guest.name.split(' ')[0],
    tier: reg.tier, submittedAt: reg.registeredAt, decidedAt: reg.decidedAt, checkedInAt: reg.checkedInAt, registrationId: reg.id,
    invitation: inv ? { issuedAt: inv.issuedAt, expiresAt: inv.expiresAt, respondedAt: inv.respondedAt, response: inv.response, revokedAt: inv.revokedAt } : undefined,
  };
}
