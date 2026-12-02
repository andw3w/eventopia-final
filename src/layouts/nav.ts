import {
  LayoutDashboard, Users, CalendarRange, CalendarDays, CalendarClock, Building2, BarChart3, FileText, Settings, Bell,
  Ticket, ScanLine, UserCheck, Wallet, ListTodo, MessageSquareHeart, Award, Contact2, Wand2, Inbox, Send, Armchair, ShieldCheck, Flag,
  Megaphone, LayoutTemplate, SlidersHorizontal, ScrollText, KeyRound, Palette, Mail, type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/types';

export interface NavItem {
  label: string;
  /** Compact label for the sidebar (full `label` is kept for search, breadcrumbs, a11y hints). */
  short?: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
  mobile?: boolean;
  feature?: boolean;
  /** Badge source shown like an exponent on the icon. */
  badge?: 'notifications' | 'pending';
}
/**
 * A titled section of the sidebar. `pinned` groups render in the sidebar footer (always reachable,
 * even when the list scrolls) — used for System → Settings.
 */
export interface NavGroup { label?: string; items: NavItem[]; pinned?: boolean }

/** Navigation per staff role. Guests have no workspace (they use private RSVP / event links). */
export const NAV: Record<Role, NavGroup[]> = {
  admin: [
    { label: 'Overview', items: [
      { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, end: true, mobile: true },
    ] },
    { label: 'Platform', items: [
      { label: 'Organizers', to: '/admin/organizers', icon: Users, mobile: true, badge: 'pending' },
      { label: 'Event oversight', short: 'Oversight', to: '/admin/oversight', icon: ShieldCheck, mobile: true },
      { label: 'Moderation & support', short: 'Moderation', to: '/admin/moderation', icon: Flag },
    ] },
    { label: 'Event operations', items: [
      { label: 'All events', to: '/admin/events', icon: CalendarRange },
      { label: 'Venue bookings', short: 'Bookings', to: '/admin/bookings', icon: Building2 },
      { label: 'Pass scanner', short: 'Scanner', to: '/admin/scanner', icon: ScanLine },
    ] },
    { label: 'Communication', items: [
      { label: 'Announcements & templates', short: 'Announcements', to: '/admin/announcements', icon: Megaphone },
      { label: 'Landing & content', short: 'Content', to: '/admin/content', icon: LayoutTemplate },
      { label: 'RSVP branding', short: 'Branding', to: '/admin/branding', icon: Palette },
    ] },
    { label: 'Insights & tools', items: [
      { label: 'Reports & analytics', short: 'Analytics', to: '/admin/analytics', icon: BarChart3, mobile: true },
      { label: 'PDF reports', short: 'PDF reports', to: '/admin/reports', icon: FileText },
      { label: 'Notifications', short: 'Alerts', to: '/admin/notifications', icon: Bell, badge: 'notifications' },
    ] },
    { label: 'Administration', items: [
      { label: 'Platform settings', short: 'Platform', to: '/admin/platform', icon: SlidersHorizontal },
      { label: 'Audit log', to: '/admin/audit', icon: ScrollText },
      { label: 'Admin access levels', short: 'Access levels', to: '/admin/access', icon: KeyRound },
    ] },
    { label: 'System', pinned: true, items: [
      { label: 'Settings', to: '/admin/settings', icon: Settings },
    ] },
  ],
  organizer: [
    { label: 'Overview', items: [
      { label: 'Dashboard', to: '/organizer', icon: LayoutDashboard, end: true, mobile: true },
    ] },
    { label: 'Event management', items: [
      { label: 'Events', to: '/organizer/events', icon: CalendarRange, end: true, mobile: true },
      { label: 'Schedule & speakers', short: 'Schedule', to: '/organizer/schedule', icon: CalendarClock },
      { label: 'Calendar', to: '/organizer/calendar', icon: CalendarDays },
      { label: 'Tasks & team', short: 'Tasks', to: '/organizer/tasks', icon: ListTodo },
    ] },
    { label: 'Attendee management', items: [
      { label: 'Applications', to: '/organizer/applications', icon: Inbox, badge: 'pending', mobile: true },
      { label: 'Invitations & RSVP', short: 'Invitations', to: '/organizer/invitations', icon: Send },
      { label: 'Guest inbox', short: 'Inbox', to: '/organizer/inbox', icon: Mail, mobile: true },
      { label: 'Participants', to: '/organizer/attendees', icon: Contact2 },
      { label: 'Seating', to: '/organizer/seating', icon: Armchair },
      { label: 'Digital passes', short: 'Passes', to: '/organizer/tickets', icon: Ticket },
      { label: 'Check-in scanner', short: 'Check-in', to: '/organizer/scanner', icon: ScanLine, mobile: true, feature: true },
      { label: 'Attendance', to: '/organizer/attendance', icon: UserCheck },
      { label: 'Certificates', to: '/organizer/certificates', icon: Award },
    ] },
    { label: 'Event resources', items: [
      { label: 'Venues & providers', short: 'Venues', to: '/organizer/bookings', icon: Building2 },
      { label: 'Budget & expenses', short: 'Budget', to: '/organizer/budget', icon: Wallet },
      { label: 'Evaluations', to: '/organizer/evaluations', icon: MessageSquareHeart },
    ] },
    { label: 'Insights & tools', items: [
      { label: 'Analytics', to: '/organizer/analytics', icon: BarChart3 },
      { label: 'Workspace assistant', short: 'Assistant', to: '/organizer/assistant', icon: Wand2 },
      { label: 'Notifications', short: 'Alerts', to: '/organizer/notifications', icon: Bell, badge: 'notifications' },
    ] },
    { label: 'System', pinned: true, items: [
      { label: 'Settings', to: '/organizer/settings', icon: Settings },
    ] },
  ],
  participant: [],
};

/**
 * The single nav item that owns `pathname`: exact match for `end` items (dashboards), otherwise the
 * longest matching prefix — so a detail page like /organizer/events/42 highlights Events, and two
 * items can never be active at once.
 */
export function activeNavTo(role: Role, pathname: string): string | undefined {
  const items = flatNav(role);
  const exact = items.find((i) => i.to === pathname);
  if (exact) return exact.to;
  return items
    .filter((i) => i.to !== `/${role}` && pathname.startsWith(i.to + '/'))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrator', organizer: 'Event Organizer', participant: 'Guest' };
export const ROLE_SHORT: Record<Role, string> = { admin: 'Admin', organizer: 'Organizer', participant: 'Guest' };
export const flatNav = (role: Role) => NAV[role].flatMap((g) => g.items);
/** Group label for the breadcrumb. */
export const groupOf = (role: Role, to: string) => NAV[role].find((g) => g.items.some((i) => i.to === to))?.label;
