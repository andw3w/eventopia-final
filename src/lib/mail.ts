import type { MessageTemplate, OutboxKind } from '@/types';

/**
 * Email templates. Admins can edit these (Admin → Notifications → Templates); the store
 * renders every outgoing message through them. Placeholders: {{name}} {{event}} {{date}} {{time}}
 * {{venue}} {{organizer}} {{link}} {{reference}} {{expires}} {{feedback}}.
 * Messages are recorded in the outbox; delivery is handled by the server.
 */
export const DEFAULT_TEMPLATES: Omit<MessageTemplate, 'updatedAt'>[] = [
  { id: 'tpl-received', kind: 'application_received', name: 'Application received', subject: 'We received your application — {{event}}',
    body: 'Hi {{name}},\n\nThanks for applying to {{event}} on {{date}}. {{organizer}} reviews every application personally. Your reference is {{reference}} — you can check your status any time.\n\nWarmly,\nEventopia' },
  { id: 'tpl-invitation', kind: 'invitation', name: 'Invitation with RSVP link', subject: 'You’re invited — {{event}}',
    body: 'Hi {{name}},\n\n{{organizer}} would love to welcome you to {{event}} on {{date}} at {{time}}, {{venue}}.\n\nPlease let us know if you can make it using your private RSVP link below. It is personal to you and expires {{expires}}.\n\n{{link}}' },
  { id: 'tpl-rejected', kind: 'decision_rejected', name: 'Application not accepted', subject: 'About your application — {{event}}',
    body: 'Hi {{name}},\n\nThank you for applying to {{event}}. We’re unable to offer you a place this time — demand was high and seats are limited. We hope to welcome you at a future gathering.\n\n{{organizer}}' },
  { id: 'tpl-confirmed', kind: 'rsvp_confirmed', name: 'RSVP confirmed', subject: 'You’re confirmed — {{event}}',
    body: 'Hi {{name}},\n\nYour place at {{event}} is confirmed. Your event page holds the schedule, venue details and your QR pass:\n\n{{link}}\n\nSee you on {{date}}!' },
  { id: 'tpl-reminder', kind: 'reminder', name: 'RSVP reminder', subject: 'A gentle reminder — {{event}}',
    body: 'Hi {{name}},\n\nWe haven’t heard back about {{event}} on {{date}}. Your RSVP link is still open until {{expires}}:\n\n{{link}}' },
  { id: 'tpl-resent', kind: 'link_resent', name: 'Fresh access link', subject: 'Your link for {{event}}',
    body: 'Hi {{name}},\n\nHere is a fresh link for {{event}}. Earlier links no longer work.\n\n{{link}}' },
  { id: 'tpl-certificate', kind: 'certificate', name: 'Certificate released', subject: 'Your certificate is ready — {{event}}',
    body: 'Hi {{name}},\n\nYour certificate for {{event}} is ready. Open your private Event Passport to download it:\n\n{{link}}\n\nCongratulations,\n{{organizer}}' },
  { id: 'tpl-evaluation-response', kind: 'evaluation_response', name: 'New feedback response', subject: 'New guest feedback — {{event}}',
    body: 'A guest submitted feedback for {{event}}.\n\nParticipant: {{name}}\n\n{{feedback}}\n\nView all responses: {{link}}' },
];

export type MailVars = Partial<Record<'name' | 'event' | 'date' | 'time' | 'venue' | 'organizer' | 'link' | 'reference' | 'expires' | 'feedback', string>>;

export function renderTemplate(templates: MessageTemplate[] | undefined, kind: OutboxKind, vars: MailVars) {
  const t = templates?.find((x) => x.kind === kind) ?? DEFAULT_TEMPLATES.find((x) => x.kind === kind);
  const fill = (s: string) => s.replace(/\{\{(\w+)\}\}/g, (_, k: keyof MailVars) => vars[k] ?? '');
  return { subject: fill(t?.subject ?? ''), body: fill(t?.body ?? '') };
}

/** Absolute link for a path (what the guest would click in a real email). */
export const absLink = (path: string) => (typeof location !== 'undefined' ? `${location.origin}${path}` : path);
