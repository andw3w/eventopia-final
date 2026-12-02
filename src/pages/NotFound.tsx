import { Compass } from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { LogoMark } from '@/components/brand/Logo';
import { useCurrentUser, homeFor } from '@/store/session';
import { useSeo } from '@/hooks/useSeo';

export default function NotFound() {
  const user = useCurrentUser();
  useSeo({ title: 'Page not found' });
  return (
    <div className="grid-motif flex min-h-dvh items-center justify-center bg-bg p-6">
      <div className="card max-w-md p-8 text-center">
        <LogoMark size={48} className="mx-auto" />
        <p className="mt-4 font-display text-6xl font-semibold text-gold">404</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">This page has left the party</h1>
        <p className="mt-2 text-sm text-muted">The page you’re looking for moved or never existed. The season’s events are still on.</p>
        <div className="mt-6 flex justify-center gap-2">
          <ButtonLink to="/events" icon={<Compass className="h-4 w-4" aria-hidden />}>Browse events</ButtonLink>
          <ButtonLink to={user ? homeFor(user.role) : '/'} variant="secondary">{user ? 'Back to workspace' : 'Go home'}</ButtonLink>
        </div>
      </div>
    </div>
  );
}
