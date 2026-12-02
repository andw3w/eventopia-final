import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { sortByDate, isUpcoming } from '@/lib/selectors';

/** Events owned by the signed-in organizer/admin, upcoming first. */
export function useMyEvents() {
  const user = useCurrentUser();
  const events = useData((s) => s.events);
  return useMemo(() => {
    const mine = events.filter((e) => e.organizerId === user?.id);
    const up = mine.filter(isUpcoming).sort(sortByDate);
    const rest = mine.filter((e) => !isUpcoming(e)).sort(sortByDate).reverse();
    return [...up, ...rest];
  }, [events, user?.id]);
}

/** Selected event id kept in the URL (?event=) so views are shareable and survive refresh. */
/**
 * `?event=` deep-link state. Pass `valid` (the events this user may manage) so a link to someone
 * else's / a deleted event falls back to the default instead of an empty page.
 */
export function useEventParam(defaultId?: string, allowAll = false, valid?: { id: string }[]) {
  const [sp, setSp] = useSearchParams();
  const param = sp.get('event');
  const raw = param && valid && !(allowAll && param === 'all') && !valid.some((e) => e.id === param) ? null : param;
  const value = raw ?? (allowAll ? 'all' : defaultId ?? '');
  const set = (id: string) => { const n = new URLSearchParams(sp); n.set('event', id); setSp(n, { replace: true }); };
  return [value, set] as const;
}
