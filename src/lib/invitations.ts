import type { CampusEvent, Invitation, MessageTemplate, OutboxMessage, Registration, User } from '@/types';
import { renderTemplate, absLink } from '@/lib/mail';
import { randomToken } from '@/lib/crypto';
import { sha256HexSync } from '@/lib/sha256';
import { fmtDate, fmtTime } from '@/lib/utils';

/** Default life of an RSVP invitation link. */
export const DEFAULT_INVITE_HOURS = 7 * 24;

/**
 * When an invitation issued at `issuedAt` expires (decision 3): the event's own setting (default 7 days),
 * but never later than 24 h before doors — guests need time to plan. If doors are less than 24 h away,
 * the link stays valid until doors open.
 */
export function invitationExpiry(e: Pick<CampusEvent, 'date' | 'startTime' | 'inviteExpiryHours'>, issuedAt: string) {
  const issued = new Date(issuedAt).getTime();
  const doors = new Date(`${e.date}T${e.startTime || '09:00'}:00`).getTime();
  const wanted = issued + (e.inviteExpiryHours ?? DEFAULT_INVITE_HOURS) * 3600_000;
  let cap = doors - 24 * 3600_000;
  if (cap <= issued) cap = doors;
  return new Date(Math.max(issued, Math.min(wanted, cap))).toISOString();
}

/** Issue a live invitation for a registration . */
export function makeInvitation(e: CampusEvent, r: Registration, issuedAt: string, extra?: Partial<Invitation>) {
  const token = randomToken();
  const inv: Invitation = {
    id: `inv-${r.id}`, registrationId: r.id, eventId: e.id, guestId: r.userId, tokenHash: sha256HexSync(token),
    issuedAt, expiresAt: invitationExpiry(e, issuedAt), sendCount: 1, ...extra,
  };
  return { token, inv };
}

export function invitationMail(templates: MessageTemplate[], e: CampusEvent, g: User, r: Registration, token: string, inv: Invitation, venue?: string, kind: 'invitation' | 'reminder' | 'link_resent' = 'invitation'): Omit<OutboxMessage, 'id' | 'createdAt'> {
  const link = absLink(`/rsvp/${token}`);
  const { subject, body } = renderTemplate(templates, kind, {
    name: g.name.split(' ')[0], event: e.title, date: fmtDate(e.date, 'EEEE d MMMM'), time: fmtTime(e.startTime), venue: venue ?? 'the venue',
    organizer: e.organizerName, link, reference: r.reference, expires: fmtDate(inv.expiresAt.slice(0, 10), 'd MMM yyyy'),
  });
  return { kind, to: g.email, toName: g.name, guestId: g.id, eventId: e.id, registrationId: r.id, subject, body, link: `/rsvp/${token}` };
}
