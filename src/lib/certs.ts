import type { CertificateTemplate, Registration } from '@/types';
import type { DataSnapshot } from '@/types';
import type { CertificateData } from '@/lib/pdf';
import { verifyCodeFor } from '@/components/event/CertificatePreview';
import { fmtDate } from '@/lib/utils';

type S = Pick<DataSnapshot, 'events' | 'users' | 'venues' | 'certificateTemplates'>;

export const defaultTemplate = (eventId: string, title: string, organizer: string): CertificateTemplate => ({
  eventId, title: 'Certificate of Participation', subtitle: 'is proudly presented to', body: `for actively participating in ${title}`,
  signatory1: organizer, signatory1Title: 'Event Organizer', signatory2: '', signatory2Title: '', style: 'classic', requireEvaluation: true,
});

/** Build the data needed to render/print a certificate for a registration. */
export function certDataFor(s: S, reg: Registration, tplOverride?: CertificateTemplate, participantOverride?: string): CertificateData | null {
  const e = s.events.find((x) => x.id === reg.eventId);
  if (!e) return null;
  const tpl = tplOverride ?? s.certificateTemplates.find((t) => t.eventId === e.id);
  if (!tpl) return null;
  const u = s.users.find((x) => x.id === reg.userId);
  const v = s.venues.find((x) => x.id === e.venueId);
  return {
    participant: participantOverride ?? u?.name ?? 'Participant', eventTitle: e.title, eventDate: fmtDate(e.date, 'MMMM d, yyyy'), venue: v?.name ?? 'venue',
    title: tpl.title, subtitle: tpl.subtitle, body: tpl.body, signatory1: tpl.signatory1, signatory1Title: tpl.signatory1Title, signatory2: tpl.signatory2, signatory2Title: tpl.signatory2Title,
    style: tpl.style, verifyCode: verifyCodeFor(reg.id, e.id),
  };
}

export function isCertificateReleased(s: Pick<DataSnapshot, 'certificateTemplates'>, reg: Registration): boolean {
  return !!s.certificateTemplates.find((template) => template.eventId === reg.eventId)?.releasedRegistrationIds?.includes(reg.id);
}

/** Look up a certificate code in the loaded workspace data. */
export function verifyCertificate(s: S & Pick<DataSnapshot, 'registrations'>, code: string) {
  const c = code.trim().toUpperCase().replace(/^EVENTOPIA-CERT\|/, '').split('|')[0];
  const reg = s.registrations.find((r) => r.status === 'approved' && r.checkedInAt && verifyCodeFor(r.id, r.eventId) === c);
  if (!reg) return null;
  return { reg, event: s.events.find((e) => e.id === reg.eventId), user: s.users.find((u) => u.id === reg.userId) };
}
