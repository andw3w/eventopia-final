/**
 * Build-time pre-rendering entry (Vite SSR build → scripts/prerender.mjs). Renders the public, indexable
 * pages to static HTML so crawlers and link previews get real content and metadata without running JS.
 * The store starts empty. When the build has VITE_API_URL set, `prepare()` loads the public listings
 * (GET /public/data) first, so each published event also gets its own static page; without a backend
 * only the landing, events and privacy pages are rendered (with their empty states). Only public,
 * event-level data is ever rendered: no applicant data can appear in this output.
 * The browser then takes over with a normal client render (see main.tsx).
 */
import { StrictMode, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { MotionProvider } from '@/animations/MotionProvider';
import { useData } from '@/store/data';
import { loadPublicData } from '@/store/sync';
import { DEFAULT_DESCRIPTION, SITE_NAME } from '@/hooks/useSeo';
import { eventJsonLd, isPublicEvent } from '@/lib/publicEvents';
import { fmtDate } from '@/lib/utils';
import Landing from '@/pages/Landing';
import PublicEvents from '@/pages/public/Events';
import PublicEventDetail from '@/pages/public/EventDetail';
import PrivacyPage from '@/pages/public/Privacy';
import { Route, Routes } from 'react-router-dom';

export interface PrerenderRoute {
  path: string;
  title: string;
  description: string;
  type: 'website' | 'event';
  jsonLd?: object;
  lastmod?: string;
  priority: number;
}

/** Load public listings from the backend before rendering (no-op without VITE_API_URL). */
export async function prepare(): Promise<number> {
  await loadPublicData();
  // React reads a Zustand store through useSyncExternalStore, whose server snapshot is the state object
  // captured when the store was created (empty). Copy the hydrated collections onto that object so the
  // static HTML is not empty. The object is shared by every render in this Node process, and the browser
  // never runs this module.
  Object.assign(useData.getInitialState(), useData.getState());
  return useData.getState().events.length;
}

export function routes(origin: string): PrerenderRoute[] {
  const { events, venues, registrations } = useData.getState();
  const list: PrerenderRoute[] = [
    { path: '/', title: 'Eventopia · The Evening, Composed', description: DEFAULT_DESCRIPTION, type: 'website', priority: 1 },
    { path: '/events', title: `Events · ${SITE_NAME}`, description: 'Browse upcoming events and apply to attend — no account needed.', type: 'website', priority: 0.9 },
    { path: '/privacy', title: `Privacy notice · ${SITE_NAME}`, description: 'How Eventopia and event organizers use the details you share when applying to attend an event.', type: 'website', priority: 0.3 },
  ];
  for (const e of events.filter(isPublicEvent)) {
    const venue = venues.find((v) => v.id === e.venueId);
    list.push({
      path: `/events/${e.slug}`,
      title: `${e.title} · ${SITE_NAME}`,
      description: `${fmtDate(e.date, 'EEEE, MMMM d')} · ${venue?.name ?? 'Venue to be announced'}. ${e.tagline ?? e.description.slice(0, 120)}`,
      type: 'event',
      // Aggregate counts only (seats left) — eventJsonLd never reads applicant identities.
      jsonLd: eventJsonLd(e, venue, registrations, origin),
      lastmod: e.updatedAt.slice(0, 10),
      priority: e.status === 'cancelled' ? 0.4 : 0.8,
    });
  }
  return list;
}

function Shell({ url, children }: { url: string; children: ReactNode }) {
  return <StrictMode><StaticRouter location={url}><MotionProvider>{children}</MotionProvider></StaticRouter></StrictMode>;
}

export function render(url: string): string {
  return renderToString(
    <Shell url={url}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/events" element={<PublicEvents />} />
        <Route path="/events/:slug" element={<PublicEventDetail />} />
        <Route path="/privacy" element={<PrivacyPage />} />
      </Routes>
    </Shell>,
  );
}
