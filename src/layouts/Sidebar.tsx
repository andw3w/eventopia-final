import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type PointerEvent as RPointerEvent, type RefObject } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronsLeft } from 'lucide-react';
import type { Role } from '@/types';
import { NAV, activeNavTo, type NavItem } from './nav';
import { LogoMark } from '@/components/brand/Logo';
import { cn } from '@/lib/utils';
import { useData } from '@/store/data';
import { homeFor, useSession } from '@/store/session';
import { useUI } from '@/store/ui';
import { Tooltip } from '@/components/animated/Tooltip';
import { useMediaQuery } from '@/hooks/useMedia';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { markAlertsSeen, useNewAlertCount } from '@/lib/alerts';
import { preloadRoute } from '@/routes/preload';

/** Panel widths. The panel is always laid out at full width; collapsing only moves its clip edge. */
export const SIDEBAR_W = { expanded: 248, collapsed: 72 } as const;
/** Motion — keep in sync with the `.sb` rules in index.css. Opening uses a strong ease-out so it
 *  responds on the very first frame; closing is a touch quicker. Nothing waits before starting. */
export const SB_MOTION = {
  open: { ms: 300, ease: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  close: { ms: 240, ease: 'cubic-bezier(0.32, 0.72, 0, 1)' },
} as const;
/** Forgives a pointer slipping a few px past the edge; short enough to read as immediate. */
const CLOSE_GRACE = 60;
/** The active highlight glides between items — settled tween, no overshoot. */
const GLIDE = { type: 'tween', duration: 0.32, ease: [0.16, 1, 0.3, 1] } as const;

/**
 * Workspace sidebar (md+; phones use the navigation drawer in MobileNav).
 *
 * States: a 72px icon rail at rest; expanded (248px) while hovered, while keyboard focus is inside,
 * or when pinned with the toggle. Pinned (≥1024px) pushes the page; hover/focus expansion floats
 * over it. Below 1024px the toggle opens it over the page instead.
 *
 * Smoothness: the panel never re-lays-out. It is always 248px wide; one clip edge reveals it, and the
 * active pill, hover highlight and focus ring trim to the same edge on the same curve, so everything
 * moves as one surface. Labels only fade (compositor). Pinning slides the page with a transform
 * (FLIP) on the same curve instead of animating widths. A single hover highlight glides between
 * items instead of each row fading on its own.
 */
export function Sidebar({ role }: { role: Role }) {
  const { pathname } = useLocation();
  const userId = useSession((s) => s.userId);
  const alerts = useNewAlertCount(userId);
  // organizers: applications awaiting review; admins: organizer accounts awaiting review
  const pending = useData((s) => (role === 'participant' ? 0 : role === 'admin' ? s.users.filter((u) => u.role === 'organizer' && u.review === 'pending').length : s.registrations.filter((r) => r.status === 'pending' && s.events.find((e) => e.id === r.eventId)?.organizerId === userId).length));
  const reduced = useReducedMotionPref();
  const canHover = useMediaQuery('(hover: hover) and (pointer: fine)');
  const wide = useMediaQuery('(min-width: 1024px)');
  const pinPref = useUI((s) => s.sidebarPinned);
  const setUI = useUI((s) => s.set);
  const pinned = wide && pinPref;

  const [hover, setHover] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  const [overlay, setOverlay] = useState(false);
  const expanded = pinned || hover || focusIn || overlay;
  const floating = expanded && !pinned;

  const asideRef = useRef<HTMLElement>(null);
  // Latest values for event handlers, so hover can flip the DOM state synchronously — the CSS
  // transition starts in the same frame as the pointer event instead of after a React render.
  const live = useRef({ pinned, focusIn, overlay });
  live.current = { pinned, focusIn, overlay };
  const paint = (hovered: boolean) => {
    const el = asideRef.current; if (!el) return;
    const { pinned: pn, focusIn: fi, overlay: ov } = live.current;
    const exp = pn || hovered || fi || ov;
    el.dataset.collapsed = String(!exp);
    el.dataset.floating = String(exp && !pn);
  };
  const toggleRef = useRef<HTMLButtonElement>(null);
  const suppress = useRef(false); // after collapsing with the toggle, ignore hover until the pointer leaves
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // ---- hover (mouse only; a tap never half-opens the rail)
  const isMouse = (e: RPointerEvent) => canHover && e.pointerType === 'mouse';
  const enterPanel = (e: RPointerEvent) => {
    if (!isMouse(e) || suppress.current) return;
    window.clearTimeout(timer.current);
    paint(true);
    setHover(true);
  };
  const leaveTo = (e: RPointerEvent, keepIf: RefObject<HTMLElement>) => {
    if (!isMouse(e)) return;
    // (An unknown, non-element target used to throw here and leave the state as it was: keep that outcome, minus the error.)
    if (e.relatedTarget != null && !(e.relatedTarget instanceof Node)) return;
    if (keepIf.current?.contains(e.relatedTarget as Node | null)) return; // panel ↔ toggle counts as staying
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { paint(false); setHover(false); }, CLOSE_GRACE);
  };
  const panelRef = useRef<HTMLDivElement>(null);

  // ---- keyboard: focus-visible inside opens it so labels are readable while tabbing
  const onFocus = (e: FocusEvent) => { if ((e.target as HTMLElement).matches(':focus-visible') && e.target !== toggleRef.current) setFocusIn(true); };
  const onBlur = (e: FocusEvent) => { if (e.relatedTarget != null && !(e.relatedTarget instanceof Node)) return; if (!asideRef.current?.contains(e.relatedTarget as Node | null)) setFocusIn(false); };

  // ---- Escape / navigation / input-mode changes
  useEffect(() => { setOverlay(false); }, [pathname, wide]);
  useEffect(() => {
    if (!expanded || pinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOverlay(false); setFocusIn(false); setHover(false); suppress.current = true;
      if (asideRef.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [expanded, pinned]);

  // ---- pin / unpin: the page slides with a transform (FLIP) on the panel's curve
  const flipFrom = useRef<Map<Element, number> | null>(null);
  const toggle = () => {
    window.clearTimeout(timer.current);
    if (!wide) { setOverlay((o) => !o); return; }
    const next = !pinPref;
    if (!reduced) flipFrom.current = new Map([...document.querySelectorAll('[data-sb-flip]')].map((el) => [el, el.getBoundingClientRect().left]));
    if (!next) { suppress.current = true; setHover(false); setFocusIn(false); }
    setUI({ sidebarPinned: next });
  };
  useLayoutEffect(() => {
    const from = flipFrom.current; flipFrom.current = null;
    if (!from) return;
    const m = pinned ? SB_MOTION.open : SB_MOTION.close;
    from.forEach((x0, el) => {
      const dx = x0 - el.getBoundingClientRect().left;
      if (Math.abs(dx) < 1) return;
      (el as HTMLElement).animate([{ transform: `translate3d(${dx}px,0,0)` }, { transform: 'translate3d(0,0,0)' }], { duration: m.ms, easing: m.ease });
    });
  }, [pinned]);

  const active = activeNavTo(role, pathname);
  const groups = NAV[role].filter((g) => !g.pinned);
  const footer = NAV[role].filter((g) => g.pinned);
  const badgeOf = (it: NavItem) => (it.badge === 'notifications' ? alerts : it.badge === 'pending' ? pending : 0);
  const onItemClick = useCallback((it: NavItem) => { if (it.badge === 'notifications') markAlertsSeen(userId); }, [userId]);

  // ---- scroll area (no visible scrollbar): edge fades say "there's more"; keep the active item in view
  const scroller = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });
  const measure = useCallback(() => {
    const el = scroller.current; if (!el) return;
    const top = el.scrollTop > 2, bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
    setEdges((p) => (p.top === top && p.bottom === bottom ? p : { top, bottom }));
  }, []);
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    measure();
    const ro = new ResizeObserver(measure); ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [measure]);
  useLayoutEffect(() => {
    const el = scroller.current;
    const item = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !item) return;
    const r = item.getBoundingClientRect(), b = el.getBoundingClientRect(), pad = 28;
    if (r.top < b.top + pad) el.scrollTop -= b.top + pad - r.top;
    else if (r.bottom > b.bottom - pad) el.scrollTop += r.bottom - (b.bottom - pad);
    measure();
  }, [active, measure]);

  const navRef = useRef<HTMLElement>(null);
  const footRef = useRef<HTMLDivElement>(null);
  useGlide(navRef);
  useGlide(footRef);

  const renderItem = (it: NavItem) => (
    <Item key={it.to} it={it} role={role} active={active === it.to} tips={!canHover && !expanded} badge={badgeOf(it)} onItemClick={onItemClick} />
  );

  return (
    <>
      <AnimatePresence>
        {overlay && (
          <motion.div key="sb-scrim" className="fixed inset-0 z-30 hidden bg-[rgb(0_0_0/0.35)] md:block" onClick={() => setOverlay(false)} aria-hidden
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }} />
        )}
      </AnimatePresence>
      <aside ref={asideRef} aria-label="Primary" data-no-press data-collapsed={!expanded} data-floating={floating} data-pinned={pinned}
        onPointerLeave={() => { suppress.current = false; }} onFocus={onFocus} onBlur={onBlur}
        className="sb sticky top-0 z-40 hidden h-dvh shrink-0 md:block" style={{ width: pinned ? SIDEBAR_W.expanded : SIDEBAR_W.collapsed }}>
        <span aria-hidden className="sb-edge" />
        <div ref={panelRef} className="sb-panel absolute inset-y-0 left-0" style={{ width: SIDEBAR_W.expanded }}
          onPointerEnter={enterPanel} onPointerLeave={(e) => leaveTo(e, toggleRef)}>
          <div className="sb-inner flex h-full flex-col">
          {/* Brand: the mark sits on the icon axis; the wordmark is revealed beside it. Both go to the dashboard. */}
          <div className="relative flex h-[68px] shrink-0 items-center border-b border-rail-ink/[0.08] pl-[22px]">
            <Link to={homeFor(role)} aria-label="Eventopia — go to dashboard" data-testid="rail-home"
              className="sb-focus group flex items-center gap-3 rounded-xl py-1 pr-2">
              <span className="flex rounded-[10px] bg-rail-ink/[0.05] p-[3px] ring-1 ring-gold/30 transition-[box-shadow] duration-300 group-hover:shadow-[0_0_20px_-4px_rgb(var(--c-champagne)/0.55)] group-hover:ring-champagne/50">
                <LogoMark size={26} />
              </span>
              <span className="sb-label whitespace-nowrap font-display text-[1rem] font-medium uppercase leading-none tracking-[0.24em] text-rail-ink transition-colors duration-200 group-hover:text-accent" aria-hidden>
                Eventopia
              </span>
            </Link>
          </div>

          <div className="relative min-h-0 flex-1">
            <span aria-hidden className={cn('sb-fade top-0 bg-gradient-to-b', edges.top && 'is-on')} />
            <div ref={scroller} onScroll={measure} className="sb-scroll h-full overflow-y-auto overflow-x-hidden">
              <nav ref={navRef} id="sb-nav" aria-label="Workspace" className="relative px-3 pb-4 pt-2">
                <span aria-hidden className="sb-glide" />
                {groups.map((g, gi) => (
                  <Section key={g.label ?? gi} label={g.label} first={gi === 0} id={`sb-sec-${role}-${gi}`}>
                    {g.items.map(renderItem)}
                  </Section>
                ))}
              </nav>
            </div>
            <span aria-hidden className={cn('sb-fade bottom-0 bg-gradient-to-t', edges.bottom && 'is-on')} />
          </div>

          <div ref={footRef} className="relative shrink-0 border-t border-rail-ink/[0.08] px-3 pb-3 pt-1">
            <span aria-hidden className="sb-glide" />
            {footer.map((g, gi) => (
              <Section key={g.label ?? gi} label={g.label} first id={`sb-pin-${role}-${gi}`} compact>
                {g.items.map(renderItem)}
              </Section>
            ))}
          </div>
          </div>
        </div>

        {/* Open/close: a handle on the panel edge, level with Settings. It rides the edge on the same
            curve, so it is always beside Settings and never hidden. Hovering it doesn't open the rail. */}
        <Tooltip label={wide ? (pinPref ? 'Collapse sidebar' : 'Keep sidebar open') : overlay ? 'Close sidebar' : 'Open sidebar'} side="right" offset={10}>
          <button ref={toggleRef} type="button" onClick={toggle} data-testid="sb-toggle"
            onPointerLeave={(e) => { if (hover) leaveTo(e, panelRef); }}
            aria-expanded={wide ? pinPref : overlay} aria-controls="sb-nav"
            aria-label={wide ? (pinPref ? 'Collapse sidebar' : 'Expand sidebar') : overlay ? 'Close sidebar' : 'Open sidebar'}
            className="sb-toggle sb-focus">
            <ChevronsLeft className="sb-toggle-icon h-4 w-4" strokeWidth={2} aria-hidden />
          </button>
        </Tooltip>
      </aside>
    </>
  );
}

/**
 * One highlight per list that glides to the hovered item (transform only) instead of each row fading
 * separately; it rests on the last item while the pointer crosses section titles and fades out when
 * the pointer leaves the list. Direct DOM writes — no React renders on pointer moves.
 */
function useGlide(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const box = ref.current;
    const ind = box?.querySelector<HTMLElement>(':scope > .sb-glide');
    if (!box || !ind) return;
    let shown = false;
    const place = (item: HTMLElement) => {
      const y = item.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const t = `translate3d(0,${Math.round(y)}px,0)`;
      if (!shown) {
        ind.style.transition = 'none'; ind.style.transform = t;
        void ind.offsetWidth; ind.style.transition = '';
        ind.classList.add('is-on'); shown = true;
      } else ind.style.transform = t;
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const item = (e.target as Element).closest<HTMLElement>('.sb-item');
      if (item && box.contains(item)) place(item);
    };
    const out = () => { ind.classList.remove('is-on'); shown = false; };
    box.addEventListener('pointerover', over);
    box.addEventListener('pointerleave', out);
    return () => { box.removeEventListener('pointerover', over); box.removeEventListener('pointerleave', out); };
  }, [ref]);
}

/** A titled group. Its height never changes: collapsed, the title cross-fades into a short hairline. */
function Section({ label, first, id, compact, children }: { label?: string; first?: boolean; id: string; compact?: boolean; children: React.ReactNode }) {
  return (
    <div role="group" aria-labelledby={label ? id : undefined}>
      {label && (
        <p id={id} className={cn('sb-sec', first && 'sb-sec-first', compact && 'sb-sec-compact')}>
          <span className="sb-sec-text">{label}</span>
          {!first && <span className="sb-sec-rule" aria-hidden />}
        </p>
      )}
      <ul className="space-y-0.5">{children}</ul>
    </div>
  );
}

/** Keeps the last non-zero count so a badge can fade out showing its number instead of blinking empty. */
function useLastCount(n: number) {
  const last = useRef(n);
  if (n > 0) last.current = n;
  return last.current;
}

/** Memoised: hovering the sidebar changes no item props, so rows don't re-render while it opens. */
const Item = memo(function Item({ it, role, active, tips, badge, onItemClick }: { it: NavItem; role: Role; active: boolean; tips: boolean; badge: number; onItemClick: (it: NavItem) => void }) {
  const text = it.short ?? it.label;
  const shown = useLastCount(badge);
  const count = shown > 99 ? '99+' : String(shown);
  const kind = it.badge === 'notifications' ? 'new' : 'pending';
  const tip = badge > 0 ? `${text} · ${badge} ${kind}` : text;
  return (
    <li>
      <Tooltip label={tip} side="right" offset={20} disabled={!tips}>
        {/* Plain Link: "active" has one source of truth (activeNavTo). */}
        <Link to={it.to} onClick={() => onItemClick(it)} onPointerEnter={() => preloadRoute(it.to)} onFocus={() => preloadRoute(it.to)}
          className={cn('sb-item sb-focus group relative flex h-[34px] items-center gap-3 rounded-[10px] pl-[15px] pr-2.5 text-[0.85rem]', active ? 'is-active font-semibold text-accent' : 'font-medium text-rail-ink/[0.72]')}
          aria-current={active ? 'page' : undefined}
          title={text !== it.label ? it.label : undefined}
          aria-label={badge > 0 ? `${text}, ${badge} ${kind}` : undefined}>
          {active && (
            <>
              <motion.span layoutId={`sb-active-${role}`} layout="position" transition={GLIDE} aria-hidden className="sb-pill" />
              <motion.span layoutId={`sb-bar-${role}`} transition={GLIDE} aria-hidden
                className="absolute -left-3 top-1/2 h-[18px] w-[3px] -translate-y-1/2 rounded-r-full bg-gold shadow-[0_0_10px_rgb(var(--c-champagne)/0.6)]" />
            </>
          )}
          <span className="relative flex shrink-0">
            <it.icon className="sb-icon h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden />
            {shown > 0 && <span data-on={badge > 0} className="sb-dot pointer-events-none absolute -right-[7px] -top-[6px] flex h-4 min-w-4 items-center justify-center rounded-full bg-champagne px-1 text-[0.58rem] font-bold leading-none text-forest tabular ring-2 ring-[rgb(var(--c-rail))]" aria-hidden>{count}</span>}
          </span>
          <span className="sb-label relative min-w-0 flex-1 truncate whitespace-nowrap">{text}</span>
          {shown > 0 && <span data-on={badge > 0} className="sb-label sb-badge relative flex h-[18px] min-w-[22px] shrink-0 items-center justify-center rounded-full px-1.5 text-[0.66rem] font-semibold leading-none tabular" aria-hidden>{count}</span>}
        </Link>
      </Tooltip>
    </li>
  );
});
