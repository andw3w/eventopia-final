/**
 * The in-memory domain, powered by the app's own store (bundled from `src/store`).
 *
 * Reads (`/public/data`, `/workspace`, guest links) are views over this state, scoped exactly like the
 * contract describes. Writes are store actions executed here and persisted by `actions.ts`.
 */
import { DATA_KEYS, useData } from './generated/engine.mjs';
import { sha256Hex } from './crypto';
import type { Persistence, Row, Upsert } from './store/types';

export { DATA_KEYS };

export type StaffUser = Row & {
  id: string;
  email: string;
  role: 'admin' | 'organizer' | 'participant';
  status: 'active' | 'suspended';
};

const activitiesCap = 300;
const notificationsCap = 400;
const inboxMessagesCap = 500;
const outboxCap = 500;

export const state = () => useData.getState();

/** A record's stable storage key. Every collection uses `id`; certificate templates use `eventId`. */
export const keyOf = (row: Row): string => String(row.id ?? row.eventId ?? 'platform');

const byNewest = (a: Row, b: Row) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''));

/** Replaces the whole in-memory snapshot from persisted records. */
export function hydrateSnapshot(records: Upsert[]): void {
  const snapshot: Record<string, Row[]> = Object.fromEntries(DATA_KEYS.map((key) => [key, []]));
  for (const record of records) {
    (snapshot[record.collection] ??= []).push(record.data);
  }
  for (const key of ['activities', 'notifications', 'inboxMessages', 'outbox']) snapshot[key]?.sort(byNewest);
  snapshot.activities = snapshot.activities.slice(0, activitiesCap);
  snapshot.notifications = snapshot.notifications.slice(0, notificationsCap);
  snapshot.inboxMessages = snapshot.inboxMessages.slice(0, inboxMessagesCap);
  snapshot.outbox = snapshot.outbox.slice(0, outboxCap);
  state().hydrate(snapshot);
}

export async function reload(store: Persistence): Promise<void> {
  hydrateSnapshot(await store.loadRecords());
}

/** Inserts or replaces one row in the live snapshot (used by auth flows, which do not go through actions). */
export function putRow(collection: string, row: Row): void {
  useData.setState((current) => {
    const list = (current[collection] as Row[] | undefined) ?? [];
    const key = keyOf(row);
    return { [collection]: [row, ...list.filter((existing) => keyOf(existing) !== key)] };
  });
}

export function touchUser(id: string): Row | null {
  const user = state().users.find((candidate: Row) => candidate.id === id);
  if (!user) return null;
  const updated = { ...user, lastActiveAt: new Date().toISOString() };
  putRow('users', updated);
  return updated;
}

/* ------------------------------------------------------------------ scoped reads */

/** Published events with their venues, sessions and the public platform copy. No personal data. */
export function publicData() {
  const current = state();
  const published = current.events.filter((event: Row) => event.status === 'published');
  const eventIds = new Set(published.map((event: Row) => event.id));
  const venueIds = new Set(published.map((event: Row) => event.venueId));

  // Seats left must be honest on the public pages, but guest rows must never leave the server. Send
  // counts only, keyed by event, and let the browser derive "slots left" exactly like the workspace does.
  const availability = new Map<string, { taken: number; confirmed: number; attended: number; vipTaken: number }>();
  for (const reg of current.registrations as Row[]) {
    const eventId = String(reg.eventId ?? '');
    if (!eventIds.has(eventId)) continue;
    const counts = availability.get(eventId) ?? { taken: 0, confirmed: 0, attended: 0, vipTaken: 0 };
    if (reg.status === 'pending' || reg.status === 'approved') {
      counts.taken += 1;
      if (reg.tier === 'vip') counts.vipTaken += 1;
    }
    if (reg.status === 'approved' && (reg.rsvp === undefined || reg.rsvp === 'accepted')) counts.confirmed += 1;
    if (reg.checkedInAt) counts.attended += 1;
    availability.set(eventId, counts);
  }

  return {
    events: published.map((event: Row) => ({
      ...event,
      availability: availability.get(String(event.id)) ?? { taken: 0, confirmed: 0, attended: 0, vipTaken: 0 },
    })),
    venues: current.venues.filter((venue: Row) => venueIds.has(venue.id)),
    sessions: current.sessions.filter((session: Row) => eventIds.has(session.eventId)),
    platform: current.platform,
  };
}

const newest = (list: Row[], count: number) => [...list].sort(byNewest).slice(0, count);

/** Admins see the whole platform; an organizer sees their own events and everything under them. */
export function workspaceFor(user: StaffUser) {
  const current = state();
  if (user.role === 'admin') {
    return {
      ...Object.fromEntries(DATA_KEYS.map((key) => [key, current[key]])),
      activities: newest(current.activities, 100),
    };
  }

  const events = current.events.filter((event: Row) => event.organizerId === user.id);
  const eventIds = new Set(events.map((event: Row) => event.id));
  const mine = (row: Row) => eventIds.has(row.eventId);
  const registrations = current.registrations.filter(mine);
  const guestIds = new Set(registrations.map((registration: Row) => registration.userId));

  return {
    users: current.users.filter((candidate: Row) => candidate.id === user.id || guestIds.has(candidate.id)),
    events,
    venues: current.venues,
    sessions: current.sessions.filter(mine),
    registrations,
    reservations: current.reservations.filter((reservation: Row) =>
      reservation.requestedBy === user.id || (reservation.eventId && eventIds.has(reservation.eventId)),
    ),
    expenses: current.expenses.filter(mine),
    team: current.team,
    tasks: current.tasks.filter(mine),
    evaluationForms: current.evaluationForms.filter(mine),
    evaluationResponses: current.evaluationResponses.filter(mine),
    certificateTemplates: current.certificateTemplates.filter(mine),
    notifications: current.notifications.filter((notification: Row) => notification.userId === user.id),
    inboxMessages: newest(current.inboxMessages.filter((message: Row) => message.organizerId === user.id), 200),
    activities: newest(current.activities.filter((activity: Row) => activity.actorId === user.id), 100),
    invitations: current.invitations.filter(mine),
    outbox: current.outbox.filter((message: Row) => message.eventId && eventIds.has(message.eventId)),
    tables: current.tables.filter(mine),
    reports: current.reports.filter(mine),
    announcements: current.announcements.filter((announcement: Row) => announcement.status === 'sent'),
    templates: current.templates,
    tickets: current.tickets.filter((ticket: Row) => ticket.email === user.email),
    platform: current.platform,
  };
}

/** Lightweight, private payload for live organizer notifications and guest inbox polling. */
export function inboxFor(user: StaffUser) {
  const current = state();
  return {
    notifications: current.notifications.filter((notification: Row) => notification.userId === user.id),
    inboxMessages: newest(current.inboxMessages.filter((message: Row) => message.organizerId === user.id), 200),
  };
}

/** One invitation's private slice, for whoever holds the token. */
export function guestSlice(token: string) {
  const current = state();
  const invitation = current.invitations.find((candidate: Row) => candidate.tokenHash && candidate.tokenHash === sha256Hex(token));
  if (!invitation) return {};

  const registration = current.registrations.find((candidate: Row) => candidate.id === invitation.registrationId);
  const event = current.events.find((candidate: Row) => candidate.id === invitation.eventId);
  const ofEvent = (key: string) => current[key].filter((row: Row) => row.eventId === invitation.eventId);

  return {
    invitations: [invitation],
    registrations: registration ? [registration] : [],
    users: current.users.filter((candidate: Row) => candidate.id === invitation.guestId),
    events: event ? [event] : [],
    venues: event ? current.venues.filter((venue: Row) => venue.id === event.venueId) : [],
    sessions: ofEvent('sessions'),
    tables: registration?.tableId ? current.tables.filter((table: Row) => table.id === registration.tableId) : [],
    evaluationForms: ofEvent('evaluationForms').filter((form: Row) => form.published),
    evaluationResponses: current.evaluationResponses.filter((response: Row) => response.eventId === invitation.eventId && response.userId === invitation.guestId),
    certificateTemplates: ofEvent('certificateTemplates'),
    platform: current.platform,
  };
}

/** Application status lookup by reference + email. Returns the same scoped shape, or empty collections on a miss. */
export function statusSlice(reference = '', email = '') {
  const current = state();
  const registration = current.registrations.find(
    (candidate: Row) => String(candidate.reference ?? '').toUpperCase() === String(reference).trim().toUpperCase(),
  );
  const guest = registration && current.users.find((candidate: Row) => candidate.id === registration.userId);
  if (!registration || !guest || String(guest.email).toLowerCase() !== String(email).trim().toLowerCase()) return {};
  return {
    registrations: [registration],
    users: [guest],
    invitations: current.invitations.filter((invitation: Row) => invitation.registrationId === registration.id),
  };
}
