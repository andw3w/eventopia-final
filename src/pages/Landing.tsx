import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FpsMeter } from '@/components/landing/FpsMeter';
import { Masthead } from '@/components/landing/Masthead';
import { Hero } from '@/components/landing/v3/Hero';
import { Categories, Featured, Finale, Organizers, Ticker } from '@/components/landing/v3/Sections';
import { Journey } from '@/components/landing/v3/Journey';
import { Colophon } from '@/components/landing/Colophon';
import { useLandingData } from '@/components/landing/useLandingData';
import { useSeo } from '@/hooks/useSeo';
import { onAnchorClick } from '@/components/landing/travel';
import { useSmoothScroll } from '@/components/landing/smooth';
import { LightScene, useScrollSync } from '@/components/landing/v3/scene';

/**
 * Landing — "The Invitation" (v3). The intro's mark flows into the masthead while the hero headline
 * rises and an invitation opens into a guest pass; then: upcoming ticker → 01 On the calendar →
 * 02 Formats → 03 Guest journey (pinned on desktop) → 04 For organizers → 05 Finale → footer.
 *
 * Desktop pointers get inertia scrolling (Lenis, components/landing/smooth.ts); touch and reduced
 * motion keep native scrolling. In-page links glide (components/landing/travel.tsx).
 * All counts and cards come from the live local store. The root uses `overflow-x: clip` so sticky works.
 */
/**
 * Perf: CSS loops (hero beams, frond sway, beacon, accent sweep, the QR scan line…) keep running when their
 * section is scrolled away. Each landing section gets `data-offstage` while it is well off screen, which pauses
 * its CSS animations (styles/index.css); they resume 150 px before the section comes back into view, so
 * nothing visible ever stops. framer / WAAPI animations (marquees, entrances) are unaffected.
 */
function useOffstagePause() {
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const els = Array.from(document.querySelectorAll<HTMLElement>('.landing main > section, .landing > footer'));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) (e.target as HTMLElement).toggleAttribute('data-offstage', !e.isIntersecting);
    }, { rootMargin: '150px 0px' });
    els.forEach((el) => io.observe(el));
    return () => { io.disconnect(); els.forEach((el) => el.removeAttribute('data-offstage')); };
  }, []);
}

export default function Landing() {
  const data = useLandingData();
  useSmoothScroll();
  useScrollSync();
  useOffstagePause();
  useSeo({ title: 'Eventopia', rawTitle: true, index: true, path: '/', description: 'Discover curated events — conferences, trade shows, workshops, product launches and networking evenings. Apply to attend, and receive a private RSVP invitation once the organizer approves you.' });
  const [params] = useSearchParams();
  return (
    <div id="top" className="landing relative isolate min-h-dvh overflow-x-clip" onClick={onAnchorClick}>
      {params.has('fps') && <FpsMeter />}
      <a href="#featured" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-forest focus:px-4 focus:py-2 focus:text-ivory">Skip to featured events</a>
      <LightScene />
      <Masthead />
      <main>
        <Hero data={data} />
        <Ticker data={data} />
        <Featured data={data} />
        <Categories data={data} />
        <Journey data={data} />
        <Organizers data={data} />
        <Finale />
      </main>
      <Colophon />
    </div>
  );
}
