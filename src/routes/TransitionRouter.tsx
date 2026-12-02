import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Router } from 'react-router-dom';
import { createBrowserHistory, type BrowserHistory, type To } from '@remix-run/router';
import { replayBoot } from '@/boot';

/**
 * BrowserRouter (same implementation as react-router-dom 6.28) whose push/replace run inside a View
 * Transition when moving between public pages: a soft ~300ms crossfade with a slight lift, while the
 * logo (view-transition-name: site-logo) holds its place. Browsers without View Transitions get a short
 * fade-up of the new page instead. Workspace navigation, sign-in and sign-out are left untouched
 * (they have their own moments), as are back/forward and reduced motion.
 */
const WORKSPACE = /^\/(admin|organizer)(\/|$)/;
const AUTH_SCREEN = /^\/(login|signup)\/?$/;
/** Leaving the sign-in pages for the landing page replays the brand intro (it replaces the crossfade). */
const AUTH_PAGES = /^\/(login|signup|forgot-password)\/?$/;
const reducedNow = () => document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;

type DocVT = Document & { startViewTransition?: (cb: () => void) => unknown };

function withTransitions(h: BrowserHistory): BrowserHistory {
  const wrap = (fn: (to: To, state?: unknown) => void) => (to: To, state?: unknown) => {
    let next = '';
    try { next = h.createURL(to).pathname; } catch { return fn(to, state); }
    const from = h.location.pathname;
    // The intro replays on the way to the landing page from the sign-in pages, and from links that ask for it
    // (the floating "Home" button on /events passes state { intro: true }).
    const wantsIntro = AUTH_PAGES.test(from) || (state as { intro?: boolean } | null)?.intro === true;
    if (next === '/' && from !== '/' && wantsIntro && replayBoot()) return fn(to, state);
    // The Sign in ⇄ Sign up toggle (/login ⇄ /signup) morphs in place, so it's not a page hop.
    const authToggle = AUTH_SCREEN.test(from) && AUTH_SCREEN.test(next);
    const publicHop = next !== from && !authToggle && !WORKSPACE.test(from) && !WORKSPACE.test(next);
    if (!publicHop || reducedNow() || document.hidden) return fn(to, state);
    const doc = document as DocVT;
    if (typeof doc.startViewTransition === 'function') {
      doc.startViewTransition(() => flushSync(() => fn(to, state)));
      return;
    }
    fn(to, state);
    document.getElementById('root')?.animate([{ opacity: 0, transform: 'translate3d(0,8px,0)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.22,1,.36,1)' });
  };
  const push = h.push.bind(h), replace = h.replace.bind(h);
  h.push = wrap(push) as BrowserHistory['push'];
  h.replace = wrap(replace) as BrowserHistory['replace'];
  return h;
}

export function TransitionRouter({ children }: { children: ReactNode }) {
  const ref = useRef<BrowserHistory>();
  if (!ref.current) ref.current = withTransitions(createBrowserHistory({ window, v5Compat: true }));
  const history = ref.current;
  const [state, setStateImpl] = useState({ action: history.action, location: history.location });
  const setState = useCallback((s: { action: typeof history.action; location: typeof history.location }) => setStateImpl(s), []);
  useLayoutEffect(() => {
    let last = history.location.pathname;
    return history.listen((s) => {
      // Browser Back/Forward from a sign-in page to the landing page gets the intro too.
      if (s.action === 'POP' && AUTH_PAGES.test(last) && s.location.pathname === '/') replayBoot();
      last = s.location.pathname;
      setState(s);
    });
  }, [history, setState]);
  // A new page always opens at the top (links, buttons, redirects). Back/Forward keep the browser's own
  // scroll restoration, and #anchor links are left to the page. Runs after the new route has committed and
  // before it paints, so the old scroll position never shows on the new page.
  const prevPath = useRef(state.location.pathname);
  useLayoutEffect(() => {
    const { pathname, hash } = state.location;
    const moved = pathname !== prevPath.current;
    prevPath.current = pathname;
    if (!moved || state.action === 'POP' || hash) return;
    const html = document.documentElement;
    const top = () => { if (window.scrollY === 0) return; html.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); html.style.scrollBehavior = ''; };
    top();
    // The landing's inertia scroller may still be easing on the frame it is torn down; settle once more.
    const id = requestAnimationFrame(top);
    return () => cancelAnimationFrame(id);
  }, [state]);
  return <Router location={state.location} navigationType={state.action} navigator={history}>{children}</Router>;
}
