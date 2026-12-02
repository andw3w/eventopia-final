import { useMemo } from 'react';
import { EVENT_CATEGORIES, type CampusEvent, type EventCategory } from '@/types';
import { useData } from '@/store/data';
import { eventStats, isUpcoming, sortByDate } from '@/lib/selectors';
import { computeKpis, ledger, tierMix } from '@/lib/studio';
import { todayYMD } from '@/lib/utils';

/** xorshift32 — a tiny deterministic PRNG, so one seed always produces the same order. */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** Fisher–Yates with the seeded PRNG: a stable "random" order for a given seed. */
function shuffle<T>(pool: T[], seed: number) {
  const out = pool.slice();
  const rand = seeded(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The landing page's showcase line-up: a random few upcoming published events for the hero pass, the
 * phone's Discover cards and the organizers picture.
 *
 * The order is stable for a visit — unrelated store writes never reshuffle the cards — and re-rolls
 * when the published line-up changes or the day turns over. Seeding from the date also keeps the
 * pre-rendered page and the visual-regression runs deterministic. The most recently created event
 * always takes one of the cards (in a random slot), so a brand-new event is seen without having to
 * win the draw.
 */
function useShowcase(events: CampusEvent[], count: number) {
  const pool = useMemo(
    () => events.filter((e) => e.status === 'published' && isUpcoming(e)).sort(sortByDate),
    [events],
  );
  const key = pool.map((e) => e.id).join('|');
  return useMemo(() => {
    let seed = 2166136261;
    for (const ch of `${key}|${todayYMD()}`) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619) >>> 0;
    const order = shuffle(pool, seed);
    if (order.length <= count) return order;
    const newest = pool.reduce((a, b) => ((b.createdAt ?? '') > (a.createdAt ?? '') ? b : a));
    const picks = order.filter((e) => e.id !== newest.id).slice(0, count - 1);
    picks.splice(seed % count, 0, newest);
    return picks;
  }, [pool, key, count]);
}

/**
 * Everything the landing shows, derived from the live (local) store — no invented numbers.
 * Selectors return store slices only (Zustand 5: never build objects inside a selector).
 */
export function useLandingData() {
  const events = useData((s) => s.events);
  const regs = useData((s) => s.registrations);
  const venues = useData((s) => s.venues);
  const sessions = useData((s) => s.sessions);
  const expenses = useData((s) => s.expenses);
  const evaluationForms = useData((s) => s.evaluationForms);
  const evaluationResponses = useData((s) => s.evaluationResponses);
  // Random showcase events for the hero pass, phone journey and organizers picture.
  const showcase = useShowcase(events, 3);
  // Users are read when the view is derived, not subscribed to: nothing on the landing edits them, and
  // background writes (the idle password-hash upgrade, last-active stamps) used to re-render the whole
  // page mid-entrance for no visible change.

  return useMemo(() => {
    const users = useData.getState().users;
    const published = events.filter((e) => e.status === 'published');
    const upcoming = published.filter(isUpcoming).sort(sortByDate);
    const spotlight: CampusEvent | undefined = upcoming[0];
    const today = todayYMD();
    const venueName = (id?: string) => venues.find((v) => v.id === id)?.name;

    const approved = regs.filter((r) => r.status === 'approved').length;
    const attended = regs.filter((r) => r.checkedInAt).length;
    const stats = {
      events: events.filter((e) => e.status !== 'draft').length,
      guests: regs.length,
      rate: approved ? Math.round((attended / approved) * 100) : 0,
      formats: new Set(published.map((e) => e.category)).size,
    };

    const spot = spotlight ? (() => {
      const st = eventStats({ registrations: regs }, spotlight);
      const eRegs = regs.filter((r) => r.eventId === spotlight.id);
      const sess = sessions.filter((x) => x.eventId === spotlight.id && x.date === spotlight.date).sort((a, b) => a.startTime.localeCompare(b.startTime));
      const led = ledger({ expenses }, [spotlight]);
      const kpis = computeKpis({ registrations: regs, expenses, evaluationResponses, evaluationForms, users }, published);
      const pass = eRegs.find((r) => r.tier === 'vip' && r.status === 'approved') ?? eRegs.find((r) => r.status === 'approved');
      return {
        event: spotlight, stats: st, isToday: spotlight.date === today, venue: venueName(spotlight.venueId),
        tiers: tierMix(eRegs), sessions: sess, tracks: [...new Set(sess.map((x) => x.track))],
        ledger: led, satisfaction: kpis.satisfaction, responses: kpis.responses, pass,
        passUser: pass ? users.find((u) => u.id === pass.userId) : undefined,
      };
    })() : null;

    const formats = EVENT_CATEGORIES.map((c: EventCategory) => {
      const all = published.filter((e) => e.category === c);
      const next = upcoming.filter((e) => e.category === c);
      const guests = regs.filter((r) => all.some((e) => e.id === r.eventId)).length;
      return { category: c, count: all.length, upcoming: next.length, next: next[0], guests };
    });

    return { upcoming, spotlight, stats, spot, formats, venueName, showcase };
  }, [events, regs, venues, sessions, expenses, evaluationForms, evaluationResponses, showcase]);
}

export type LandingData = ReturnType<typeof useLandingData>;
