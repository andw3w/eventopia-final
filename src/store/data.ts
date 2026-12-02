/**
 * The app's single data store (Zustand, in memory only).
 *
 * It starts EMPTY and is never written to browser storage. The backend fills it — `loadPublicData()` for
 * visitors, `loadWorkspace()` after a staff sign-in (see store/sync.ts) — and every action below applies
 * its change locally (so the UI responds instantly) and is forwarded to the server as
 * `POST /actions/<name>` (see `withServerSync`). Derived dashboards read from here.
 */
import { create } from 'zustand';
import type {
  Activity, AppNotification, CampusEvent, CertificateTemplate, DataSnapshot, EvaluationForm, Expense, Invitation, NotificationType,
  OutboxMessage, Registration, Reservation, Session, Task, TeamMember, TicketTier, User, Venue,
} from '@/types';
import { DATA_KEYS, emptySnapshot } from '@/types';
import { overlaps, ticketCode, uid, todayYMD, fmtDate, timeRange, money, uniqueSlug } from '@/lib/utils';
import { createWorkflowActions, isConfirmed, type WorkflowActions } from './workflow';
import { absLink, renderTemplate } from '@/lib/mail';
import { referenceCode } from '@/lib/crypto';
import { isEligibleForCertificate } from '@/lib/selectors';
import { DEFAULT_FEEDBACK_FORM_PREFIX, defaultGuestFeedbackForm } from '@/lib/evaluations';
import { makeInvitation } from '@/lib/invitations';
import { sha256HexSync } from '@/lib/sha256';

export type ScanResult =
  | { status: 'success'; registration: Registration; user?: User; event?: CampusEvent }
  | { status: 'duplicate'; registration: Registration; user?: User; event?: CampusEvent }
  | { status: 'wrong-event'; registration: Registration; user?: User; event?: CampusEvent }
  | { status: 'not-approved'; registration: Registration; user?: User; event?: CampusEvent }
  /** Approved but the guest hasn't confirmed their RSVP (or declined). Only confirmed guests get in. */
  | { status: 'not-confirmed'; registration: Registration; user?: User; event?: CampusEvent }
  | { status: 'invalid'; message: string };

export interface RegisterResult { ok: boolean; reason?: string; registration?: Registration }

/** Public application form input (no account, no password — the email identifies the guest). */
export interface ApplicationInput {
  name: string; email: string; company: string; jobTitle?: string; phone?: string;
  tier: TicketTier; needs?: string; note?: string; answers?: Record<string, string>; interests?: User['interests'];
  consent: boolean;
}
export type ApplyResult =
  | { ok: true; reference: string; registration: Registration }
  | { ok: false; code: 'not-found' | 'closed' | 'full' | 'tier-full' | 'duplicate' | 'consent' | 'invite-only'; reason: string; reference?: string };

interface Actions extends WorkflowActions {
  /** Replace collections with data from the server (missing keys are left as they are). */
  hydrate: (data: Partial<DataSnapshot>) => void;
  /** Upsert records by id into the current collections (guest and status lookups). */
  merge: (data: Partial<DataSnapshot>) => void;
  /** Empty every collection (sign-out). */
  clearData: () => void;
  // users
  addUser: (u: Omit<User, 'id' | 'joinedAt' | 'lastActiveAt'>, actorId?: string) => User;
  updateUser: (id: string, patch: Partial<User>, actorId?: string) => void;
  /** Admin: activate / suspend several accounts in one change (one request). Returns how many changed. */
  bulkUpdateUsers: (ids: string[], patch: { status: 'active' | 'suspended' }, actorId: string) => number;
  deleteUser: (id: string, actorId: string) => void;
  // events
  createEvent: (e: Omit<CampusEvent, 'id' | 'createdAt' | 'updatedAt' | 'slug'> & { slug?: string }, actorId: string) => string;
  updateEvent: (id: string, patch: Partial<CampusEvent>, actorId: string) => void;
  deleteEvent: (id: string, actorId: string) => void;
  togglePublish: (id: string, actorId: string) => void;
  // registrations
  register: (eventId: string, userId: string, opts?: { tier?: TicketTier; note?: string }) => RegisterResult;
  /** Public application (from /events/:slug/apply). Always lands as `pending` for organizer review. */
  apply: (eventId: string, input: ApplicationInput) => ApplyResult;
  /** Queue an email to a guest (the server delivers it). */
  sendMail: (m: Omit<OutboxMessage, 'id' | 'createdAt'>) => OutboxMessage;
  bulkDecide: (regIds: string[], status: 'approved' | 'rejected', actorId: string) => number;
  bulkCheckIn: (regIds: string[], actorId: string) => number;
  cancelRegistration: (regId: string, actorId: string) => void;
  decideRegistration: (regId: string, status: 'approved' | 'rejected', actorId: string) => void;
  manualRegister: (eventId: string, input: { userId?: string; name?: string; email?: string; department?: string; tier?: TicketTier }, actorId: string) => RegisterResult;
  // sessions (multi-track schedule)
  saveSession: (x: Omit<Session, 'id' | 'attended'> & { id?: string; attended?: number }, actorId: string) => string;
  deleteSession: (id: string, actorId: string) => void;
  adjustSessionCount: (id: string, delta: number) => void;
  // attendance
  checkIn: (regId: string, method: Registration['checkInMethod'], actorId: string) => ScanResult;
  undoCheckIn: (regId: string, actorId: string) => void;
  scanTicket: (payload: string, eventId: string | null, method: Registration['checkInMethod'], actorId: string) => ScanResult;
  // venues & reservations
  /** Add (no id) or update a venue. Returns its id. */
  saveVenue: (v: Omit<Venue, 'id'> & { id?: string }, actorId: string) => string;
  deleteVenue: (id: string, actorId: string) => void;
  requestReservation: (r: Omit<Reservation, 'id' | 'createdAt' | 'status'>, actorId: string) => { reservation: Reservation; conflicts: Reservation[] };
  setReservationStatus: (id: string, status: Reservation['status'], actorId: string) => void;
  // budget
  setBudget: (eventId: string, amount: number, actorId: string) => void;
  saveExpense: (x: Omit<Expense, 'id' | 'createdAt'> & { id?: string }, actorId: string) => void;
  deleteExpense: (id: string, actorId: string) => void;
  // tasks
  saveTask: (t: Omit<Task, 'id' | 'createdAt'> & { id?: string }, actorId: string) => string;
  /** Several new tasks for one event in one change (one request). All or nothing: throws on an invalid task. Returns the new ids. */
  createTasksBatch: (eventId: string, tasks: Omit<Task, 'id' | 'createdAt' | 'eventId'>[], actorId: string) => string[];
  deleteTask: (id: string) => void;
  setTaskStatus: (id: string, status: Task['status'], actorId: string) => void;
  addTeamMember: (m: Omit<TeamMember, 'id'>) => void;
  // evaluations & certificates
  saveForm: (f: Omit<EvaluationForm, 'id' | 'createdAt'> & { id?: string }, actorId: string) => string;
  deleteForm: (id: string) => void;
  setFormPublished: (id: string, published: boolean, actorId: string) => void;
  submitEvaluation: (formId: string, userId: string, answers: Record<string, string | number>) => void;
  saveCertificateTemplate: (t: CertificateTemplate, actorId: string) => void;
  notifyCertificates: (eventId: string, registrationIds: string[], actorId: string) => { registrationIds: string[]; mailIds: string[]; links: { registrationId: string; link: string }[] };
  // notifications
  notify: (userId: string, type: NotificationType, title: string, message: string, link?: string) => void;
  markRead: (id: string) => void;
  markAllRead: (userId: string) => void;
  deleteNotification: (id: string) => void;
  clearNotifications: (userId: string) => void;
  /** Undo support: puts notifications back (replacing any with the same id), newest first. */
  restoreNotifications: (list: AppNotification[]) => void;
  log: (actorId: string, type: Activity['type'], message: string) => void;
}

export type DataState = DataSnapshot & Actions;

const now = () => new Date().toISOString();

/** Actions that only touch local view state or are applied by the server itself — not forwarded. */
const LOCAL_ONLY = new Set<string>(['hydrate', 'merge', 'clearData', 'notify', 'log', 'sendMail']);
/** Reads that are only forwarded when they change something (lookupInvitation records "opened" when its 2nd arg is true). */
const isPureRead = (name: string, args: unknown[]) => name === 'lookupInvitation' && !args[1];

/**
 * Wraps every action so that, when a backend is configured, the same call is sent to the server
 * (`POST /actions/<name>` with the arguments and the local result, which carries any ids created here). The local change has already been applied, so the UI stays
 * instant; a rejected call is reported to the user and the workspace is re-fetched to undo the change.
 */
function withServerSync(actions: Actions): Actions {
  // Only the outermost call is sent. Actions that call other actions (bulkDecide → decideRegistration,
  // autoSeat → assignTable…) are applied by the server as one unit, so their inner calls must not be sent too
  // (that used to cost one extra request per item and applied each change twice on the server).
  let depth = 0;
  return Object.fromEntries(Object.entries(actions).map(([name, fn]) => {
    if (typeof fn !== 'function' || LOCAL_ONLY.has(name)) return [name, fn];
    return [name, (...args: unknown[]) => {
      depth++;
      let result: unknown;
      try { result = (fn as (...a: unknown[]) => unknown)(...args); } finally { depth--; }
      if (depth === 0 && !isPureRead(name, args)) serverSync?.(name, args, result);
      return result;
    }];
  })) as unknown as Actions;
}
/** Installed by store/sync.ts (kept as a hook so this module has no network dependency). */
let serverSync: ((name: string, args: unknown[], result: unknown) => void) | null = null;
export const setServerSync = (fn: typeof serverSync) => { serverSync = fn; };

export const useData = create<DataState>()(
    (set, get) => {
      const notify = (userId: string, type: NotificationType, title: string, message: string, link?: string) =>
        set((s) => ({ notifications: [{ id: uid('n'), userId, type, title, message, link, createdAt: now(), read: false }, ...s.notifications].slice(0, 400) }));
      const log = (actorId: string, type: Activity['type'], message: string) =>
        set((s) => ({ activities: [{ id: uid('a'), actorId, type, message, createdAt: now() }, ...s.activities].slice(0, 300) }));
      const ev = (id: string) => get().events.find((e) => e.id === id);
      const usr = (id: string) => get().users.find((u) => u.id === id);

      /** The session of an event that is running right now (or the next one today) gets the headcount. */
      const bumpRunningSession = (eventId: string, delta: number) => {
        const today = todayYMD();
        const d = new Date();
        const nowHM = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
        const list = get().sessions.filter((x) => x.eventId === eventId && x.date === today && x.kind !== 'break').sort((a, b) => a.startTime.localeCompare(b.startTime));
        const target = list.find((x) => x.startTime <= nowHM && x.endTime > nowHM) ?? list.find((x) => x.startTime > nowHM) ?? list[list.length - 1];
        if (target) set((s) => ({ sessions: s.sessions.map((x) => (x.id === target.id ? { ...x, attended: Math.max(0, Math.min(x.capacity, x.attended + delta)) } : x)) }));
      };
      const activeCount = (eventId: string) => get().registrations.filter((r) => r.eventId === eventId && (r.status === 'pending' || r.status === 'approved')).length;
      /** Organizer gets a capacity warning when an event crosses 85% / 100%. */
      const capacityCheck = (eventId: string, before: number) => {
        const e = ev(eventId);
        if (!e || !e.maxParticipants) return;
        const after = activeCount(eventId);
        for (const th of [0.85, 1]) {
          if (before / e.maxParticipants < th && after / e.maxParticipants >= th)
            notify(e.organizerId, 'capacity', th === 1 ? `Sold out: ${e.title}` : `Capacity warning: ${e.title}`, th === 1 ? 'Every seat is taken. New requests are being declined.' : `${e.title} is at ${Math.round((after / e.maxParticipants) * 100)}% of capacity.`, '/organizer/attendees');
        }
      };
      const patchReg = (id: string, patch: Partial<Registration>) =>
        set((s) => ({ registrations: s.registrations.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));

      const doCheckIn = (reg: Registration, method: Registration['checkInMethod'], actorId: string): ScanResult => {
        const event = ev(reg.eventId);
        const user = usr(reg.userId);
        if (reg.status !== 'approved') return { status: reg.rsvp === 'declined' ? 'not-confirmed' : 'not-approved', registration: reg, user, event };
        if (!isConfirmed(reg)) return { status: 'not-confirmed', registration: reg, user, event };
        if (reg.checkedInAt) return { status: 'duplicate', registration: reg, user, event };
        const updated = { ...reg, checkedInAt: now(), checkInMethod: method };
        patchReg(reg.id, { checkedInAt: updated.checkedInAt, checkInMethod: method });
        bumpRunningSession(reg.eventId, 1);
        notify(reg.userId, 'attendance', 'Welcome — you’re checked in', `Enjoy “${event?.title}”. Your pass was scanned at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`, '/guest/access');
        log(actorId, 'attendance', `checked in ${user?.name ?? 'a participant'} to ${event?.title}`);
        return { status: 'success', registration: updated, user, event };
      };

      const sendMail = (m: Omit<OutboxMessage, 'id' | 'createdAt'>) => {
        const msg: OutboxMessage = { ...m, id: uid('mail'), createdAt: now(), deliveryStatus: 'queued' };
        set((s) => ({ outbox: [msg, ...s.outbox].slice(0, 500) }));
        return msg;
      };
      const activeFor = (eventId: string, userId: string) => get().registrations.find((r) => r.eventId === eventId && r.userId === userId && (r.status === 'pending' || r.status === 'approved'));

      return {
        ...emptySnapshot(),
        ...withServerSync({
        sendMail,
        ...createWorkflowActions({ set: set as never, get: get as never, notify, log, sendMail, activeCount }),

        merge: (data) => set((s) => Object.fromEntries(DATA_KEYS.filter((k) => Array.isArray(data[k]) && (data[k] as unknown[]).length).map((k) => {
          const incoming = data[k] as { id: string }[];
          const ids = new Set(incoming.map((x) => x.id));
          return [k, [...incoming, ...(s[k] as unknown as { id: string }[]).filter((x) => !ids.has(x.id))]];
        })) as Partial<DataState>),
        hydrate: (data) => set(Object.fromEntries(DATA_KEYS.filter((k) => Array.isArray(data[k])).map((k) => [k, data[k]])) as Partial<DataState>),
        clearData: () => set(emptySnapshot()),

        // ---------------------------------------------------------- users
        addUser: (u, actorId) => {
          const user: User = { ...u, id: uid('u'), joinedAt: now(), lastActiveAt: now() };
          set((s) => ({ users: [user, ...s.users] }));
          log(actorId ?? user.id, 'user', actorId ? `created account for ${user.name}` : user.role === 'participant' ? `${user.name} applied as a guest` : `${user.name} created an organizer account`);
          return user;
        },
        updateUser: (id, patch, actorId) => {
          set((s) => ({ users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));
          if (actorId && patch.status) log(actorId, 'user', `${patch.status === 'suspended' ? 'suspended' : 'reactivated'} account of ${usr(id)?.name}`);
          else if (actorId && patch.role) log(actorId, 'user', `changed role of ${usr(id)?.name} to ${patch.role}`);
        },
        bulkUpdateUsers: (ids, patch, actorId) => {
          if (patch?.status !== 'active' && patch?.status !== 'suspended') throw new Error('Only the account status can be changed in bulk.');
          const unique = [...new Set(ids)].filter((id) => id !== actorId);
          if (unique.some((id) => !usr(id))) throw new Error('Unknown user.');
          const changed = unique.filter((id) => usr(id)!.status !== patch.status);
          if (!changed.length) return 0;
          const set_ = new Set(changed);
          set((s) => ({ users: s.users.map((u) => (set_.has(u.id) ? { ...u, status: patch.status } : u)) }));
          changed.forEach((id) => log(actorId, 'user', `${patch.status === 'suspended' ? 'suspended' : 'reactivated'} account of ${usr(id)?.name}`));
          return changed.length;
        },
        deleteUser: (id, actorId) => {
          const name = usr(id)?.name;
          set((s) => ({
            users: s.users.filter((u) => u.id !== id),
            registrations: s.registrations.filter((r) => r.userId !== id),
            notifications: s.notifications.filter((n) => n.userId !== id),
          }));
          log(actorId, 'user', `removed account of ${name}`);
        },

        // ---------------------------------------------------------- events
        createEvent: (e, actorId) => {
          const id = uid('e');
          const slug = e.slug || uniqueSlug(e.title, new Set(get().events.map((x) => x.slug)));
          const event: CampusEvent = { ...e, slug, id, createdAt: now(), updatedAt: now() };
          set((s) => ({ events: [event, ...s.events] }));
          // auto-request the venue
          const venue = get().venues.find((v) => v.id === e.venueId);
          if (venue && e.status !== 'cancelled') {
            get().requestReservation({ venueId: e.venueId, eventId: id, requestedBy: actorId, title: e.title, date: e.date, startTime: e.startTime, endTime: e.endTime, attendees: Math.min(e.maxParticipants, venue.capacity) }, actorId);
          }
          log(actorId, 'event', `${e.status === 'published' ? 'published' : 'drafted'} ${e.title}`);
          if (e.status === 'published') {
            get().users.filter((u) => u.role === 'participant' && u.status === 'active').slice(0, 60).forEach((u) =>
              notify(u.id, 'announcement', 'New event on Eventopia', `${e.title} · ${fmtDate(e.date)} — applications are open.`, `/events/${slug}`));
          }
          return id;
        },
        updateEvent: (id, patch, actorId) => {
          const before = ev(id);
          if (!before) return;
          set((s) => ({ events: s.events.map((e) => (e.id === id ? { ...e, ...patch, updatedAt: now() } : e)) }));
          const after = ev(id)!;
          const affected = get().registrations.filter((r) => r.eventId === id && (r.status === 'approved' || r.status === 'pending'));
          const scheduleChanged = before.date !== after.date || before.startTime !== after.startTime || before.endTime !== after.endTime;
          const venueChanged = before.venueId !== after.venueId;
          if (after.status === 'published') {
            if (scheduleChanged) affected.forEach((r) => notify(r.userId, 'schedule', 'Schedule changed', `${after.title} is now on ${fmtDate(after.date)}, ${timeRange(after.startTime, after.endTime)}.`, '/guest/access'));
            if (venueChanged) {
              const v = get().venues.find((x) => x.id === after.venueId);
              affected.forEach((r) => notify(r.userId, 'venue', 'Venue changed', `${after.title} moved to ${v?.name}.`, '/guest/access'));
            }
          }
          if (patch.status === 'cancelled' && before.status !== 'cancelled') {
            affected.forEach((r) => notify(r.userId, 'announcement', 'Event cancelled', `${after.title} has been cancelled by the organizer.`, '/guest/access'));
          }
          // keep linked reservation in sync
          if (scheduleChanged || venueChanged) {
            set((s) => ({ reservations: s.reservations.map((r) => (r.eventId === id ? { ...r, venueId: after.venueId, date: after.date, startTime: after.startTime, endTime: after.endTime, status: venueChanged ? 'pending' : r.status } : r)) }));
          }
          log(actorId, 'event', `updated ${after.title}${scheduleChanged ? ' (schedule)' : ''}${venueChanged ? ' (venue)' : ''}`);
        },
        deleteEvent: (id, actorId) => {
          const e = ev(id);
          const affected = get().registrations.filter((r) => r.eventId === id && (r.status === 'approved' || r.status === 'pending'));
          affected.forEach((r) => notify(r.userId, 'announcement', 'Event removed', `${e?.title} was removed from Eventopia.`));
          set((s) => ({
            events: s.events.filter((x) => x.id !== id),
            registrations: s.registrations.filter((r) => r.eventId !== id),
            expenses: s.expenses.filter((x) => x.eventId !== id),
            tasks: s.tasks.filter((t) => t.eventId !== id),
            sessions: s.sessions.filter((x) => x.eventId !== id),
            reservations: s.reservations.filter((r) => r.eventId !== id),
            evaluationForms: s.evaluationForms.filter((f) => f.eventId !== id),
            evaluationResponses: s.evaluationResponses.filter((r) => r.eventId !== id),
            certificateTemplates: s.certificateTemplates.filter((t) => t.eventId !== id),
          }));
          log(actorId, 'event', `deleted ${e?.title}`);
        },
        togglePublish: (id, actorId) => {
          const e = ev(id);
          if (!e) return;
          const status = e.status === 'published' ? 'draft' : 'published';
          set((s) => ({ events: s.events.map((x) => (x.id === id ? { ...x, status, updatedAt: now() } : x)) }));
          log(actorId, 'event', `${status === 'published' ? 'published' : 'unpublished'} ${e.title}`);
        },

        // ---------------------------------------------------------- registrations
        register: (eventId, userId, opts = {}) => {
          const e = ev(eventId);
          if (!e) return { ok: false, reason: 'Event not found.' };
          if (e.status !== 'published') return { ok: false, reason: 'This event is not open for registration.' };
          if (e.registrationDeadline < todayYMD()) return { ok: false, reason: 'The registration deadline has passed.' };
          const existing = get().registrations.find((r) => r.eventId === eventId && r.userId === userId && (r.status === 'pending' || r.status === 'approved'));
          if (existing) return { ok: false, reason: 'You are already registered for this event.', registration: existing };
          const taken = activeCount(eventId);
          if (taken >= e.maxParticipants) return { ok: false, reason: 'This event is full.' };
          const tier: TicketTier = opts.tier ?? 'general';
          if (tier === 'vip' && e.vipSeats) {
            const vipTaken = get().registrations.filter((r) => r.eventId === eventId && r.tier === 'vip' && (r.status === 'pending' || r.status === 'approved')).length;
            if (vipTaken >= e.vipSeats) return { ok: false, reason: 'The VIP Access Pass is sold out — General tickets are still available.' };
          }
          // Every application is reviewed by the organizer (auto-approval is retired).
          const status = 'pending' as const;
          const reg: Registration = { id: uid('r'), eventId, userId, status, tier, amount: e.prices?.[tier] ?? 0, note: opts.note, registeredAt: now(), ticketCode: ticketCode(), reference: referenceCode(), source: 'public' };
          set((s) => ({ registrations: [reg, ...s.registrations] }));
          const u = usr(userId);
          const tierName = tier === 'vip' ? 'VIP Access Pass' : tier === 'speaker' ? 'Speaker pass' : 'General ticket';
          notify(userId, 'registration', 'Application received', `You applied for a ${tierName} for “${e.title}”. The organizer will review it.`, '/guest/access');
          notify(e.organizerId, 'registration', 'New application', `${u?.name} applied for ${e.title} (${tierName}) — needs review.`, '/organizer/attendees');
          capacityCheck(eventId, taken);
          log(userId, 'registration', `registered for ${e.title}`);
          return { ok: true, registration: reg };
        },
        apply: (eventId, input) => {
          const e = ev(eventId);
          if (!e || e.status === 'draft') return { ok: false, code: 'not-found', reason: 'This event could not be found.' };
          if (e.access === 'invite') return { ok: false, code: 'invite-only', reason: 'This event is by invitation only — the organizer invites guests directly.' };
          if (!input.consent) return { ok: false, code: 'consent', reason: 'Please agree to the privacy notice so the organizer can review your application.' };
          if (e.status !== 'published' || e.registrationDeadline < todayYMD()) return { ok: false, code: 'closed', reason: 'Applications for this event are closed.' };
          const email = input.email.trim().toLowerCase();
          // The email is the guest's identity. Reuse an existing guest record; never touch staff accounts.
          let guest = get().users.find((x) => x.role === 'participant' && x.email.toLowerCase() === email);
          const dup = guest && activeFor(eventId, guest.id);
          if (dup) return { ok: false, code: 'duplicate', reason: 'An application with this email is already in for this event.', reference: dup.reference };
          const taken = activeCount(eventId);
          if (taken >= e.maxParticipants) return { ok: false, code: 'full', reason: 'This event is fully booked.' };
          const tier = input.tier;
          if (tier === 'vip' && e.vipSeats) {
            const vipTaken = get().registrations.filter((r) => r.eventId === eventId && r.tier === 'vip' && (r.status === 'pending' || r.status === 'approved')).length;
            if (vipTaken >= e.vipSeats) return { ok: false, code: 'tier-full', reason: 'The VIP Access Pass is fully requested — please choose General.' };
          }
          const profile = { name: input.name.trim(), department: input.company.trim(), jobTitle: input.jobTitle?.trim() || undefined, phone: input.phone?.trim() || undefined, interests: input.interests?.length ? input.interests : undefined };
          if (guest) {
            const patch = profile;
            set((s) => ({ users: s.users.map((x) => (x.id === guest!.id ? { ...x, ...patch, lastActiveAt: now() } : x)) }));
          } else {
            guest = get().addUser({ ...profile, email, role: 'participant', status: 'active' });
          }
          const reg: Registration = {
            id: uid('r'), eventId, userId: guest.id, status: 'pending', tier, amount: e.prices?.[tier] ?? 0,
            note: input.note?.trim() || undefined, needs: input.needs?.trim() || undefined, answers: input.answers,
            registeredAt: now(), ticketCode: ticketCode(), reference: referenceCode(), source: 'public', consentAt: now(),
          };
          set((s) => ({ registrations: [reg, ...s.registrations] }));
          const tierName = tier === 'vip' ? 'VIP Access Pass' : tier === 'speaker' ? 'Speaker pass' : 'General pass';
          sendMail({ kind: 'application_received', to: email, toName: profile.name, guestId: guest.id, eventId, registrationId: reg.id,
            subject: `We received your application — ${e.title}`,
            body: `Thank you for applying for a ${tierName} to ${e.title} on ${fmtDate(e.date)}. ${e.organizerName} reviews every application personally. Your reference is ${reg.reference}; you can check your status at any time with it and this email address.`,
            link: `/status?ref=${reg.reference}` });
          notify(e.organizerId, 'registration', 'New application', `${profile.name} applied for ${e.title} (${tierName}) — needs review.`, '/organizer/attendees');
          capacityCheck(eventId, taken);
          log(guest.id, 'registration', `applied for ${e.title}`);
          return { ok: true, reference: reg.reference, registration: reg };
        },
        cancelRegistration: (regId, actorId) => {
          const r = get().registrations.find((x) => x.id === regId);
          if (!r) return;
          patchReg(regId, { status: 'cancelled', decidedAt: now(), tableId: undefined });
          const e = ev(r.eventId);
          notify(r.userId, 'registration', 'Registration cancelled', `Your registration for “${e?.title}” was cancelled.`, '/guest/access');
          log(actorId, 'registration', `cancelled a registration for ${e?.title}`);
        },
        decideRegistration: (regId, status, actorId) => {
          const r = get().registrations.find((x) => x.id === regId);
          if (!r || r.status === status) return;
          const e = ev(r.eventId);
          const g = usr(r.userId);
          log(actorId, 'registration', `${status} ${g?.name}’s application for ${e?.title}`);
          if (status === 'approved') {
            // Approval IS the invitation: the guest receives a private, expiring RSVP link.
            patchReg(regId, { status: 'approved', rsvp: 'invited', decidedAt: now() });
            get().issueInvitation(regId, actorId, 'invitation');
            return;
          }
          patchReg(regId, { status, decidedAt: now(), tableId: undefined });
          if (g && e) {
            const { subject, body } = renderTemplate(get().templates, 'decision_rejected', { name: g.name.split(' ')[0], event: e.title, organizer: e.organizerName });
            sendMail({ kind: 'decision_rejected', to: g.email, toName: g.name, guestId: g.id, eventId: e.id, registrationId: r.id, subject, body });
          }
        },
        manualRegister: (eventId, input, actorId) => {
          const e = ev(eventId);
          if (!e) return { ok: false, reason: 'Event not found.' };
          let userId = input.userId;
          if (!userId) {
            const email = (input.email || '').trim().toLowerCase();
            const found = get().users.find((u) => u.role === 'participant' && u.email.toLowerCase() === email);
            if (found) userId = found.id;
            // Guest record only — no password, no sign-in.
            else userId = get().addUser({ name: input.name!.trim(), email, role: 'participant', department: input.department || 'Walk-in guest', status: 'active' }, actorId).id;
          }
          const existing = get().registrations.find((r) => r.eventId === eventId && r.userId === userId && (r.status === 'pending' || r.status === 'approved'));
          if (existing) return { ok: false, reason: 'This person is already registered.', registration: existing };
          const taken = activeCount(eventId);
          if (taken >= e.maxParticipants) return { ok: false, reason: 'Event is at full capacity.' };
          const tier: TicketTier = input.tier ?? 'general';
          const reg: Registration = { id: uid('r'), eventId, userId: userId!, status: 'approved', rsvp: 'accepted', tier, amount: e.prices?.[tier] ?? 0, registeredAt: now(), decidedAt: now(), ticketCode: ticketCode(), manual: true, reference: referenceCode(), source: 'manual' };
          set((s) => ({ registrations: [reg, ...s.registrations] }));
          notify(userId!, 'approval', 'Registered by organizer', `You were added to “${e.title}”. Your digital pass is ready.`, '/guest/access');
          capacityCheck(eventId, taken);
          log(actorId, 'registration', `manually registered ${usr(userId!)?.name} for ${e.title}`);
          return { ok: true, registration: reg };
        },

        // ---------------------------------------------------------- attendance
        checkIn: (regId, method, actorId) => {
          const r = get().registrations.find((x) => x.id === regId);
          if (!r) return { status: 'invalid', message: 'Registration not found.' };
          return doCheckIn(r, method, actorId);
        },
        undoCheckIn: (regId, actorId) => {
          const r = get().registrations.find((x) => x.id === regId);
          if (!r?.checkedInAt) return;
          patchReg(regId, { checkedInAt: undefined, checkInMethod: undefined });
          bumpRunningSession(r.eventId, -1);
          log(actorId, 'attendance', `checked out ${usr(r.userId)?.name} from ${ev(r.eventId)?.title}`);
        },
        scanTicket: (payload, eventId, method, actorId) => {
          const text = payload.trim();
          // Accept "EVENTOPIA|<regId>|<ticketCode>" or just the ticket code
          let reg: Registration | undefined;
          const parts = text.split('|');
          if (parts[0] === 'EVENTOPIA' && parts.length >= 3) reg = get().registrations.find((r) => r.id === parts[1] && r.ticketCode === parts[2]);
          else reg = get().registrations.find((r) => r.ticketCode.toUpperCase() === text.toUpperCase());
          if (!reg) return { status: 'invalid', message: 'This QR code is not a recognized Eventopia ticket.' };
          if (eventId && reg.eventId !== eventId) return { status: 'wrong-event', registration: reg, user: usr(reg.userId), event: ev(reg.eventId) };
          return doCheckIn(reg, method, actorId);
        },

        // ---------------------------------------------------------- venues
        saveVenue: (v, actorId) => {
          if (v.id) {
            set((s) => ({ venues: s.venues.map((x) => (x.id === v.id ? ({ ...x, ...v } as Venue) : x)) }));
            log(actorId, 'venue', `updated venue ${v.name}`);
            return v.id;
          }
          const id = uid('v');
          set((s) => ({ venues: [{ ...(v as Venue), id }, ...s.venues] }));
          log(actorId, 'venue', `added venue ${v.name}`);
          return id;
        },
        deleteVenue: (id, actorId) => {
          const name = get().venues.find((v) => v.id === id)?.name;
          set((s) => ({ venues: s.venues.filter((v) => v.id !== id), reservations: s.reservations.filter((r) => r.venueId !== id) }));
          log(actorId, 'venue', `removed venue ${name}`);
        },
        requestReservation: (r, actorId) => {
          const conflicts = get().reservations.filter(
            (x) => x.venueId === r.venueId && x.date === r.date && (x.status === 'approved' || x.status === 'pending') && x.eventId !== r.eventId && overlaps(x.startTime, x.endTime, r.startTime, r.endTime),
          );
          const reservation: Reservation = { ...r, id: uid('res'), status: 'pending', createdAt: now(), notes: conflicts.length ? `Conflicts with: ${conflicts.map((c) => c.title).join(', ')}` : r.notes };
          set((s) => ({ reservations: [reservation, ...s.reservations] }));
          const v = get().venues.find((x) => x.id === r.venueId);
          log(actorId, 'venue', `requested ${v?.name} for ${r.title}`);
          get().users.filter((u) => u.role === 'admin').forEach((a) =>
            notify(a.id, conflicts.length ? 'system' : 'venue', conflicts.length ? 'Reservation conflict detected' : 'New reservation request', `${r.title} · ${v?.name} · ${fmtDate(r.date)}${conflicts.length ? ` overlaps ${conflicts.length} booking(s).` : ''}`, '/admin/bookings'));
          return { reservation, conflicts };
        },
        setReservationStatus: (id, status, actorId) => {
          const r = get().reservations.find((x) => x.id === id);
          if (!r) return;
          set((s) => ({ reservations: s.reservations.map((x) => (x.id === id ? { ...x, status } : x)) }));
          const v = get().venues.find((x) => x.id === r.venueId);
          if (r.requestedBy !== actorId) notify(r.requestedBy, 'venue', `Reservation ${status}`, `${v?.name} for “${r.title}” on ${fmtDate(r.date)} was ${status}.`, '/organizer/bookings');
          log(actorId, 'venue', `${status} reservation “${r.title}” at ${v?.name}`);
        },

        // ---------------------------------------------------------- budget
        setBudget: (eventId, amount, actorId) => {
          set((s) => ({ events: s.events.map((e) => (e.id === eventId ? { ...e, budget: amount } : e)) }));
          log(actorId, 'budget', `set the budget of ${ev(eventId)?.title} to ${money(amount)}`);
        },
        saveExpense: (x, actorId) => {
          if (x.id) set((s) => ({ expenses: s.expenses.map((e) => (e.id === x.id ? ({ ...e, ...x } as Expense) : e)) }));
          else set((s) => ({ expenses: [{ ...(x as Expense), id: uid('x'), createdAt: now() }, ...s.expenses] }));
          log(actorId, 'budget', `${x.id ? 'updated' : 'logged'} ${money(x.amount)} for ${x.description}`);
          // budget alert
          const e = ev(x.eventId);
          if (e) {
            const spent = get().expenses.filter((q) => q.eventId === e.id).reduce((a, b) => a + b.amount, 0);
            const before = spent - (x.id ? 0 : x.amount);
            if (e.budget > 0 && spent / e.budget >= 0.85 && (x.id || before / e.budget < 0.85 || spent > e.budget)) notify(e.organizerId, 'budget', spent > e.budget ? 'Over budget' : 'Budget alert: 85% reached', `${e.title} has used ${Math.round((spent / e.budget) * 100)}% of its ${money(e.budget)} budget.`, '/organizer/budget');
          }
        },
        deleteExpense: (id, actorId) => {
          const x = get().expenses.find((e) => e.id === id);
          set((s) => ({ expenses: s.expenses.filter((e) => e.id !== id) }));
          log(actorId, 'budget', `removed expense ${x?.description}`);
        },

        // ---------------------------------------------------------- bulk actions
        bulkDecide: (regIds, status, actorId) => {
          let n = 0;
          regIds.forEach((id) => { const r = get().registrations.find((x) => x.id === id); if (r && r.status === 'pending') { get().decideRegistration(id, status, actorId); n++; } });
          return n;
        },
        bulkCheckIn: (regIds, actorId) => {
          let n = 0;
          regIds.forEach((id) => { const r = get().registrations.find((x) => x.id === id); if (r && r.status === 'approved' && !r.checkedInAt && doCheckIn(r, 'manual', actorId).status === 'success') n++; });
          return n;
        },

        // ---------------------------------------------------------- sessions
        saveSession: (x, actorId) => {
          const id = x.id ?? uid('s');
          if (x.id) set((s) => ({ sessions: s.sessions.map((q) => (q.id === x.id ? ({ ...q, ...x } as Session) : q)) }));
          else set((s) => ({ sessions: [...s.sessions, { ...x, id, attended: x.attended ?? 0 } as Session] }));
          const e = ev(x.eventId);
          log(actorId, 'event', `${x.id ? 'updated' : 'added'} session “${x.title}” to ${e?.title}`);
          if (x.id && e && e.status === 'published') {
            get().registrations.filter((r) => r.eventId === e.id && r.status === 'approved').slice(0, 80).forEach((r) =>
              notify(r.userId, 'schedule', `Schedule update: ${e.title}`, `“${x.title}” is now ${timeRange(x.startTime, x.endTime)} on ${fmtDate(x.date, 'EEE, MMM d')}.`, '/guest/access'));
          }
          return id;
        },
        deleteSession: (id, actorId) => {
          const x = get().sessions.find((q) => q.id === id);
          set((s) => ({ sessions: s.sessions.filter((q) => q.id !== id) }));
          if (x) log(actorId, 'event', `removed session “${x.title}”`);
        },
        adjustSessionCount: (id, delta) => set((s) => ({ sessions: s.sessions.map((q) => (q.id === id ? { ...q, attended: Math.max(0, Math.min(q.capacity, q.attended + delta)) } : q)) })),

        // ---------------------------------------------------------- tasks
        saveTask: (t, actorId) => {
          // The id is returned so the server adopts the same one (later edits must reach the same record).
          const id = t.id ?? uid('t');
          if (t.id) set((s) => ({ tasks: s.tasks.map((x) => (x.id === t.id ? ({ ...x, ...t } as Task) : x)) }));
          else set((s) => ({ tasks: [{ ...(t as Task), id, createdAt: now() }, ...s.tasks] }));
          log(actorId, 'task', `${t.id ? 'updated' : 'assigned'} task “${t.title}”`);
          return id;
        },
        createTasksBatch: (eventId, tasks, actorId) => {
          if (!ev(eventId)) throw new Error('Event not found.');
          if (!Array.isArray(tasks) || !tasks.length || tasks.length > 100) throw new Error('Send between 1 and 100 tasks.');
          // Validate everything first, so an invalid task saves nothing.
          const clean = tasks.map((t) => {
            const title = String(t?.title ?? '').trim().slice(0, 200);
            if (!title || !['low', 'medium', 'high'].includes(t.priority) || !/^\d{4}-\d{2}-\d{2}$/.test(t.deadline ?? '')) throw new Error('Invalid task.');
            const status = (['todo', 'in_progress', 'completed'] as string[]).includes(t.status) ? t.status : 'todo';
            return { eventId, title, priority: t.priority, deadline: t.deadline, status, assigneeId: String(t.assigneeId ?? ''), description: t.description ? String(t.description).slice(0, 2000) : undefined } as Omit<Task, 'id' | 'createdAt'>;
          });
          const created: Task[] = clean.map((t) => ({ ...t, id: uid('t'), createdAt: now() }));
          set((s) => ({ tasks: [...created, ...s.tasks] }));
          log(actorId, 'task', `assigned ${created.length} task${created.length === 1 ? '' : 's'} for ${ev(eventId)?.title}`);
          return created.map((t) => t.id);
        },
        deleteTask: (id) => set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
        setTaskStatus: (id, status, actorId) => {
          const t = get().tasks.find((x) => x.id === id);
          set((s) => ({ tasks: s.tasks.map((x) => (x.id === id ? { ...x, status } : x)) }));
          if (status === 'completed') log(actorId, 'task', `completed “${t?.title}”`);
        },
        addTeamMember: (m) => set((s) => ({ team: [...s.team, { ...m, id: uid('tm') }] })),

        // ---------------------------------------------------------- evaluations
        saveForm: (f, actorId) => {
          const id = f.id ?? uid('f');
          const wasPublished = !!get().evaluationForms.find((x) => x.id === f.id)?.published;
          if (f.id) set((s) => ({ evaluationForms: s.evaluationForms.map((x) => (x.id === f.id ? ({ ...x, ...f } as EvaluationForm) : x)) }));
          else set((s) => ({ evaluationForms: [{ ...(f as EvaluationForm), id, createdAt: now() }, ...s.evaluationForms] }));
          log(actorId, 'evaluation', `${f.id ? 'updated' : 'created'} evaluation form for ${ev(f.eventId)?.title}`);
          if (f.published && !wasPublished) get().setFormPublished(id, true, actorId);
          return id;
        },
        deleteForm: (id) => set((s) => ({ evaluationForms: s.evaluationForms.filter((f) => f.id !== id), evaluationResponses: s.evaluationResponses.filter((r) => r.formId !== id) })),
        setFormPublished: (id, published, actorId) => {
          const f = get().evaluationForms.find((x) => x.id === id);
          if (!f) return;
          set((s) => ({ evaluationForms: s.evaluationForms.map((x) => (x.id === id ? { ...x, published } : x)) }));
          if (published) {
            const e = ev(f.eventId);
            const done = new Set(get().evaluationResponses.filter((r) => r.formId === id).map((r) => r.userId));
            get().registrations.filter((r) => r.eventId === f.eventId && r.checkedInAt && !done.has(r.userId)).forEach((r) =>
              notify(r.userId, 'evaluation', 'Evaluation open', `Share feedback on “${e?.title}” to unlock your certificate.`, '/guest/access'));
            log(actorId, 'evaluation', `published evaluation for ${e?.title}`);
          }
        },
        submitEvaluation: (formId, userId, answers) => {
          let f = get().evaluationForms.find((x) => x.id === formId);
          if (!f && formId.startsWith(DEFAULT_FEEDBACK_FORM_PREFIX)) {
            const eventId = formId.slice(DEFAULT_FEEDBACK_FORM_PREFIX.length);
            const event = ev(eventId);
            const registration = get().registrations.find((r) => r.eventId === eventId && r.userId === userId && r.status === 'approved' && r.checkedInAt);
            if (!event || !registration || get().evaluationForms.some((x) => x.eventId === eventId)) return;
            f = defaultGuestFeedbackForm(event.id, event.title, now());
            set((s) => ({ evaluationForms: [f!, ...s.evaluationForms] }));
          }
          if (!f?.published) return;
          const registration = get().registrations.find((r) => r.eventId === f!.eventId && r.userId === userId && r.status === 'approved' && r.checkedInAt);
          if (!registration) return;
          if (get().evaluationResponses.some((r) => r.formId === formId && r.userId === userId)) return;
          const submittedAnswers: Record<string, string | number> = {};
          for (const question of f.questions) {
            const value = answers?.[question.id];
            if (question.type === 'rating' && typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5) submittedAnswers[question.id] = value;
            else if (question.type === 'choice' && typeof value === 'string' && question.options?.includes(value)) submittedAnswers[question.id] = value;
            else if (question.type === 'text' && typeof value === 'string') submittedAnswers[question.id] = value.slice(0, 1000);
            if (question.required && (submittedAnswers[question.id] === undefined || submittedAnswers[question.id] === '')) {
              throw new Error('Please answer all required evaluation questions.');
            }
          }
          set((s) => ({ evaluationResponses: [{ id: uid('er'), formId, eventId: f.eventId, userId, answers: submittedAnswers, submittedAt: now() }, ...s.evaluationResponses] }));
          const e = ev(f.eventId);
          log(userId, 'evaluation', `submitted an evaluation for ${e?.title}`);
          if (isEligibleForCertificate(get(), registration).eligible && get().certificateTemplates.find((template) => template.eventId === registration.eventId)?.releasedRegistrationIds?.includes(registration.id)) {
            notify(userId, 'certificate', 'Certificate available', `Your certificate for “${e?.title}” is ready to download.`, '/guest/access');
          }
          const organizer = e && usr(e.organizerId);
          if (e && organizer) {
            const guest = usr(userId);
            const summary = f.questions
              .map((question) => `${question.label}: ${submittedAnswers[question.id] ?? 'No response'}`)
              .join('\n')
              .slice(0, 8000);
            const link = `/organizer/evaluations?event=${encodeURIComponent(e.id)}`;
            notify(e.organizerId, 'evaluation', 'New evaluation response', `${guest?.name ?? 'A participant'} submitted feedback for “${e.title}”.`, link);
            const { subject, body } = renderTemplate(get().templates, 'evaluation_response', {
              name: guest?.name ?? 'Participant',
              event: e.title,
              organizer: e.organizerName,
              link: absLink(link),
              feedback: summary,
            });
            sendMail({
              kind: 'evaluation_response',
              to: organizer.email,
              toName: organizer.name,
              guestId: userId,
              eventId: e.id,
              registrationId: registration.id,
              subject,
              body,
              link,
            });
          }
        },
        saveCertificateTemplate: (t, actorId) => {
          set((s) => ({ certificateTemplates: [t, ...s.certificateTemplates.filter((x) => x.eventId !== t.eventId)] }));
          log(actorId, 'certificate', `saved certificate template for ${ev(t.eventId)?.title}`);
        },
        notifyCertificates: (eventId, registrationIds, actorId) => {
          const e = ev(eventId);
          const state = get();
          const template = state.certificateTemplates.find((item) => item.eventId === eventId);
          if (!e || !template) throw new Error('Save a certificate template before releasing certificates.');
          const selected = new Set(Array.isArray(registrationIds) ? registrationIds.filter((id) => typeof id === 'string').slice(0, 500) : []);
          const released = new Set(template.releasedRegistrationIds ?? []);
          const emailed = new Set(state.outbox.filter((message) => message.kind === 'certificate' && message.deliveryStatus === 'sent').map((message) => message.registrationId));
          const queued = new Set(state.outbox.filter((message) => message.kind === 'certificate' && message.deliveryStatus === 'queued').map((message) => message.registrationId));
          const candidates = state.registrations.filter((r) =>
            selected.has(r.id) && r.eventId === eventId && (!released.has(r.id) || (!emailed.has(r.id) && !queued.has(r.id))) && isEligibleForCertificate(state, r).eligible,
          );
          const links: { registrationId: string; link: string }[] = [];
          const mailIds: string[] = [];

          for (const registration of candidates) {
            const guest = usr(registration.userId);
            if (!guest?.email) continue;

            const invitation = state.invitations.find((item) => item.registrationId === registration.id && !item.revokedAt);
            const savedLink = state.outbox
              .filter((message) => message.registrationId === registration.id && message.link)
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map((message) => message.link!.match(/\/(?:rsvp|guest)\/([A-Za-z0-9_-]{20,})/)?.[1])
              .find((token) => token && invitation?.tokenHash === sha256HexSync(token));

            let token = savedLink;
            if (!token) {
              const issuedAt = now();
              const { token: freshToken, inv: fresh } = makeInvitation(e, registration, issuedAt, {
                response: 'accepted',
                respondedAt: invitation?.respondedAt ?? issuedAt,
                openedAt: invitation?.openedAt ?? issuedAt,
                direct: invitation?.direct ?? registration.source === 'manual',
              });
              const next: Invitation = invitation
                ? { ...invitation, ...fresh, response: 'accepted', respondedAt: invitation.respondedAt ?? issuedAt, openedAt: invitation.openedAt ?? issuedAt, sendCount: invitation.sendCount }
                : { ...fresh, sendCount: 0 };
              set((s) => ({ invitations: [next, ...s.invitations.filter((item) => item.registrationId !== registration.id)] }));
              token = freshToken;
              if (registration.rsvp !== 'accepted') {
                set((s) => ({ registrations: s.registrations.map((item) => item.id === registration.id ? { ...item, rsvp: 'accepted' } : item) }));
              }
            }

            const link = `/guest/${token}`;
            const { subject, body } = renderTemplate(state.templates, 'certificate', {
              name: guest.name.split(' ')[0],
              event: e.title,
              date: fmtDate(e.date, 'MMMM d, yyyy'),
              organizer: e.organizerName,
              link: absLink(link),
            });
            const mail = sendMail({
              kind: 'certificate',
              to: guest.email,
              toName: guest.name,
              guestId: guest.id,
              eventId,
              registrationId: registration.id,
              subject,
              body,
              link,
            });
            mailIds.push(mail.id);
            links.push({ registrationId: registration.id, link });
            if (!released.has(registration.id)) {
              notify(guest.id, 'certificate', 'Certificate available', `Your certificate for “${e.title}” is ready to download.`, link);
            }
            released.add(registration.id);
          }

          set((s) => ({
            certificateTemplates: s.certificateTemplates.map((item) =>
              item.eventId === eventId ? { ...item, releasedRegistrationIds: [...released] } : item,
            ),
          }));
          log(actorId, 'certificate', `released ${links.length} certificates for ${e.title}`);
          return { registrationIds: links.map((item) => item.registrationId), mailIds, links };
        },

        // ---------------------------------------------------------- notifications
        notify,
        markRead: (id) => set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) })),
        markAllRead: (userId) => set((s) => ({ notifications: s.notifications.map((n) => (n.userId === userId ? { ...n, read: true } : n)) })),
        deleteNotification: (id) => set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
        clearNotifications: (userId) => set((s) => ({ notifications: s.notifications.filter((n) => n.userId !== userId) })),
        restoreNotifications: (list) => set((s) => {
          const ids = new Set(list.map((n) => n.id));
          return { notifications: [...list, ...s.notifications.filter((n) => !ids.has(n.id))].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0)) };
        }),
        log,
        }),
      };
    },
);

export type { AppNotification };
