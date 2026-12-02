import type { MessageTemplate, PlatformSettings } from '@/types';
import { DEFAULT_TEMPLATES } from '@/lib/mail';

/** Built-in platform settings, used until the server provides its own (an empty store has none). */
export const defaultPlatform = (): PlatformSettings => ({
  id: 'platform',
  heroEyebrow: 'events this season',
  heroSubtitle: 'Discover and host memorable events from intimate dinners to community celebrations.',
  featuredEventIds: [],
  disabledCategories: [],
  policies: { requireOrganizerReview: true, maxCapacity: 1500, allowInviteOnly: true, reportAutoHide: 3, guestDataRetentionDays: 365 },
  integrations: [
    { id: 'email', name: 'Transactional email', description: 'Deliver invitations and RSVP links by email.', enabled: false },
    { id: 'calendar', name: 'Calendar files (.ics)', description: 'Let guests add events to their calendar.', enabled: false },
    { id: 'payments', name: 'Payments', description: 'Collect ticket fees at RSVP.', enabled: false },
    { id: 'sso', name: 'Single sign-on for staff', description: 'Google / Microsoft sign-in for organizers.', enabled: false },
    { id: 'webhooks', name: 'Webhooks', description: 'Notify external systems when guests RSVP or check in.', enabled: false },
  ],
  updatedAt: new Date().toISOString(),
});

export const DEFAULT_PLATFORM: PlatformSettings = defaultPlatform();
const BUILT_IN_TEMPLATES: MessageTemplate[] = DEFAULT_TEMPLATES.map((t) => ({ ...t, updatedAt: '' }));

/** Stored settings, or the built-in defaults when the server hasn't provided any. */
export const platformOf = (rows: PlatformSettings[] | undefined) => rows?.[0] ?? DEFAULT_PLATFORM;

/** Email templates: the built-in set with any server-saved edits laid over it (stable identity when unchanged). */
let lastIn: MessageTemplate[] | null = null, lastOut: MessageTemplate[] = BUILT_IN_TEMPLATES;
export function templatesOf(saved: MessageTemplate[]) {
  if (saved === lastIn) return lastOut;
  lastIn = saved;
  lastOut = BUILT_IN_TEMPLATES.map((d) => saved.find((x) => x.id === d.id) ?? d).concat(saved.filter((x) => !BUILT_IN_TEMPLATES.some((d) => d.id === x.id)));
  return lastOut;
}
