import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { preloadPath } from '@/routes/preload';
import { Skeleton as S } from '@/components/ui/Misc';
import { LogoMark } from '@/components/brand/Logo';
import { cn } from '@/lib/utils';

/**
 * Route-level loading placeholders that mirror each page's real layout — same containers, grid
 * columns, card paddings and heights — so swapping skeleton → page causes no layout shift.
 *
 * Timing: the skeleton fades in after a short delay (fast loads never flash it) and the page that
 * replaces it fades in (see SuspenseReveal), so there's never a hard cut.
 */

// ---------------------------------------------------------------- timing
/** How long a page's skeleton stays on screen after an in-app navigation (tune here). */
export const SKELETON_MIN_MS = 750;
/** Fade of the real page replacing its skeleton. */
const REVEAL_MS = 320;

// Full page loads have the brand intro as their loading state, so the first route render (and any
// redirect it triggers right away) is not gated. Every later navigation is.
const appStart = typeof performance !== 'undefined' ? performance.now() : 0;
const isInitialLoad = () => typeof performance === 'undefined' || performance.now() - appStart < 900;
/** Routes that only redirect elsewhere — gating them would show two skeletons in a row. */
const REDIRECTS = /^\/(participant(\/|$)|dashboard$|organizer\/registrations$)/;
/** The landing page never shows a skeleton: the brand intro (or nothing) leads straight into it. */
export const NO_SKELETON = /^\/$/;

/**
 * Shows `skeleton` for SKELETON_MIN_MS after an in-app navigation, then the page. The page's code is
 * prefetched meanwhile, so the swap is usually instant; if it isn't, the Suspense fallback (the same
 * skeleton) simply continues without restarting its fade.
 */
export function RouteGate({ pathname, skeleton, children }: { pathname: string; skeleton: ReactNode; children: ReactNode }) {
  const [ready, setReady] = useState(() => isInitialLoad() || REDIRECTS.test(pathname) || NO_SKELETON.test(pathname));
  useEffect(() => {
    if (ready) return;
    preloadPath(pathname);
    const t = window.setTimeout(() => { handoffAt = performance.now(); setReady(true); }, SKELETON_MIN_MS);
    return () => window.clearTimeout(t);
  }, [ready, pathname]);
  return <>{ready ? children : skeleton}</>;
}

// ---------------------------------------------------------------- reveal coordination
let pendingReveal = false;
let lastSkeletonEnd = -1e9;
/** When a RouteGate last handed over to its page (React.lazy suspends once even for a cached chunk). */
let handoffAt = -1e9;
/** Shimmer period (index.css .skeleton::after); every skeleton shares one clock so swaps don't jump. */
const SHIMMER_MS = 1600;
/** Marks that a skeleton was on screen, so the content that replaces it fades in. */
function useMarkShown() {
  useLayoutEffect(() => { pendingReveal = true; return () => { lastSkeletonEnd = performance.now(); }; }, []);
}

/** Wrap lazy content inside a Suspense boundary: fades the page in only if a skeleton preceded it. */
export function SuspenseReveal({ children }: { children: ReactNode }) {
  return <><RevealProbe />{children}</>;
}
function RevealProbe() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!pendingReveal) return;
    pendingReveal = false;
    // The probe renders nothing visible; fade the element that follows it (the page root).
    const el = ref.current?.nextElementSibling as HTMLElement | null;
    if (!el || document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ opacity: 0, transform: 'translate3d(0,6px,0)' }, { opacity: 1, transform: 'none' }], { duration: REVEAL_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
  }, []);
  return <span ref={ref} data-reveal-anchor hidden />;
}

export function Frame({ children, className, label = 'Loading page' }: { children: ReactNode; className?: string; label?: string }) {
  // A skeleton that directly continues another (gate → Suspense fallback) must not fade in again.
  const [{ continued, phase }] = useState(() => {
    const now = typeof performance !== 'undefined' ? performance.now() : 0;
    return { continued: now - Math.max(lastSkeletonEnd, handoffAt) < 150, phase: -Math.round(now % SHIMMER_MS) };
  });
  useMarkShown();
  return (
    <div className={cn('route-sk', continued && 'route-sk-cont', className)} style={{ ['--sk-phase' as string]: `${phase}ms` }} role="status" aria-live="polite" aria-busy="true" data-testid="route-skeleton">
      <span className="sr-only">{label}…</span>
      <div aria-hidden>{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------- building blocks
// (Shared with WorkspaceSkeleton.tsx, which holds the workspace layouts so they ship in the AppShell chunk.)
export const Card = ({ className, children }: { className?: string; children?: ReactNode }) => <div className={cn('card', className)}>{children}</div>;
export const Pill = ({ w = 'w-20', h = 'h-9', className }: { w?: string; h?: string; className?: string }) => <S className={cn(h, w, 'rounded-full', className)} />;
export const Line = ({ w = 'w-full', h = 'h-3' }: { w?: string; h?: string }) => <S className={cn(h, w)} />;
export const times = (n: number) => Array.from({ length: n }, (_, i) => i);
/** Same centred max-width as the page root. */
export function ListRows({ rows = 6, card = true, aside = true }: { rows?: number; card?: boolean; aside?: boolean }) {
  const body = times(rows).map((i) => (
    <div key={i} className={cn('flex items-center gap-3 px-4 py-3', !card && 'rounded-xl border border-line/70')}>
      <S className="h-9 w-9 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2"><Line w={i % 2 ? 'w-36' : 'w-44'} h="h-3.5" /><Line w="w-52 max-w-full" h="h-2.5" /></div>
      {aside && <><Pill w="w-20" h="h-6" /><div className="hidden gap-1 sm:flex">{times(3).map((x) => <S key={x} className="h-7 w-7 rounded-lg" />)}</div></>}
    </div>
  ));
  return card ? <Card className="divide-y divide-line/60 overflow-hidden">{body}</Card> : <div className="space-y-2">{body}</div>;
}
export function Field({ w = 'w-full', h = 'h-11', label = 'w-28' }: { w?: string; h?: string; label?: string }) {
  return <div className={cn('space-y-2', w)}><Line w={label} h="h-3" /><S className={cn('rounded-control', h)} /></div>;
}
// ---------------------------------------------------------------- public / guest pages
function Masthead() {
  return (
    <div className="sticky top-0 z-40 border-b border-line/80 bg-bg/90">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-4 sm:px-6 lg:px-8">
        <span className="flex items-center gap-2.5 opacity-80"><LogoMark size={26} /><S className="hidden h-3.5 w-28 sm:block" /></span>
        <div className="ml-auto hidden gap-2 md:flex"><Pill w="w-16" /><Pill w="w-28" /><Pill w="w-32" /></div>
      </div>
    </div>
  );
}
function GuestHead() {
  return (
    <div className="px-3 pt-3 sm:px-5"><div className="glass mx-auto flex h-16 max-w-[1120px] items-center justify-between rounded-[20px] px-4 sm:px-6"><span className="opacity-80"><LogoMark size={26} /></span><Pill w="w-28" h="h-8" /></div></div>
  );
}
// Landing hero copy, drawn as word-shaped bars in the real fonts so the skeleton wraps exactly like the page.

const P = {
  events: () => (
    <><Masthead /><div className="mx-auto max-w-[1280px] px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8">
      <Line w="w-40" /><S className="sk-title mt-3 h-14 w-60" /><div className="mt-3 max-w-2xl space-y-2"><Line h="h-3.5" /><Line w="w-2/3" h="h-3.5" /></div>
      <div className="mt-8 lg:grid lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
        <div className="hidden space-y-5 lg:block"><Field /><div className="space-y-2"><Line w="w-12" /><div className="flex gap-1.5"><Pill w="w-20" h="h-8" /><Pill w="w-14" h="h-8" /></div></div><div className="space-y-2"><Line w="w-14" /><div className="flex flex-wrap gap-1.5">{times(7).map((i) => <Pill key={i} w="w-20" h="h-8" />)}</div></div><Field /></div>
        <div><Line w="w-16" h="h-2.5" /><S className="mt-6 h-[300px] rounded-[1.25rem]" /><div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{times(3).map((i) => <S key={i} className="aspect-[4/5] rounded-[1.25rem]" />)}</div></div>
      </div></div></>
  ),
  detail: () => (
    <><Masthead /><div className="mx-auto max-w-[1280px] px-4 pt-6 sm:px-6 lg:px-8">
      <div className="flex h-5 items-center"><Line w="w-56" h="h-2.5" /></div><S className="mt-5 aspect-[16/10] rounded-[1.5rem] sm:aspect-[21/8] lg:aspect-auto lg:h-[320px]" />
      <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div><Line w="w-14" /><S className="sk-title mt-3 h-[50px] w-3/4" /><Line w="w-1/2" h="h-4" /><div className="mt-6 grid gap-3 sm:grid-cols-3">{times(3).map((i) => <S key={i} className="h-16 rounded-xl" />)}</div><div className="mt-8 space-y-2.5"><S className="h-6 w-40" /><Line /><Line /><Line w="w-3/4" /></div></div>
        <Card className="hidden space-y-4 self-start p-5 lg:block"><Line w="w-16" />{times(2).map((i) => <div key={i} className="flex justify-between"><Line w="w-32" /><Line w="w-12" /></div>)}<S className="h-20 rounded-xl" /><S className="h-11 rounded-full" /></Card>
      </div></div></>
  ),
  apply: () => (
    <><Masthead /><div className="mx-auto max-w-[1100px] px-4 pt-6 sm:px-6 lg:px-8">
      <Line w="w-64" h="h-2.5" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="space-y-5"><Line w="w-36" /><S className="sk-title h-9 w-40" /><div className="flex justify-between">{times(3).map((i) => <S key={i} className="h-8 w-8 rounded-full" />)}</div>{times(3).map((i) => <Field key={i} />)}<div className="grid gap-5 sm:grid-cols-2"><Field /><Field /></div></div>
        <Card className="hidden self-start overflow-hidden lg:block"><S className="aspect-[16/10] rounded-none" /><div className="space-y-2 p-4"><Line w="w-3/4" h="h-4" /><Line w="w-1/2" /><Line w="w-1/3" /></div></Card>
      </div></div></>
  ),
  status: () => (
    <><Masthead /><div className="mx-auto max-w-[760px] px-4 pt-10 sm:px-6 sm:pt-14"><Line w="w-28" /><S className="sk-title mt-3 h-12 w-80 max-w-full" /><Line w="w-2/3" h="h-3.5" /><Card className="mt-8 grid gap-4 p-5 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end sm:p-6"><Field /><Field /><Pill w="w-32" h="h-11" /></Card></div></>
  ),
  privacy: () => (
    <><Masthead /><div className="mx-auto max-w-[1100px] px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8"><Line w="w-16" /><S className="sk-title mt-3 h-12 w-72" /><Line w="w-40" /><S className="mt-6 h-16 max-w-[65ch] rounded-xl" />
      <div className="mt-10 grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]"><div className="hidden space-y-2.5 lg:block">{times(8).map((i) => <Line key={i} w={i % 2 ? 'w-32' : 'w-40'} h="h-2.5" />)}</div><div className="max-w-[65ch] space-y-3"><S className="h-6 w-40" /><Line /><Line /><Line w="w-4/5" /><S className="mt-6 h-6 w-48" /><Line /><Line /><Line w="w-2/3" /></div></div></div></>
  ),
  auth: () => (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <S className="hidden rounded-none lg:block" />
      <div className="flex flex-col px-5 pt-5 sm:px-10">
        <Pill w="w-20" h="h-10" />
        {/* mirrors AuthLayout's top-anchored column (pt clamp) so the title lands in place */}
        <div className="mx-auto w-full max-w-[27rem] space-y-5 pt-[clamp(2rem,calc(15vh-5rem),7rem)]">
          <Pill w="w-full" h="h-10" /><S className="sk-title !mt-[42px] h-10 w-56" /><Line w="w-4/5" />
          <div className="grid grid-cols-2 gap-2"><S className="h-14 rounded-xl" /><S className="h-14 rounded-xl" /></div><S className="h-14 rounded-xl" /><Field /><Field /><S className="h-11 rounded-control" />
        </div>
      </div>
    </div>
  ),
  forgot: () => (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <S className="hidden rounded-none lg:block" />
      <div className="flex min-h-dvh flex-col px-5 pb-6 pt-5 sm:px-10">
        <Pill w="w-[6.75rem]" h="h-[38px]" />
        <div className="mx-auto flex w-full max-w-[27rem] flex-1 flex-col pb-8 pt-[clamp(2rem,calc(15vh-5rem),7rem)]">
          <S className="sk-title my-1 h-[34px] w-64" /><Line w="w-64 mt-3" h="h-4" />
          <div className="mt-7 space-y-4"><Field label="w-24" /><S className="h-12 rounded-control" /><Line w="w-80 max-w-full" h="h-3" /></div>
        </div>
        <Line w="w-28 mx-auto" h="h-4" />
      </div>
    </div>
  ),
  rsvp: () => (
    // Mirrors pages/guest/Rsvp: the invitation article (poster, greeting, title, details, reply).
    <><GuestHead /><div className="mx-auto w-full max-w-[760px] px-4 pt-8 sm:px-6 sm:pt-12">
      <div className="glass overflow-hidden rounded-[30px]">
        <S className="h-52 rounded-none sm:h-64" />
        <div className="flex flex-col items-center px-6 pb-8 pt-7 sm:px-12 sm:pb-10">
          <Line w="w-56" h="h-3" /><Line w="w-24 mt-5" h="h-4" /><Line w="w-80 max-w-full mt-2" h="h-4" />
          <S className="sk-title mx-auto mt-5 h-[0.86em] w-[88%] text-[clamp(2rem,5.4vw,3.2rem)]" /><S className="mx-auto mt-[0.18em] h-[0.86em] w-3/5 text-[clamp(2rem,5.4vw,3.2rem)]" />
          <Line w="w-52 mt-3" h="h-4" /><S className="my-7 h-2 w-24" />
          <div className="grid w-full max-w-lg gap-3 sm:grid-cols-2">{times(4).map((i) => <S key={i} className="h-[68px] rounded-2xl" />)}</div>
          <Line w="w-72 max-w-full mt-9" h="h-4" />
          <div className="mt-5 flex w-full flex-col justify-center gap-3 xs:flex-row"><Pill w="w-full xs:w-44" h="h-12" /><Pill w="w-full xs:w-52" h="h-12" /></div>
        </div>
      </div>
    </div></>
  ),
  guestCard: () => (
    <><GuestHead /><div className="mx-auto w-full max-w-[760px] px-4 pt-8 sm:px-6 sm:pt-12"><div className="glass mx-auto max-w-lg space-y-4 rounded-[30px] px-6 py-10 sm:px-10"><S className="mx-auto h-12 w-12 rounded-full" /><S className="sk-title mx-auto !mt-[29px] h-10 w-56" /><Line w="w-4/5 mx-auto" /><Field /><Field /><S className="h-12 rounded-full" /></div></div></>
  ),
  guestHub: () => (
    <><GuestHead /><div className="mx-auto w-full max-w-[760px] space-y-4 px-4 pt-8 sm:px-6 sm:pt-12"><S className="h-56 rounded-[30px]" /><S className="h-8 w-2/3" /><Line w="w-1/2" /><div className="grid gap-3 sm:grid-cols-2"><S className="h-40 rounded-2xl" /><S className="h-40 rounded-2xl" /></div></div></>
  ),
  notFound: () => (
    <div className="grid-motif flex min-h-dvh items-center justify-center p-6">
      <div className="card flex w-full max-w-md flex-col items-center p-8">
        <S className="h-12 w-12 rounded-full" /><S className="mt-4 h-[52px] w-28" /><S className="sk-title mx-auto mt-3 h-7 w-72 max-w-full" />
        <Line w="w-full mt-3" h="h-3.5" /><Line w="w-2/3 mt-2" h="h-3.5" />
        <div className="mt-6 flex gap-2"><Pill w="w-40" h="h-10" /><Pill w="w-28" h="h-10" /></div>
      </div>
    </div>
  ),
};
const PUBLIC: [RegExp, () => ReactNode][] = [
  [/^\/events\/?$/, P.events],
  [/^\/events\/[^/]+\/apply\/?$/, P.apply],
  [/^\/events\/[^/]+\/?$/, P.detail],
  [/^\/status/, P.status],
  [/^\/privacy/, P.privacy],
  [/^\/(login|signup)/, P.auth],
  [/^\/forgot-password/, P.forgot],
  [/^\/rsvp\//, P.rsvp],
  [/^\/guest\/access/, P.guestCard],
  [/^\/guest\//, P.guestHub],
];

/** Skeleton for a top-level (non-workspace) route; returns null when there's no specific layout. */
export function PublicSkeleton({ pathname }: { pathname: string }) {
  // Landing: a plain canvas (it's preloaded, so this is at most a frame or two) — never a skeleton.
  if (NO_SKELETON.test(pathname)) return <div className="min-h-dvh bg-bg" aria-hidden />;
  const hit = PUBLIC.find(([re]) => re.test(pathname));
  return <Frame className="min-h-dvh bg-bg">{hit ? hit[1]() : P.notFound()}</Frame>;
}
