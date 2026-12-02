import { Navigate, useParams } from 'react-router-dom';
import { useData } from '@/store/data';
import { findPublicEvent } from '@/lib/publicEvents';

/** /participant/events/:id (the old guest workspace) → /events/:slug. Unknown IDs fall back to the listing. */
export default function LegacyEventRedirect() {
  const { id } = useParams();
  const event = useData((s) => findPublicEvent(s.events, id));
  return <Navigate to={event ? `/events/${event.slug}` : '/events'} replace />;
}
