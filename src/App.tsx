import { MotionProvider } from '@/animations/MotionProvider';
import { lazy, Suspense, useEffect } from 'react';
import { PublicSkeleton, SuspenseReveal, RouteGate } from '@/components/skeletons/RouteSkeleton';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { loadShell } from '@/routes/shell';
import { RequireRole } from '@/routes/RequireRole';
import { Toaster } from '@/components/ui/Toaster';
import { ConfirmHost } from '@/components/ui/Modal';
import { useUI } from '@/store/ui';
import { LogoMark } from '@/components/brand/Logo';
import { useIsDark } from '@/components/ui/Charts';
import { loadRouteData } from '@/store/session';
import { Landing } from '@/routes/landing';
import { markAppMounted } from '@/boot';
import { SignOutHost } from '@/components/brand/SignOut';

// Workspace shell: separate chunk (see routes/shell.ts).
const AppShell = lazy(() => loadShell().then((m) => ({ default: m.AppShell })));

const Login = lazy(() => import('@/pages/auth/Login'));
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'));
const NotFound = lazy(() => import('@/pages/NotFound'));

const PublicEvents = lazy(() => import('@/pages/public/Events'));
const PublicEventDetail = lazy(() => import('@/pages/public/EventDetail'));
const PublicApply = lazy(() => import('@/pages/public/Apply'));
const PublicStatus = lazy(() => import('@/pages/public/Status'));
const PrivacyPage = lazy(() => import('@/pages/public/Privacy'));
const RsvpPage = lazy(() => import('@/pages/guest/Rsvp'));
const GuestHub = lazy(() => import('@/pages/guest/GuestHub'));
const GuestAccess = lazy(() => import('@/pages/guest/GuestAccess'));
const LegacyEventRedirect = lazy(() => import('@/pages/public/LegacyEventRedirect'));

const Users = lazy(() => import('@/pages/admin/Users'));
const Reports = lazy(() => import('@/pages/admin/Reports'));

const EventsManage = lazy(() => import('@/pages/shared/EventsManage'));
const EventEditor = lazy(() => import('@/pages/shared/EventEditor'));
const EventManageDetail = lazy(() => import('@/pages/shared/EventManageDetail'));
const CalendarPage = lazy(() => import('@/pages/shared/CalendarPage'));
const Venues = lazy(() => import('@/pages/shared/Venues'));
const NotificationsPage = lazy(() => import('@/pages/shared/NotificationsPage'));
const SettingsPage = lazy(() => import('@/pages/shared/SettingsPage'));

const Tickets = lazy(() => import('@/pages/organizer/Tickets'));
const Attendance = lazy(() => import('@/pages/organizer/Attendance'));
const Tasks = lazy(() => import('@/pages/organizer/Tasks'));
const Evaluations = lazy(() => import('@/pages/organizer/Evaluations'));
const Certificates = lazy(() => import('@/pages/organizer/Certificates'));
const Assistant = lazy(() => import('@/pages/organizer/Assistant'));


const OrganizerDashboard = lazy(() => import('@/pages/organizer/Dashboard'));
const Applications = lazy(() => import('@/pages/organizer/Applications'));
const Invitations = lazy(() => import('@/pages/organizer/Invitations'));
const OrganizerInbox = lazy(() => import('@/pages/organizer/Inbox'));
const Seating = lazy(() => import('@/pages/organizer/Seating'));
const AdminHome = lazy(() => import('@/pages/admin/AdminHome'));
const AdminOrganizers = lazy(() => import('@/pages/admin/Organizers'));
const AdminOversight = lazy(() => import('@/pages/admin/Oversight'));
const AdminModeration = lazy(() => import('@/pages/admin/Moderation'));
const AdminAnnouncements = lazy(() => import('@/pages/admin/Announcements'));
const AdminContent = lazy(() => import('@/pages/admin/Content'));
const AdminBranding = lazy(() => import('@/pages/admin/Branding'));
const AdminPlatform = lazy(() => import('@/pages/admin/Platform'));
const AdminAudit = lazy(() => import('@/pages/admin/Audit'));
const AdminAccess = lazy(() => import('@/pages/admin/Access'));
const MasterSchedule = lazy(() => import('@/pages/studio/MasterSchedule'));
const Attendees = lazy(() => import('@/pages/studio/Attendees'));
const BudgetLedger = lazy(() => import('@/pages/studio/BudgetLedger'));
const Analytics = lazy(() => import('@/pages/studio/Analytics'));
const StudioScanner = lazy(() => import('@/pages/studio/Scanner'));
const MobileCompanion = lazy(() => import('@/pages/studio/MobileCompanion'));

/** Top-level fallback: a page-shaped skeleton for public/guest/auth routes; the brand loader otherwise. */
function RouteFallback() {
  const { pathname } = useLocation();
  if (/^\/(admin|organizer)(\/|$)/.test(pathname)) return <FullScreenLoader />;
  // PublicSkeleton renders a plain canvas for "/" — the landing page never gets a skeleton.
  return <PublicSkeleton pathname={pathname} />;
}

function FullScreenLoader() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg" role="status" aria-label="Loading Eventopia">
      <div className="flex flex-col items-center gap-3">
        <LogoMark size={56} animated />
        <p className="eyebrow">Loading Eventopia</p>
      </div>
    </div>
  );
}

function usePreferences() {
  const { textScale, highContrast, reduceMotion, density } = useUI();
  const dark = useIsDark();
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', dark);
    root.classList.toggle('hc', highContrast);
    root.classList.toggle('reduce-motion', reduceMotion);
    root.dataset.text = textScale;
    root.classList.toggle('compact', density === 'compact');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0F100D' : '#F2EDEB');
  }, [dark, textScale, highContrast, reduceMotion, density]);
}

/** Every route of the app. Workspace routes gate their own content (inside AppShell, so the sidebar and
 *  top bar stay put); all other pages are gated here. */
function AppRoutes() {
  return (
    <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Public site — no account needed */}
        <Route path="/events" element={<PublicEvents />} />
        <Route path="/events/:slug" element={<PublicEventDetail />} />
        <Route path="/events/:slug/apply" element={<PublicApply />} />
        <Route path="/status" element={<PublicStatus />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/rsvp/:token" element={<RsvpPage />} />
        <Route path="/guest/access" element={<GuestAccess />} />
        <Route path="/guest/:token" element={<GuestHub />} />
        {/* Old guest-workspace event URLs (IDs) now live on the public site under slugs */}
        <Route path="/participant/events" element={<Navigate to="/events" replace />} />
        <Route path="/participant/events/:id" element={<LegacyEventRedirect />} />

        <Route path="/admin" element={<RequireRole role="admin"><AppShell role="admin" /></RequireRole>}>
          <Route index element={<AdminHome />} />
          <Route path="organizers" element={<AdminOrganizers />} />
          <Route path="oversight" element={<AdminOversight />} />
          <Route path="moderation" element={<AdminModeration />} />
          <Route path="announcements" element={<AdminAnnouncements />} />
          <Route path="content" element={<AdminContent />} />
          <Route path="branding" element={<AdminBranding />} />
          <Route path="platform" element={<AdminPlatform />} />
          <Route path="audit" element={<AdminAudit />} />
          <Route path="access" element={<AdminAccess />} />
          <Route path="schedule" element={<MasterSchedule role="admin" />} />
          <Route path="attendees" element={<Attendees role="admin" />} />
          <Route path="budget" element={<BudgetLedger role="admin" />} />
          <Route path="scanner" element={<StudioScanner role="admin" />} />
          <Route path="mobile" element={<MobileCompanion role="admin" />} />
          <Route path="bookings" element={<Venues role="admin" />} />
          <Route path="users" element={<Users />} />
          <Route path="events" element={<EventsManage role="admin" />} />
          <Route path="events/new" element={<EventEditor role="admin" />} />
          <Route path="events/:id" element={<EventManageDetail role="admin" />} />
          <Route path="events/:id/edit" element={<EventEditor role="admin" />} />
          <Route path="calendar" element={<CalendarPage role="admin" />} />
          <Route path="venues" element={<Navigate to="/admin/bookings" replace />} />
          <Route path="analytics" element={<Analytics role="admin" />} />
          <Route path="reports" element={<Reports />} />
          <Route path="notifications" element={<NotificationsPage role="admin" />} />
          <Route path="settings" element={<SettingsPage role="admin" />} />
        </Route>

        <Route path="/organizer" element={<RequireRole role="organizer"><AppShell role="organizer" /></RequireRole>}>
          <Route index element={<OrganizerDashboard />} />
          <Route path="applications" element={<Applications />} />
          <Route path="invitations" element={<Invitations />} />
          <Route path="inbox" element={<OrganizerInbox />} />
          <Route path="seating" element={<Seating />} />
          <Route path="schedule" element={<MasterSchedule role="organizer" />} />
          <Route path="attendees" element={<Attendees role="organizer" />} />
          <Route path="mobile" element={<MobileCompanion role="organizer" />} />
          <Route path="bookings" element={<Venues role="organizer" />} />
          <Route path="events" element={<EventsManage role="organizer" />} />
          <Route path="events/new" element={<EventEditor role="organizer" />} />
          <Route path="events/:id" element={<EventManageDetail role="organizer" />} />
          <Route path="events/:id/edit" element={<EventEditor role="organizer" />} />
          <Route path="calendar" element={<CalendarPage role="organizer" />} />
          <Route path="registrations" element={<Navigate to="/organizer/attendees" replace />} />
          <Route path="tickets" element={<Tickets />} />
          <Route path="scanner" element={<StudioScanner role="organizer" />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="venues" element={<Navigate to="/organizer/bookings" replace />} />
          <Route path="budget" element={<BudgetLedger role="organizer" />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="evaluations" element={<Evaluations />} />
          <Route path="certificates" element={<Certificates />} />
          <Route path="analytics" element={<Analytics role="organizer" />} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="notifications" element={<NotificationsPage role="organizer" />} />
          <Route path="settings" element={<SettingsPage role="organizer" />} />
        </Route>

        {/* Guests have no accounts: the old guest workspace now points to invitation access. */}
        <Route path="/participant/*" element={<Navigate to="/guest/access" replace />} />

        <Route path="/dashboard" element={<Navigate to="/login" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
  );
}

const AUTH_SCREEN = /^\/(login|signup)\/?$/;

export default function App() {
  usePreferences();
  useEffect(() => { markAppMounted(); }, []);
  const location = useLocation();
  // Fill the in-memory store with what this route needs (session restore on the first view; the public catalogue
  // on public pages; the staff workspace on staff pages). Without VITE_API_URL this is a no-op.
  useEffect(() => { loadRouteData(location.pathname); }, [location.pathname]);
  const reduceMotion = useUI((s) => s.reduceMotion);
  const workspace = /^\/(admin|organizer)(\/|$)/.test(location.pathname);
  // /login and /signup are one screen (the Sign in / Sign up toggle morphs in place), so they share a gate:
  // switching between them never remounts it, i.e. no skeleton. Arriving from another page still gets one.
  const gateKey = AUTH_SCREEN.test(location.pathname) ? '/auth' : location.pathname;
  return (
    <MotionProvider>
    <div data-reduce-motion={reduceMotion || undefined}>
      <ErrorBoundary resetKey={location.pathname}>
      <Suspense fallback={<RouteFallback />}>
        {workspace ? <AppRoutes /> : (
          <RouteGate key={gateKey} pathname={location.pathname} skeleton={<PublicSkeleton pathname={location.pathname} />}>
            <SuspenseReveal><AppRoutes /></SuspenseReveal>
          </RouteGate>
        )}
      </Suspense>
      </ErrorBoundary>
      <Toaster />
      <ConfirmHost />
      <SignOutHost />
    </div>
    </MotionProvider>
  );
}
