import { Navigate, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { Role } from '@/types';
import { useCurrentUser, useSession, homeFor } from '@/store/session';
import { LogoMark } from '@/components/brand/Logo';
import { ButtonLink } from '@/components/ui/Button';
import { ROLE_LABEL } from '@/layouts/nav';

/**
 * Route guard for the staff workspaces. This only shapes the UI — the server must authorize every request.
 * While the server is still answering "who is signed in?" (first load with a backend) it shows a loader
 * instead of bouncing to the sign-in page.
 */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const user = useCurrentUser();
  const status = useSession((s) => s.status);
  const loc = useLocation();
  if (!user && status === 'unknown') return (
    <div className="flex min-h-dvh items-center justify-center bg-bg" role="status" aria-label="Checking your session">
      <LogoMark size={56} animated />
    </div>
  );
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  if (user.role !== role) return <PermissionDenied current={user.role} needed={role} />;
  return <>{children}</>;
}

export function PermissionDenied({ current, needed }: { current: Role; needed: Role }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg p-6">
      <div className="card max-w-md p-8 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-warning/10 text-warning"><ShieldAlert className="h-6 w-6" /></span>
        <h1 className="mt-4 font-display text-2xl font-semibold">This area is for {ROLE_LABEL[needed]}s</h1>
        <p className="mt-2 text-sm text-muted">You’re signed in as a {ROLE_LABEL[current]}. Head back to your own workspace, or sign in with a different account.</p>
        <div className="mt-6 flex justify-center gap-2">
          <ButtonLink to={homeFor(current)}>Go to my dashboard</ButtonLink>
          <ButtonLink to="/login" variant="secondary">Use another account</ButtonLink>
        </div>
      </div>
    </div>
  );
}
