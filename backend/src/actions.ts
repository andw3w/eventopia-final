/**
 * The action pipeline (`POST /actions/:name`).
 *
 * The browser applies a change locally and then sends the exact call (`args`) plus its local return value
 * (`result`, which carries ids it generated). Here we:
 *   1. validate the action name and authorise it (public / staff / admin / event ownership);
 *   2. replace any client-supplied actor id with the real signed-in user;
 *   3. replay an idempotent answer when the same Idempotency-Key arrives again;
 *   4. run the app's own store action;
 *   5. adopt the browser's generated ids/tokens so both sides refer to the same rows;
 *   6. persist only the rows that changed, in one transaction.
 *
 * Everything is serialised (see mutex.ts) so concurrent requests cannot reorder writes.
 */
import type { Persistence, Row, Upsert, DeleteOp, IdempotencyRow } from './store/types';
import * as domain from './domain';
import { DATA_KEYS } from './domain';
import { sha256Hex } from './crypto';
import { serialize } from './mutex';
import { deliverOutbox } from './mailer';
import { sendSetPasswordCode } from './staff-invite';

export interface ActionReply {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

export interface ActionRequestUser {
  id: string;
  email: string;
  role: 'admin' | 'organizer' | 'participant';
  status: 'active' | 'suspended';
}

/** Actions anyone may call. Each one is authorised by the token/reference in its own arguments. */
const PUBLIC_ACTIONS = new Set([
  'apply',
  'respondInvitation',
  'updateDietary',
  'requestAccessLink',
  'cancelRegistration',
  'submitEvaluation',
  'lookupInvitation',
  'reportEvent',
  'contactHost',
]);

/** Actions only an admin account may call. */
const ADMIN_ACTIONS = new Set([
  'addUser',
  'deleteUser',
  'bulkUpdateUsers',
  'setUserStatus',
  'reviewOrganizer',
  'setAdminLevel',
  'adminSetEventStatus',
  'handleReport',
  'saveAnnouncement',
  'sendAnnouncement',
  'deleteAnnouncement',
  'saveTemplate',
  'resetTemplate',
  'replyTicket',
  'setTicketStatus',
  'updatePlatform',
]);

/** Local-only actions: never accepted over HTTP. */
const NEVER = new Set(['hydrate', 'merge', 'clearData', 'notify', 'log', 'sendMail']);

/** Argument position of the acting user for each action that takes one. Always replaced server-side. */
const ACTOR_ARG: Record<string, number> = {
  addUser: 1,
  updateUser: 2,
  bulkUpdateUsers: 2,
  deleteUser: 1,
  createEvent: 1,
  updateEvent: 2,
  deleteEvent: 1,
  togglePublish: 1,
  bulkDecide: 2,
  bulkCheckIn: 1,
  cancelRegistration: 1,
  decideRegistration: 2,
  manualRegister: 2,
  saveSession: 1,
  deleteSession: 1,
  checkIn: 2,
  undoCheckIn: 1,
  scanTicket: 3,
  saveVenue: 1,
  deleteVenue: 1,
  requestReservation: 1,
  setReservationStatus: 2,
  setBudget: 2,
  saveExpense: 1,
  deleteExpense: 1,
  saveTask: 1,
  createTasksBatch: 2,
  setTaskStatus: 2,
  saveForm: 1,
  setFormPublished: 2,
  saveCertificateTemplate: 1,
  notifyCertificates: 2,
  issueInvitation: 1,
  inviteGuests: 2,
  revokeInvitation: 1,
  markInboxMessageRead: 1,
  autoSeat: 1,
  clearSeating: 1,
  handleReport: 3,
  adminSetEventStatus: 3,
  setUserStatus: 3,
  reviewOrganizer: 2,
  setAdminLevel: 2,
  saveAnnouncement: 1,
  sendAnnouncement: 1,
  deleteAnnouncement: 1,
  saveTemplate: 1,
  resetTemplate: 1,
  replyTicket: 2,
  setTicketStatus: 2,
  updatePlatform: 1,
};

/** Profile fields anyone may change on their own account (everything else is admin-only). */
const SELF_FIELDS = new Set(['name', 'phone', 'department', 'bio', 'avatar', 'jobTitle', 'interests']);

const FORBIDDEN = 'You don’t have access to this.';

const state = domain.state;

/* ------------------------------------------------------------------ authorisation */

function eventIdsTouched(name: string, args: any[]): string[] {
  const current = state();
  const eventOf = (collection: string, id: unknown) => current[collection].find((row: Row) => row.id === id)?.eventId;
  const list = (value: unknown) => (Array.isArray(value) ? value : []);
  const only = (values: Array<unknown>) => values.filter(Boolean).map(String);

  switch (name) {
    case 'updateEvent':
    case 'deleteEvent':
    case 'togglePublish':
    case 'setBudget':
    case 'createTasksBatch':
    case 'inviteGuests':
    case 'addTable':
    case 'addTablesBatch':
    case 'notifyCertificates':
    case 'autoSeat':
    case 'clearSeating':
    case 'register':
    case 'manualRegister':
      return only([args[0]]);

    case 'requestReservation':
    case 'saveCertificateTemplate':
      return only([args[0]?.eventId]);

    // Edits keep their existing event: check both sides so a row cannot be moved into (or out of) another
    // organizer's event by supplying a different eventId with a known record id.
    case 'saveSession':
      return only([args[0]?.id && eventOf('sessions', args[0].id), args[0]?.eventId]);
    case 'saveExpense':
      return only([args[0]?.id && eventOf('expenses', args[0].id), args[0]?.eventId]);
    case 'saveForm':
      return only([args[0]?.id && eventOf('evaluationForms', args[0].id), args[0]?.eventId]);

    case 'decideRegistration':
    case 'cancelRegistration':
    case 'checkIn':
    case 'undoCheckIn':
    case 'issueInvitation':
      return only([eventOf('registrations', args[0])]);

    case 'assignTable':
      // The guest and the destination table must both belong to an event the caller owns.
      return only([eventOf('registrations', args[0]), args[1] ? eventOf('tables', args[1]) : undefined]);

    case 'bulkDecide':
    case 'bulkCheckIn':
      return only(list(args[0]).map((id) => eventOf('registrations', id)));

    case 'deleteSession':
    case 'adjustSessionCount':
      return only([eventOf('sessions', args[0])]);

    case 'setReservationStatus':
      return only([eventOf('reservations', args[0])]);

    case 'deleteExpense':
      return only([eventOf('expenses', args[0])]);

    case 'saveTask':
      return only([args[0]?.id && eventOf('tasks', args[0].id), args[0]?.eventId]);

    case 'setTaskStatus':
    case 'deleteTask':
      return only([eventOf('tasks', args[0])]);

    case 'setFormPublished':
    case 'deleteForm':
      return only([eventOf('evaluationForms', args[0])]);

    case 'updateTable':
      return only([eventOf('tables', args[0]), args[1]?.eventId]);
    case 'deleteTable':
      return only([eventOf('tables', args[0])]);

    case 'revokeInvitation':
      return only([eventOf('invitations', args[0])]);
    case 'markInboxMessageRead':
      return only([eventOf('inboxMessages', args[0])]);

    case 'scanTicket':
      return args[1] ? only([args[1]]) : [];

    default:
      return [];
  }
}

function ownsEvents(eventIds: string[], user: ActionRequestUser): boolean {
  for (const id of eventIds) {
    const event = state().events.find((candidate: Row) => candidate.id === id);
    // A reference to a row that no longer exists is harmless (the action will no-op or fail validation).
    if (event && event.organizerId !== user.id) return false;
  }
  return true;
}

function authorise(name: string, args: any[], user: ActionRequestUser | null): ActionReply | null {
  if (PUBLIC_ACTIONS.has(name)) {
    // Public actions are authorised by the secret in their arguments. Most carry an RSVP token; these two
    // carry ids the visitor only learns from a successful status lookup or guest link, so check the pairing.
    if (name === 'cancelRegistration') {
      const registration = state().registrations.find((row: Row) => row.id === args[0]);
      if (!registration || registration.userId !== args[1]) return { status: 404, body: { message: 'Not found.' } };
    }
    if (name === 'submitEvaluation') {
      const form = state().evaluationForms.find((row: Row) => row.id === args[0]);
      const formId = String(args[0] ?? '');
      const fallbackEventId = formId.startsWith('eventopia-feedback-') ? formId.slice('eventopia-feedback-'.length) : '';
      const fallbackAllowed = !form && !!fallbackEventId && !state().evaluationForms.some((row: Row) => row.eventId === fallbackEventId);
      const eventId = form?.eventId ?? (fallbackAllowed ? fallbackEventId : '');
      const registration = eventId
        ? state().registrations.find((row: Row) =>
          row.eventId === eventId && row.userId === args[1] && row.status === 'approved' && row.checkedInAt &&
          row.rsvp !== 'invited' && row.rsvp !== 'declined',
        )
        : undefined;
      if ((!form?.published && !fallbackAllowed) || !registration) return { status: 404, body: { message: 'Not found.' } };
    }
    return null;
  }
  if (!user) return { status: 401, body: { message: 'Please sign in to continue.' } };
  if (ADMIN_ACTIONS.has(name) && user.role !== 'admin') return { status: 403, body: { message: FORBIDDEN } };

  if (name === 'updateUser') {
    if (user.role === 'admin') return null;
    const id = args[0];
    const patch = args[1] && typeof args[1] === 'object' ? args[1] : {};
    if (id !== user.id || Object.keys(patch).some((field) => !SELF_FIELDS.has(field))) {
      return { status: 403, body: { message: FORBIDDEN } };
    }
    return null;
  }

  // Notification rows belong to one user; a non-admin may only touch their own.
  if (name === 'markRead' || name === 'deleteNotification') {
    if (user.role === 'admin') return null;
    const row = state().notifications.find((notification: Row) => notification.id === args[0]);
    if (row && row.userId !== user.id) return { status: 403, body: { message: FORBIDDEN } };
    return null;
  }
  if (name === 'markAllRead' || name === 'clearNotifications') {
    if (user.role === 'admin') return null;
    if (args[0] !== user.id) return { status: 403, body: { message: FORBIDDEN } };
    return null;
  }
  if (name === 'restoreNotifications') {
    if (user.role === 'admin') return null;
    const rows = Array.isArray(args[0]) ? args[0] : [];
    if (rows.some((row: Row) => row?.userId !== user.id)) return { status: 403, body: { message: FORBIDDEN } };
    return null;
  }

  if (user.role === 'admin') return null;

  // Venues: any staff member may add one; changing or removing one is admin-only.
  if (name === 'deleteVenue' || (name === 'saveVenue' && args[0]?.id)) {
    return { status: 403, body: { message: 'Only an administrator can change or remove a venue.' } };
  }

  // Event-scoped staff actions only apply to the organizer's own events.
  if (!ownsEvents(eventIdsTouched(name, args), user)) return { status: 403, body: { message: FORBIDDEN } };

  return null;
}

/* ------------------------------------------------------------------ generated ids */

/** Values the app generates at random: record ids, ticket codes, references, RSVP tokens inside links. */
const generated = (value: string) =>
  /^[a-z]+(?:-[a-z]+)*-[a-z0-9]{10}$/.test(value) ||
  /^EV-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(value) ||
  /^EVT-[A-Z0-9]{6}$/.test(value);

/** Walk the server result next to the browser's and collect values the browser generated instead. */
function collectRenames(serverValue: unknown, clientValue: unknown, out = new Map<string, string>()): Map<string, string> {
  if (typeof serverValue === 'string' && typeof clientValue === 'string') {
    if (serverValue === clientValue) return out;
    const serverLink = serverValue.match(/\/(?:rsvp|guest)\/([A-Za-z0-9_-]{20,})/);
    const clientLink = clientValue.match(/\/(?:rsvp|guest)\/([A-Za-z0-9_-]{20,})/);
    if (serverLink && clientLink) {
      out.set(serverLink[1], clientLink[1]);
      out.set(sha256Hex(serverLink[1]), sha256Hex(clientLink[1]));
    } else if (generated(serverValue) && generated(clientValue)) {
      out.set(serverValue, clientValue);
    }
    return out;
  }
  if (serverValue && clientValue && typeof serverValue === 'object' && typeof clientValue === 'object') {
    if (Array.isArray(serverValue) && Array.isArray(clientValue)) {
      serverValue.forEach((value, index) => {
        if (index < clientValue.length) collectRenames(value, clientValue[index], out);
      });
    } else {
      for (const key of Object.keys(serverValue as Record<string, unknown>)) {
        if (key in (clientValue as Record<string, unknown>)) {
          collectRenames((serverValue as Record<string, unknown>)[key], (clientValue as Record<string, unknown>)[key], out);
        }
      }
    }
  }
  return out;
}

/** Adopt the ids the browser created, so later calls refer to the same records. */
function adoptBrowserIds(serverResult: unknown, browserResult: unknown): void {
  const renames = collectRenames(serverResult, browserResult);
  if (!renames.size) return;
  let text = JSON.stringify(Object.fromEntries(DATA_KEYS.map((key) => [key, state()[key]])));
  for (const [from, to] of renames) text = text.split(from).join(to);
  state().hydrate(JSON.parse(text));
}

/* ------------------------------------------------------------------ persistence diff */

function diffSnapshots(before: Record<string, Row[]>, after: Record<string, Row[]>): { upserts: Upsert[]; deletes: DeleteOp[] } {
  const upserts: Upsert[] = [];
  const deletes: DeleteOp[] = [];

  for (const collection of DATA_KEYS) {
    const oldRows = before[collection] ?? [];
    const newRows = after[collection] ?? [];
    if (oldRows === newRows) continue;

    const previous = new Map(oldRows.map((row) => [domain.keyOf(row), row]));
    const seen = new Set<string>();
    for (const row of newRows) {
      const id = domain.keyOf(row);
      seen.add(id);
      const old = previous.get(id);
      if (!old || JSON.stringify(old) !== JSON.stringify(row)) upserts.push({ collection, id, data: row });
    }
    // The activity log is append-only history: the store keeps only the newest 300 in memory, but the
    // database keeps every entry (the paged endpoint reads it from there).
    if (collection === 'activities') continue;
    for (const row of oldRows) {
      const id = domain.keyOf(row);
      if (!seen.has(id)) deletes.push({ collection, id });
    }
  }

  return { upserts, deletes };
}

/* ------------------------------------------------------------------ execution */

export async function runAction(
  store: Persistence,
  name: string,
  body: { args?: unknown; result?: unknown },
  idempotencyKey: string,
  user: ActionRequestUser | null,
): Promise<ActionReply> {
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) return { status: 404, body: { message: 'Unknown action.' } };

  const fn = (state() as Record<string, unknown>)[name];
  if (NEVER.has(name) || typeof fn !== 'function') return { status: 404, body: { message: 'Unknown action.' } };

  const args: any[] = Array.isArray(body.args) ? structuredClone(body.args) : [];

  const denied = authorise(name, args, user);
  if (denied) return denied;

  if (user && name in ACTOR_ARG) args[ACTOR_ARG[name]] = user.id;

  // Ownership fields the browser must not choose for itself.
  if (user && user.role !== 'admin') {
    if (name === 'createEvent' && args[0] && typeof args[0] === 'object') args[0] = { ...args[0], organizerId: user.id };
    if (name === 'updateEvent' && args[1]?.organizerId && args[1].organizerId !== user.id) {
      return { status: 403, body: { message: FORBIDDEN } };
    }
    if (name === 'updateUser') args[2] = undefined; // self-service profile edit: no admin audit entry
  }

  return serialize(async () => {
    const key = idempotencyKey.trim();
    let idempotency: IdempotencyRow | undefined;

    if (key) {
      if (!/^[A-Za-z0-9._:-]{8,100}$/.test(key)) {
        return { status: 422, body: { message: 'Invalid Idempotency-Key.' } };
      }
      const fingerprint = sha256Hex(`${name}\n${JSON.stringify(args)}`);
      const existing = await store.getIdempotency(user?.id ?? 'anon', key);
      if (existing) {
        if (existing.fingerprint !== fingerprint) {
          return { status: 422, body: { message: 'This Idempotency-Key was already used for a different request.' } };
        }
        return { status: existing.status_code, body: existing.response, headers: { 'Idempotent-Replayed': 'true' } };
      }
      idempotency = {
        user_id: user?.id ?? 'anon',
        key,
        action: name,
        fingerprint,
        status_code: 200,
        response: {},
        expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      };
    }

    const before = Object.fromEntries(DATA_KEYS.map((key) => [key, state()[key]])) as Record<string, Row[]>;
    const beforeOutbox = new Set(before.outbox.map((message) => message.id));
    const beforeUsers = new Set(before.users.map((user) => user.id));

    let output: unknown;
    try {
      output = (fn as (...input: unknown[]) => unknown)(...args);
    } catch (error) {
      console.error(`[action] ${name} failed:`, (error as Error)?.message ?? error);
      // A half-applied action must never linger in memory.
      await domain.reload(store);
      if (idempotency) {
        const failure = { ...idempotency, status_code: 400, response: { message: 'That change couldn’t be applied.' } };
        await store.commit([], [], failure);
      }
      return { status: 400, body: { message: 'That change couldn’t be applied.' } };
    }

    adoptBrowserIds(output, body.result);

    const after = Object.fromEntries(DATA_KEYS.map((key) => [key, state()[key]])) as Record<string, Row[]>;
    const { upserts, deletes } = diffSnapshots(before, after);
    const freshMail = after.outbox.filter((message) => !beforeOutbox.has(message.id));

    try {
      await store.commit(upserts, deletes, idempotency);
    } catch (error) {
      console.error(`[action] ${name}: could not persist (rolling the in-memory state back):`, (error as Error).message);
      await domain.reload(store);
      throw error;
    }

    if (freshMail.length) {
      const deliveryResults = await deliverOutbox(freshMail.map((message) => ({
        to: message.to,
        toName: message.toName,
        subject: message.subject,
        body: message.body,
      })));
      const completedAt = new Date().toISOString();
      const delivered = new Map<string, Row>();
      freshMail.forEach((message, index) => {
        const result = deliveryResults[index] ?? { status: 'failed' as const, reason: 'smtp_failed' as const };
        delivered.set(String(message.id), {
          ...message,
          deliveryStatus: result.status,
          deliveryError: result.status === 'failed' ? result.reason : undefined,
          deliveredAt: result.status === 'sent' ? completedAt : undefined,
        });
      });
      const outbox = state().outbox.map((message: Row) => delivered.get(String(message.id)) ?? message);
      try {
        await store.commit([...delivered.values()].map((message) => ({ collection: 'outbox', id: String(message.id), data: message })), []);
      } catch (error) {
        console.error('[action] email delivery status could not be persisted:', (error as Error).message);
      }
      state().hydrate({ outbox });
    }

    // Accounts created by an admin have no password yet: send a one-time set-password code.
    if (name === 'addUser') {
      for (const user of after.users) {
        if (beforeUsers.has(user.id) || user.role === 'participant') continue;
        void sendSetPasswordCode(store, user).catch((error) =>
          console.error('[actions] could not send the set-password email:', (error as Error).message),
        );
      }
    }

    return { status: 200, body: {} };
  });
}
