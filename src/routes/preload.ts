/**
 * Route chunk preloading. Hovering or focusing a sidebar item starts fetching that page's code, so by
 * the time the click lands the page usually renders without a loading state. These are the same
 * dynamic imports App.tsx lazy-loads (Vite dedupes them into one chunk each).
 */
const LOADERS: [prefix: string, load: () => Promise<unknown>][] = [
  ['/organizer/applications', () => import('@/pages/organizer/Applications')],
  ['/organizer/invitations', () => import('@/pages/organizer/Invitations')],
  ['/organizer/inbox', () => import('@/pages/organizer/Inbox')],
  ['/organizer/seating', () => import('@/pages/organizer/Seating')],
  ['/organizer/tickets', () => import('@/pages/organizer/Tickets')],
  ['/organizer/attendance', () => import('@/pages/organizer/Attendance')],
  ['/organizer/tasks', () => import('@/pages/organizer/Tasks')],
  ['/organizer/evaluations', () => import('@/pages/organizer/Evaluations')],
  ['/organizer/certificates', () => import('@/pages/organizer/Certificates')],
  ['/organizer/assistant', () => import('@/pages/organizer/Assistant')],
  ['/admin/organizers', () => import('@/pages/admin/Organizers')],
  ['/admin/oversight', () => import('@/pages/admin/Oversight')],
  ['/admin/moderation', () => import('@/pages/admin/Moderation')],
  ['/admin/announcements', () => import('@/pages/admin/Announcements')],
  ['/admin/content', () => import('@/pages/admin/Content')],
  ['/admin/branding', () => import('@/pages/admin/Branding')],
  ['/admin/platform', () => import('@/pages/admin/Platform')],
  ['/admin/audit', () => import('@/pages/admin/Audit')],
  ['/admin/access', () => import('@/pages/admin/Access')],
  ['/admin/reports', () => import('@/pages/admin/Reports')],
  ['/admin/users', () => import('@/pages/admin/Users')],
  ['/schedule', () => import('@/pages/studio/MasterSchedule')],
  ['/attendees', () => import('@/pages/studio/Attendees')],
  ['/budget', () => import('@/pages/studio/BudgetLedger')],
  ['/analytics', () => import('@/pages/studio/Analytics')],
  ['/scanner', () => import('@/pages/studio/Scanner')],
  ['/mobile', () => import('@/pages/studio/MobileCompanion')],
  ['/events', () => import('@/pages/shared/EventsManage')],
  ['/calendar', () => import('@/pages/shared/CalendarPage')],
  ['/bookings', () => import('@/pages/shared/Venues')],
  ['/notifications', () => import('@/pages/shared/NotificationsPage')],
  ['/settings', () => import('@/pages/shared/SettingsPage')],
];
const done = new Set<string>();

export function preloadRoute(to: string) {
  if (done.has(to)) return;
  done.add(to);
  if (to === '/organizer') { void import('@/pages/organizer/Dashboard').catch(() => done.delete(to)); return; }
  if (to === '/admin') { void import('@/pages/admin/AdminHome').catch(() => done.delete(to)); return; }
  const tail = to.replace(/^\/(organizer|admin)/, '');
  const hit = LOADERS.find(([p]) => to.startsWith(p)) ?? LOADERS.find(([p]) => p === tail);
  if (hit) void hit[1]().catch(() => done.delete(to)); // a failed fetch can be retried on the next hover
}

/** Any route (workspace, public, guest, auth) → start fetching its page chunk. Used while a route's
 *  skeleton is on screen so the page is ready the moment the skeleton ends. */
const PATHS: [RegExp, () => Promise<unknown>][] = [
  [/^\/$/, () => import('@/pages/Landing')],
  [/^\/(login|signup)$/, () => import('@/pages/auth/Login')],
  [/^\/forgot-password$/, () => import('@/pages/auth/ForgotPassword')],
  [/^\/events$/, () => import('@/pages/public/Events')],
  [/^\/events\/[^/]+\/apply$/, () => import('@/pages/public/Apply')],
  [/^\/events\/[^/]+$/, () => import('@/pages/public/EventDetail')],
  [/^\/status$/, () => import('@/pages/public/Status')],
  [/^\/privacy$/, () => import('@/pages/public/Privacy')],
  [/^\/rsvp\//, () => import('@/pages/guest/Rsvp')],
  [/^\/guest\/access$/, () => import('@/pages/guest/GuestAccess')],
  [/^\/guest\//, () => import('@/pages/guest/GuestHub')],
  [/^\/(organizer|admin)\/events\/(new|[^/]+\/edit)$/, () => import('@/pages/shared/EventEditor')],
  [/^\/(organizer|admin)\/events\/[^/]+$/, () => import('@/pages/shared/EventManageDetail')],
];
export function preloadPath(pathname: string) {
  const p = pathname.replace(/\/$/, '') || '/';
  const hit = PATHS.find(([re]) => re.test(p));
  if (hit) { void hit[1]().catch(() => undefined); return; }
  preloadRoute(p);
}
