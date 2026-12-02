/**
 * Guest workflow + seating + platform administration actions (store v6).
 *
 *   publish → (apply → approve) | direct invite → invitation with a private RSVP link →
 *   guest confirms (registration) or declines → pass, schedule, table, check-in → feedback, certificate
 *
 * RSVP links carry a 256-bit random token; only its SHA-256 is stored (Invitation.tokenHash). Re-issuing
 * a link rotates the token, so older links stop working. Each action is applied in memory and forwarded
 * to the backend (see store/sync.ts), which owns tokens, expiry and email delivery.
 */
import { isCompleted } from '@/lib/selectors';
import type {
  Activity, Announcement, CampusEvent, ContactMessage, ContentReport, Invitation, MessageTemplate, NotificationType, OutboxMessage, PlatformSettings,
  Registration, SeatTable, SupportTicket, TicketTier, User, AdminLevel,
} from '@/types';
import type { DataSnapshot } from '@/types';
import { invitationMail, makeInvitation } from '@/lib/invitations';
import { defaultPlatform } from '@/lib/platform';
import { DEFAULT_TEMPLATES, renderTemplate, absLink } from '@/lib/mail';
import { invitationExpiry } from '@/lib/invitations';
import { SHAPES, clampSeats, nextName, normRotation } from '@/lib/seating';
import { randomToken, referenceCode } from '@/lib/crypto';
import { sha256HexSync } from '@/lib/sha256';
import { cleanDietary, dietarySummary, type DietaryDraft } from '@/lib/dietary';
import { cleanBranding } from '@/lib/branding';
import { fmtDate, ticketCode, uid } from '@/lib/utils';

export type InviteError = 'invalid' | 'revoked' | 'expired' | 'cancelled' | 'past';
export interface InvitationView { invitation: Invitation; registration: Registration; event: CampusEvent; guest: User; table?: SeatTable }
export type InviteLookup = ({ ok: true } & InvitationView) | { ok: false; error: InviteError; event?: CampusEvent };

export interface WorkflowActions {
  /** Send (or re-send, rotating the token) an invitation for an approved registration. */
  issueInvitation: (regId: string, actorId: string, kind?: 'invitation' | 'reminder' | 'link_resent') => { ok: boolean; reason?: string; link?: string };
  /** Organizer invites people directly (invite-only events, or any event). */
  inviteGuests: (eventId: string, guests: { name: string; email: string; tier?: TicketTier }[], actorId: string) => {
    sent: number;
    skipped: { email: string; reason: string }[];
    created: { email: string; guestId: string; registrationId: string; invitationId: string; link: string }[];
  };
  revokeInvitation: (invId: string, actorId: string) => void;
  /** Guest side — token lookups never throw and never reveal whether an email exists. */
  lookupInvitation: (token: string, markOpened?: boolean) => InviteLookup;
  /** The guest's reply. Accepting can carry their food preferences. */
  respondInvitation: (token: string, response: 'accepted' | 'declined', dietary?: DietaryDraft) => InviteLookup;
  /** A confirmed guest changes their food preferences (from the RSVP page, with their private token). */
  updateDietary: (token: string, dietary: DietaryDraft | null) => { ok: boolean; error?: InviteError };
  /** Public event-page contact form; the server persists the message and notifies the event organizer. */
  contactHost: (eventId: string, senderName: string, senderEmail: string, message: string) => { id: string };
  markInboxMessageRead: (messageId: string, actorId: string) => void;
  requestAccessLink: (email: string, reference: string) => { sent: boolean };
  // seating
  addTable: (eventId: string, t?: Partial<SeatTable>) => string;
  /** A whole layout (e.g. a preset) in one change (one request). All or nothing: throws on an invalid item. Returns the new ids. */
  addTablesBatch: (eventId: string, items: Partial<SeatTable>[]) => string[];
  updateTable: (id: string, patch: Partial<SeatTable>) => void;
  deleteTable: (id: string) => void;
  assignTable: (regId: string, tableId: string | null) => { ok: boolean; reason?: string };
  autoSeat: (eventId: string, actorId: string) => number;
  clearSeating: (eventId: string, actorId: string) => void;
  // platform admin
  reportEvent: (eventId: string, reason: ContentReport['reason'], details: string, email?: string) => void;
  handleReport: (id: string, status: ContentReport['status'], resolution: string | undefined, actorId: string) => void;
  adminSetEventStatus: (eventId: string, status: CampusEvent['status'], reason: string, actorId: string) => void;
  setUserStatus: (userId: string, status: User['status'], reason: string | undefined, actorId: string) => void;
  reviewOrganizer: (userId: string, review: NonNullable<User['review']>, actorId: string) => void;
  setAdminLevel: (userId: string, level: AdminLevel, actorId: string) => void;
  saveAnnouncement: (a: Omit<Announcement, 'id' | 'createdAt' | 'createdBy'> & { id?: string }, actorId: string) => string;
  sendAnnouncement: (id: string, actorId: string) => number;
  deleteAnnouncement: (id: string, actorId: string) => void;
  saveTemplate: (t: MessageTemplate, actorId: string) => void;
  resetTemplate: (id: string, actorId: string) => void;
  replyTicket: (id: string, body: string, actorId: string) => void;
  setTicketStatus: (id: string, status: SupportTicket['status'], actorId: string) => void;
  updatePlatform: (patch: Partial<PlatformSettings>, actorId: string) => void;
}

type St = DataSnapshot & WorkflowActions;
interface Ctx {
  set: (fn: (s: St) => Partial<St>) => void;
  get: () => St;
  notify: (userId: string, type: NotificationType, title: string, message: string, link?: string) => void;
  log: (actorId: string, type: Activity['type'], message: string) => void;
  sendMail: (m: Omit<OutboxMessage, 'id' | 'createdAt'>) => OutboxMessage;
  activeCount: (eventId: string) => number;
}

const now = () => new Date().toISOString();
export const isConfirmed = (r: Registration) => r.status === 'approved' && (r.rsvp === undefined || r.rsvp === 'accepted');
const eventStartISO = (e: CampusEvent) => new Date(`${e.date}T${e.startTime}:00`).toISOString();

export function createWorkflowActions({ set, get, notify, log, sendMail, activeCount }: Ctx): WorkflowActions {
  const ev = (id: string) => get().events.find((e) => e.id === id);
  const usr = (id: string) => get().users.find((u) => u.id === id);
  const venueName = (e: CampusEvent) => get().venues.find((v) => v.id === e.venueId)?.name;
  const patchReg = (id: string, p: Partial<Registration>) => set((s) => ({ registrations: s.registrations.map((r) => (r.id === id ? { ...r, ...p } : r)) }));
  const patchInv = (id: string, p: Partial<Invitation>) => set((s) => ({ invitations: s.invitations.map((i) => (i.id === id ? { ...i, ...p } : i)) }));

  const lookup = (token: string): InviteLookup => {
    const t = token.trim();
    if (!/^[A-Za-z0-9_-]{20,}$/.test(t)) return { ok: false, error: 'invalid' };
    const hash = sha256HexSync(t);
    const inv = get().invitations.find((i) => i.tokenHash === hash);
    if (!inv) return { ok: false, error: 'invalid' };
    const event = ev(inv.eventId);
    const registration = get().registrations.find((r) => r.id === inv.registrationId);
    const guest = usr(inv.guestId);
    if (!event || !registration || !guest) return { ok: false, error: 'invalid' };
    if (inv.revokedAt) return { ok: false, error: 'revoked', event };
    if (event.status === 'cancelled') return { ok: false, error: 'cancelled', event };
    const table = registration.tableId ? get().tables.find((x) => x.id === registration.tableId) : undefined;
    return { ok: true, invitation: inv, registration, event, guest, table };
  };

  const issue: WorkflowActions['issueInvitation'] = (regId, actorId, kind = 'invitation') => {
    const r = get().registrations.find((x) => x.id === regId);
    const e = r && ev(r.eventId);
    const g = r && usr(r.userId);
    if (!r || !e || !g) return { ok: false, reason: 'Registration not found.' };
    if (e.status === 'cancelled') return { ok: false, reason: 'This event is cancelled.' };
    // Based on the END time: a live event (e.g. 15:00–23:30) still accepts last-minute invites until it ends.
    if (isCompleted(e)) return { ok: false, reason: 'This event has already taken place.' };
    const existing = get().invitations.find((i) => i.registrationId === r.id);
    const accepted = r.rsvp === 'accepted' || (r.rsvp === undefined && r.status === 'approved' && existing?.response === 'accepted');
    const issuedAt = now();
    const { token, inv } = makeInvitation(e, r, issuedAt);
    const next: Invitation = existing
      ? { ...existing, tokenHash: inv.tokenHash, issuedAt: accepted ? existing.issuedAt : issuedAt, expiresAt: accepted ? existing.expiresAt : inv.expiresAt,
          sendCount: existing.sendCount + 1, revokedAt: undefined, migrated: undefined,
          ...(accepted ? {} : { response: undefined, respondedAt: undefined }) }
      : { ...inv, direct: r.source === 'manual' };
    set((s) => ({ invitations: existing ? s.invitations.map((i) => (i.id === existing.id ? next : i)) : [next, ...s.invitations] }));
    if (!accepted) patchReg(r.id, { status: 'approved', rsvp: 'invited', decidedAt: r.decidedAt ?? issuedAt });
    const mailKind = accepted ? 'link_resent' : kind;
    sendMail(invitationMail(get().templates, e, g, r, token, next, venueName(e), mailKind));
    if (actorId !== g.id) log(actorId, 'registration', `${mailKind === 'invitation' ? 'sent an invitation to' : mailKind === 'reminder' ? 'sent an RSVP reminder to' : 'sent a fresh link to'} ${g.name} for ${e.title}`);
    return { ok: true, link: `/rsvp/${token}` };
  };

  const respond: WorkflowActions['respondInvitation'] = (token, response, dietary) => {
    const l = lookup(token);
    if (!l.ok) return l;
    const { invitation: inv, registration: r, event: e, guest: g } = l;
    const started = new Date(eventStartISO(e)).getTime() < Date.now();
    if (started) return { ok: false, error: 'past', event: e };
    // Pending invitations expire; an accepted guest can still change their mind until doors.
    if (r.rsvp !== 'accepted' && new Date(inv.expiresAt).getTime() < Date.now()) return { ok: false, error: 'expired', event: e };
    const at = now();
    if (response === 'accepted') {
      if (r.status === 'cancelled' && activeCount(e.id) >= e.maxParticipants) return { ok: false, error: 'expired', event: e };
      patchInv(inv.id, { response, respondedAt: at, openedAt: inv.openedAt ?? at });
      const food = cleanDietary(dietary, at);
      patchReg(r.id, { status: 'approved', rsvp: 'accepted', ...(food ? { dietary: food } : {}) });
      const { subject, body } = renderTemplate(get().templates, 'rsvp_confirmed', { name: g.name.split(' ')[0], event: e.title, date: fmtDate(e.date, 'EEEE d MMMM'), link: absLink(`/guest/${token}`) });
      sendMail({ kind: 'rsvp_confirmed', to: g.email, toName: g.name, guestId: g.id, eventId: e.id, registrationId: r.id, subject, body, link: `/guest/${token}` });
      notify(e.organizerId, 'registration', 'RSVP confirmed', `${g.name} confirmed for “${e.title}”.`, '/organizer/invitations');
      log(g.id, 'registration', `confirmed their RSVP for ${e.title}`);
    } else {
      patchInv(inv.id, { response, respondedAt: at, openedAt: inv.openedAt ?? at });
      patchReg(r.id, { status: 'cancelled', rsvp: 'declined', tableId: undefined });
      notify(e.organizerId, 'registration', 'RSVP declined', `${g.name} can’t make “${e.title}”. Their place has been released.`, '/organizer/invitations');
      log(g.id, 'registration', `declined the invitation to ${e.title}`);
    }
    return lookup(token);
  };

  const seatCount = (tableId: string) => get().registrations.filter((r) => r.tableId === tableId && isConfirmed(r)).length;

  return {
    issueInvitation: issue,

    inviteGuests: (eventId, guests, actorId) => {
      const e = ev(eventId);
      const skipped: { email: string; reason: string }[] = [];
      const created: { email: string; guestId: string; registrationId: string; invitationId: string; link: string }[] = [];
      if (!e) return { sent: 0, skipped: guests.map((g) => ({ email: g.email, reason: 'Event not found.' })), created };
      let sent = 0;
      for (const raw of guests) {
        const email = raw.email.trim().toLowerCase();
        const name = raw.name.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { skipped.push({ email: raw.email, reason: 'Not a valid email address.' }); continue; }
        let g = get().users.find((u) => u.role === 'participant' && u.email.toLowerCase() === email);
        const dup = g && get().registrations.find((r) => r.eventId === eventId && r.userId === g!.id && (r.status === 'pending' || r.status === 'approved'));
        if (dup) { skipped.push({ email, reason: dup.status === 'pending' ? 'Already applied — approve their application instead.' : 'Already invited.' }); continue; }
        if (activeCount(eventId) >= e.maxParticipants) { skipped.push({ email, reason: 'Event is at capacity.' }); continue; }
        if (!g) {
          g = { id: uid('u'), name: name || email.split('@')[0], email, role: 'participant', department: 'Guest', status: 'active', joinedAt: now(), lastActiveAt: now() };
          const created = g;
          set((s) => ({ users: [created, ...s.users] }));
        }
        const tier = raw.tier ?? 'general';
        const reg: Registration = { id: uid('r'), eventId, userId: g.id, status: 'approved', rsvp: 'invited', tier, amount: e.prices?.[tier] ?? 0, registeredAt: now(), decidedAt: now(), ticketCode: ticketCode(), reference: referenceCode(), source: 'manual' };
        set((s) => ({ registrations: [reg, ...s.registrations] }));
        const res = issue(reg.id, actorId);
        if (res.ok) {
          sent++;
          const invitation = get().invitations.find((item) => item.registrationId === reg.id);
          if (invitation && res.link) {
            created.push({ email, guestId: g.id, registrationId: reg.id, invitationId: invitation.id, link: res.link });
          }
        } else skipped.push({ email, reason: res.reason ?? 'Could not send.' });
      }
      return { sent, skipped, created };
    },

    revokeInvitation: (invId, actorId) => {
      const inv = get().invitations.find((i) => i.id === invId);
      if (!inv) return;
      patchInv(invId, { revokedAt: now(), tokenHash: null });
      patchReg(inv.registrationId, { status: 'cancelled', tableId: undefined });
      log(actorId, 'registration', `revoked ${usr(inv.guestId)?.name}’s invitation to ${ev(inv.eventId)?.title}`);
    },

    lookupInvitation: (token, markOpened) => {
      const l = lookup(token);
      if (l.ok && markOpened && !l.invitation.openedAt) patchInv(l.invitation.id, { openedAt: now() });
      if (l.ok && l.registration.rsvp !== 'accepted' && new Date(l.invitation.expiresAt).getTime() < Date.now()) return { ok: false, error: 'expired', event: l.event };
      return l.ok && markOpened ? lookup(token) : l;
    },
    respondInvitation: respond,

    updateDietary: (token, dietary) => {
      const l = lookup(token);
      if (!l.ok) return { ok: false, error: l.error };
      const { registration: r, event: e, guest: g } = l;
      if (r.rsvp !== 'accepted') return { ok: false, error: 'invalid' };
      if (new Date(eventStartISO(e)).getTime() < Date.now()) return { ok: false, error: 'past' };
      const food = cleanDietary(dietary, now());
      patchReg(r.id, { dietary: food });
      notify(e.organizerId, 'registration', 'Food preferences updated', `${g.name} (${e.title}): ${dietarySummary(food) || 'cleared their food preferences'}.`, `/organizer/events/${e.id}`);
      log(g.id, 'registration', `updated their food preferences for ${e.title}`);
      return { ok: true };
    },

    contactHost: (eventId, rawName, rawEmail, rawMessage) => {
      const event = ev(eventId);
      if (!event || event.status !== 'published') throw new Error('This event is no longer available.');
      const senderName = typeof rawName === 'string' ? rawName.trim().slice(0, 80) : '';
      const senderEmail = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase().slice(0, 254) : '';
      const message = typeof rawMessage === 'string' ? rawMessage.replace(/\r\n?/g, '\n').trim() : '';
      if (senderName.length < 2) throw new Error('Enter your name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(senderEmail)) throw new Error('Enter a valid email address.');
      if (message.length < 5 || message.length > 2000) throw new Error('Your message must be between 5 and 2,000 characters.');
      const contact: ContactMessage = {
        id: uid('message'),
        eventId,
        organizerId: event.organizerId,
        senderName,
        senderEmail,
        message,
        createdAt: now(),
      };
      set((s) => ({ inboxMessages: [contact, ...s.inboxMessages] }));
      notify(event.organizerId, 'message', 'New guest message', `${senderName} sent a message about “${event.title}”.`, `/organizer/inbox?message=${contact.id}`);
      return { id: contact.id };
    },

    markInboxMessageRead: (messageId, actorId) => {
      const contact = get().inboxMessages.find((entry) => entry.id === messageId);
      if (!contact || contact.organizerId !== actorId || contact.readAt) return;
      set((s) => ({ inboxMessages: s.inboxMessages.map((entry) => entry.id === messageId ? { ...entry, readAt: now() } : entry) }));
    },

    requestAccessLink: (email, reference) => {
      const ref = reference.trim().toUpperCase();
      const r = get().registrations.find((x) => x.reference.toUpperCase() === ref);
      const g = r && usr(r.userId);
      const inv = r && get().invitations.find((i) => i.registrationId === r.id && !i.revokedAt);
      if (r && g && inv && g.email.toLowerCase() === email.trim().toLowerCase() && r.status === 'approved') {
        issue(r.id, g.id, 'link_resent');
        return { sent: true };
      }
      return { sent: false }; // the UI shows the same neutral message either way
    },

    // ------------------------------------------------------------- seating
    addTable: (eventId, t) => {
      const mine = get().tables.filter((x) => x.eventId === eventId);
      const n = mine.length;
      const shape = t?.shape ?? 'round';
      const id = uid('t');
      const table: SeatTable = { id, eventId, name: t?.name ?? nextName(shape, mine), seats: clampSeats(shape, t?.seats ?? SHAPES[shape].seats), shape,
        x: t?.x ?? 20 + ((n * 23) % 64), y: t?.y ?? 25 + ((n * 31) % 55), rotation: normRotation(t?.rotation ?? 0) };
      set((s) => ({ tables: [...s.tables, table] }));
      return id;
    },
    addTablesBatch: (eventId, items) => {
      if (!get().events.some((e) => e.id === eventId)) throw new Error('Event not found.');
      if (!Array.isArray(items) || !items.length || items.length > 200) throw new Error('Send between 1 and 200 items.');
      const placed = [...get().tables.filter((x) => x.eventId === eventId)];
      const created: SeatTable[] = items.map((t) => {
        const shape = t?.shape ?? 'round';
        const okNum = (v: unknown) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
        if (!SHAPES[shape] || !okNum(t.x) || !okNum(t.y)) throw new Error('Invalid seating item.');
        const n = placed.length;
        const table: SeatTable = { id: uid('t'), eventId, name: String(t.name ?? nextName(shape, placed)).slice(0, 32), seats: clampSeats(shape, t.seats ?? SHAPES[shape].seats), shape,
          x: t.x ?? 20 + ((n * 23) % 64), y: t.y ?? 25 + ((n * 31) % 55), rotation: normRotation(t.rotation ?? 0) };
        placed.push(table);
        return table;
      });
      set((s) => ({ tables: [...s.tables, ...created] }));
      return created.map((t) => t.id);
    },
    updateTable: (id, patch) => set((s) => ({ tables: s.tables.map((t) => {
      if (t.id !== id) return t;
      const shape = patch.shape ?? t.shape;
      return { ...t, ...patch, shape, seats: clampSeats(shape, patch.seats ?? t.seats), rotation: normRotation(patch.rotation ?? t.rotation ?? 0) };
    }) })),
    deleteTable: (id) => set((s) => ({ tables: s.tables.filter((t) => t.id !== id), registrations: s.registrations.map((r) => (r.tableId === id ? { ...r, tableId: undefined } : r)) })),
    assignTable: (regId, tableId) => {
      const r = get().registrations.find((x) => x.id === regId);
      if (!r) return { ok: false, reason: 'Guest not found.' };
      if (tableId) {
        const t = get().tables.find((x) => x.id === tableId);
        if (!t) return { ok: false, reason: 'Table not found.' };
        if (t.seats === 0) return { ok: false, reason: `${t.name} has no seats.` };
        if (r.tableId !== tableId && seatCount(tableId) >= t.seats) return { ok: false, reason: `${t.name} is full (${t.seats} seat${t.seats === 1 ? '' : 's'}).` };
      }
      patchReg(regId, { tableId: tableId ?? undefined });
      return { ok: true };
    },
    autoSeat: (eventId, actorId) => {
      const tables = get().tables.filter((t) => t.eventId === eventId);
      const waiting = get().registrations.filter((r) => r.eventId === eventId && isConfirmed(r) && !r.tableId)
        .sort((a, b) => (b.tier === 'vip' ? 1 : 0) - (a.tier === 'vip' ? 1 : 0) || (usr(a.userId)?.department ?? '').localeCompare(usr(b.userId)?.department ?? ''));
      const free = new Map(tables.map((t) => [t.id, t.seats - seatCount(t.id)]));
      const assign = new Map<string, string>();
      for (const r of waiting) {
        // keep colleagues together: prefer a table that already has someone from the same organisation
        const dept = usr(r.userId)?.department;
        const mates = tables.find((t) => (free.get(t.id) ?? 0) > 0 && get().registrations.some((x) => (x.tableId === t.id || assign.get(x.id) === t.id) && usr(x.userId)?.department === dept));
        const target = mates ?? tables.find((t) => (free.get(t.id) ?? 0) > 0);
        if (!target) break;
        assign.set(r.id, target.id); free.set(target.id, (free.get(target.id) ?? 1) - 1);
      }
      set((s) => ({ registrations: s.registrations.map((r) => (assign.has(r.id) ? { ...r, tableId: assign.get(r.id) } : r)) }));
      if (assign.size) log(actorId, 'event', `auto-seated ${assign.size} guests for ${ev(eventId)?.title}`);
      return assign.size;
    },
    clearSeating: (eventId, actorId) => {
      set((s) => ({ registrations: s.registrations.map((r) => (r.eventId === eventId && r.tableId ? { ...r, tableId: undefined } : r)) }));
      log(actorId, 'event', `cleared the seating plan for ${ev(eventId)?.title}`);
    },

    // ------------------------------------------------------------- platform admin
    reportEvent: (eventId, reason, details, email) => {
      set((s) => ({ reports: [{ id: uid('rep'), eventId, reason, details: details.trim(), reporterEmail: email?.trim() || undefined, createdAt: now(), status: 'open' }, ...s.reports] }));
      get().users.filter((u) => u.role === 'admin').forEach((a) => notify(a.id, 'system', 'New event report', `“${ev(eventId)?.title}” was reported (${reason}).`, '/admin/moderation'));
    },
    handleReport: (id, status, resolution, actorId) => {
      const rep = get().reports.find((r) => r.id === id);
      set((s) => ({ reports: s.reports.map((r) => (r.id === id ? { ...r, status, resolution: resolution ?? r.resolution, handledBy: actorId, handledAt: now() } : r)) }));
      log(actorId, 'system', `marked a report on ${ev(rep?.eventId ?? '')?.title} as ${status}`);
    },
    adminSetEventStatus: (eventId, status, reason, actorId) => {
      const e = ev(eventId);
      if (!e) return;
      set((s) => ({ events: s.events.map((x) => (x.id === eventId ? { ...x, status, updatedAt: now() } : x)) }));
      notify(e.organizerId, 'system', status === 'published' ? 'Event restored' : 'Event unpublished by an admin', `${e.title}: ${reason}`, `/organizer/events/${e.id}`);
      log(actorId, 'event', `${status === 'published' ? 'restored' : status === 'draft' ? 'unpublished' : 'cancelled'} ${e.title} — ${reason}`);
    },
    setUserStatus: (userId, status, reason, actorId) => {
      const u = usr(userId);
      set((s) => ({ users: s.users.map((x) => (x.id === userId ? { ...x, status, suspendedReason: status === 'suspended' ? reason : undefined } : x)) }));
      log(actorId, 'user', `${status === 'suspended' ? 'suspended' : 'reactivated'} ${u?.name}${reason ? ` — ${reason}` : ''}`);
    },
    reviewOrganizer: (userId, review, actorId) => {
      set((s) => ({ users: s.users.map((x) => (x.id === userId ? { ...x, review } : x)) }));
      if (review === 'approved') notify(userId, 'system', 'Your organizer account is approved', 'You can now publish events on Eventopia.', '/organizer');
      log(actorId, 'user', `${review === 'approved' ? 'approved' : review === 'flagged' ? 'flagged' : 'reset review for'} organizer ${usr(userId)?.name}`);
    },
    setAdminLevel: (userId, level, actorId) => {
      set((s) => ({ users: s.users.map((x) => (x.id === userId ? { ...x, adminLevel: level } : x)) }));
      log(actorId, 'user', `set ${usr(userId)?.name}’s access level to ${level}`);
    },
    saveAnnouncement: (a, actorId) => {
      const id = a.id ?? uid('ann');
      set((s) => ({ announcements: a.id ? s.announcements.map((x) => (x.id === a.id ? { ...x, ...a } as Announcement : x)) : [{ ...a, id, createdAt: now(), createdBy: actorId } as Announcement, ...s.announcements] }));
      log(actorId, 'system', `${a.id ? 'updated' : 'drafted'} the announcement “${a.title}”`);
      return id;
    },
    sendAnnouncement: (id, actorId) => {
      const a = get().announcements.find((x) => x.id === id);
      if (!a) return 0;
      const to = get().users.filter((u) => u.status === 'active' && (a.audience === 'all' ? u.role !== 'participant' : a.audience === 'organizers' ? u.role === 'organizer' : u.role === 'admin'));
      to.forEach((u) => notify(u.id, 'announcement', a.title, a.body));
      set((s) => ({ announcements: s.announcements.map((x) => (x.id === id ? { ...x, status: 'sent', sentAt: now() } : x)) }));
      log(actorId, 'system', `sent the announcement “${a.title}” to ${to.length} people`);
      return to.length;
    },
    deleteAnnouncement: (id, actorId) => {
      const a = get().announcements.find((x) => x.id === id);
      set((s) => ({ announcements: s.announcements.filter((x) => x.id !== id) }));
      log(actorId, 'system', `deleted the announcement “${a?.title}”`);
    },
    saveTemplate: (t, actorId) => {
      set((s) => ({ templates: [...s.templates.filter((x) => x.id !== t.id), { ...t, updatedAt: now() }] }));
      log(actorId, 'system', `edited the “${t.name}” email template`);
    },
    resetTemplate: (id, actorId) => {
      const d = DEFAULT_TEMPLATES.find((x) => x.id === id);
      if (!d) return;
      set((s) => ({ templates: s.templates.filter((x) => x.id !== id) }));
      log(actorId, 'system', `restored the default “${d.name}” template`);
    },
    replyTicket: (id, body, actorId) => {
      set((s) => ({ tickets: s.tickets.map((t) => (t.id === id ? { ...t, status: 'pending', replies: [...t.replies, { by: actorId, body: body.trim(), at: now() }] } : t)) }));
      log(actorId, 'system', `replied to support ticket “${get().tickets.find((t) => t.id === id)?.subject}”`);
    },
    setTicketStatus: (id, status, actorId) => {
      set((s) => ({ tickets: s.tickets.map((t) => (t.id === id ? { ...t, status } : t)) }));
      log(actorId, 'system', `${status === 'closed' ? 'closed' : 'reopened'} support ticket “${get().tickets.find((t) => t.id === id)?.subject}”`);
    },
    updatePlatform: (patch, actorId) => {
      // The logo is user-supplied: keep only valid image data URLs and known options (the server re-runs this).
      const clean = 'rsvpBranding' in patch ? { ...patch, rsvpBranding: cleanBranding(patch.rsvpBranding) } : patch;
      set((s) => ({ platform: [{ ...(s.platform[0] ?? defaultPlatform()), ...clean, updatedAt: now() }] }));
      log(actorId, 'system', `updated platform settings (${Object.keys(patch).join(', ')})`);
    },
  };
}

/** Re-export for token creation in tests / tools. */
export { randomToken, invitationExpiry };
