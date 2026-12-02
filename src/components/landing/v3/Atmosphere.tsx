import { useEffect, useRef } from 'react';

/**
 * Hero atmosphere (Round 8q.3) — "the conservatory", played like footage.
 *
 * It is NOT interactive: nothing reacts to the pointer, touch or scroll position — the scene simply plays,
 * like a slow, looping film shot of the room behind the copy.
 *
 * The shot:
 *  • Camera — a slow dolly (drift + a breath of zoom) with real depth: far light veils barely move, the
 *    festoon bokeh moves more, near dust most.
 *  • Key light — a soft pool of light roams the room on a long Lissajous path; dust lights up as it passes.
 *  • Dark (dusk): champagne / amber / moonlit veils, warm festoon bokeh with a shimmer that rolls across
 *    them every ~13 s, dust catching the spotlight beam.
 *  • Light (midday): sunlit veils and flares, rising golden pollen, and a cloud that passes the sun every
 *    ~23 s — the room dims, the flares fade, then the sun returns with a soft bloom.
 *  • Both: ✦ sparkles flashing in the light, an occasional warm light leak from the edge of frame.
 *  • The copy block sits in a "quiet zone" where the footage steps back, so text stays legible.
 *
 * One 2D canvas (sprites, DPR ≤ 1.5). Plays only while the hero is on screen and the tab is visible.
 * Reduced motion: still plays (like the marquees) as a "calm cut" — the camera holds still (no dolly, zoom
 * or parallax); everything else drifts as normal.
 */
import { createAtmosphere, type AtmosFrame, type Surface } from './atmos-engine';

/**
 * Hero atmosphere — "the conservatory", played like footage (the scene itself is described in atmos-engine.ts).
 *
 * Not interactive: nothing reacts to the pointer, touch or scroll position.
 *
 * Perf: where OffscreenCanvas is available the footage is rendered in a Web Worker (atmos.worker.ts), so its
 * ~200 sprite draws per frame never compete with the page's entrances, marquees and scrolling for the main
 * thread; the main thread only measures the hero and sends sizes / theme / play-pause. Elsewhere the same
 * renderer runs here, on the main thread, exactly as before. Either way it plays only while the hero is on
 * screen and the tab is visible, and waits ~0.9 s after mount so arrival transitions get the frames first.
 *
 * The canvases are created here (not rendered by React): a canvas can be handed to a worker only once, and
 * StrictMode / a `calm` change re-runs the effect — each run gets fresh canvases.
 */
export function Atmosphere({ calm }: { calm: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = hostRef.current;
    const host = box?.parentElement;
    if (!box || !host) return;
    const mk = (cls: string, testid: string) => {
      const c = document.createElement('canvas');
      c.className = cls; c.dataset.testid = testid; c.setAttribute('aria-hidden', 'true');
      return c;
    };
    const sv = mk('hero-atmos hero-atmos-soft absolute inset-0', 'hero-atmos-soft');
    const cv = mk('hero-atmos absolute inset-0', 'hero-atmos');
    box.append(sv, cv);

    const isDark = () => document.documentElement.classList.contains('dark');
    const blend = (d: boolean) => { cv.style.mixBlendMode = sv.style.mixBlendMode = d ? 'screen' : 'normal'; };
    const measure = (): AtmosFrame => {
      const r = host.getBoundingClientRect();
      const W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
      for (const c of [cv, sv]) { c.style.width = `${W}px`; c.style.height = `${H}px`; }
      const quiet = { x: 0, y: 0, w: 0, h: 0 };
      // Quiet zone: the headline / lead / CTA block, where the footage steps back.
      const copy = host.closest('#hero')?.querySelector('#hero-title')?.parentElement;
      if (copy) { const c = copy.getBoundingClientRect(); quiet.x = c.left - r.left; quiet.y = c.top - r.top; quiet.w = c.width; quiet.h = c.height; }
      return { W, H, dpr: Math.min(window.devicePixelRatio || 1, 1.5), vw: window.innerWidth, vh: window.innerHeight, quiet };
    };
    // The clock starts at a fixed point in the loop, so every visit opens on the same composed frame.
    const epoch = performance.timeOrigin + performance.now() - 15000;
    let dark = isDark();
    blend(dark);

    // ---- renderer: worker (OffscreenCanvas) or main thread
    let send: (m: object, transfer?: Transferable[]) => void;
    let worker: Worker | null = null;
    let local: ReturnType<typeof createAtmosphere> = null;
    let raf = 0, lastDraw = 0;
    const offscreen = typeof cv.transferControlToOffscreen === 'function' && typeof Worker === 'function';
    if (offscreen) {
      try {
        worker = new Worker(new URL('./atmos.worker.ts', import.meta.url), { type: 'module' });
        const ocv = cv.transferControlToOffscreen(), osv = sv.transferControlToOffscreen();
        worker.postMessage({ type: 'init', cv: ocv, sv: osv, calm, dark, epoch, frame: measure() }, [ocv, osv]);
      } catch { worker?.terminate(); worker = null; }
    }
    if (worker) {
      const w = worker;
      send = (m) => w.postMessage(m);
    } else {
      local = createAtmosphere(cv, sv, (wd, ht) => Object.assign(document.createElement('canvas'), { width: wd, height: ht }) as Surface,
        { calm, dark, t0: epoch - performance.timeOrigin });
      if (!local) { box.replaceChildren(); return; }
      const eng = local;
      eng.resize(measure()); eng.draw(performance.now());
      const loop = (now: number) => { if (now - lastDraw >= 30) { lastDraw = now; eng.draw(now); } raf = requestAnimationFrame(loop); };
      send = (m) => {
        const msg = m as { type: string; frame?: AtmosFrame; dark?: boolean; on?: boolean };
        if (msg.type === 'resize') { eng.resize(msg.frame!); if (!raf) eng.draw(performance.now()); }
        else if (msg.type === 'theme') { if (eng.setDark(msg.dark!) && !raf) eng.draw(performance.now()); }
        else if (msg.type === 'play') {
          if (msg.on && !raf) { lastDraw = 0; raf = requestAnimationFrame(loop); }
          else if (!msg.on && raf) { cancelAnimationFrame(raf); raf = 0; }
        }
      };
    }

    // ---- playback: only while armed, on screen and the tab is visible
    let visible = true, pageVisible = !document.hidden, armed = false, on = false;
    const sync = () => { const want = armed && visible && pageVisible; if (want !== on) { on = want; send({ type: 'play', on }); } };
    const arm = window.setTimeout(() => { armed = true; sync(); }, 900);

    let first = true;
    const ro = new ResizeObserver(() => { if (first) { first = false; return; } send({ type: 'resize', frame: measure() }); });
    ro.observe(host);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; sync(); }, { rootMargin: '80px' });
    io.observe(host);
    const onVis = () => { pageVisible = !document.hidden; sync(); };
    document.addEventListener('visibilitychange', onVis);
    const mo = new MutationObserver(() => {
      const d = isDark();
      if (d !== dark) { dark = d; blend(d); send({ type: 'theme', dark: d }); }
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => {
      window.clearTimeout(arm); ro.disconnect(); io.disconnect(); mo.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      if (raf) cancelAnimationFrame(raf);
      worker?.terminate();
      box.replaceChildren();
    };
  }, [calm]);

  return <div ref={hostRef} aria-hidden className="absolute inset-0" />;
}

const rnd = (seed: number) => { const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

/* ------------------------------------------------------------------ light mode: palm-frond shadows */
/** Deterministic palm fronds (a curved rib with tapering leaflets), as a blurred SVG image. */
function frondsSvg(blur: number, seedBase: number, count: number) {
  const parts: string[] = [];
  for (let f = 0; f < count; f++) {
    const s = seedBase + f * 17;
    const ox = 640 + rnd(s) * 360, oy = -40 + rnd(s + 1) * 120;
    const ang = (110 + rnd(s + 2) * 70) * (Math.PI / 180); // pointing down-left, into the room
    const len = 380 + rnd(s + 3) * 300, bend = (rnd(s + 4) - 0.5) * 0.9;
    const leaflets = 15 + Math.floor(rnd(s + 5) * 8);
    for (let i = 1; i <= leaflets; i++) {
      const u = i / (leaflets + 1);
      const a = ang + bend * u;
      const x = ox + Math.cos(a) * len * u + Math.cos(ang + bend * 0.5) * bend * 60 * u * u;
      const y = oy + Math.sin(a) * len * u;
      const l = (1 - Math.abs(u - 0.42) * 1.2) * (90 + rnd(s + i) * 40);
      for (const side of [-1, 1]) {
        const la = a + side * (0.95 + rnd(s + i * 3 + side) * 0.35);
        const cx = x + Math.cos(la) * l * 0.5, cy = y + Math.sin(la) * l * 0.5;
        parts.push(`<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${(l * 0.5).toFixed(1)}" ry="${(7 + l * 0.05).toFixed(1)}" transform="rotate(${((la * 180) / Math.PI).toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})"/>`);
      }
    }
    const ex = ox + Math.cos(ang + bend) * len, ey = oy + Math.sin(ang + bend) * len;
    parts.push(`<path d="M${ox.toFixed(1)} ${oy.toFixed(1)} Q${(ox + Math.cos(ang) * len * 0.5).toFixed(1)} ${(oy + Math.sin(ang) * len * 0.5).toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="#000" stroke-width="7" fill="none"/>`);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 800"><defs><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><g filter="url(#b)" fill="#000">${parts.join('')}</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
const FRONDS_NEAR = frondsSvg(5, 3, 3);
const FRONDS_FAR = frondsSvg(12, 41, 4);

/** Light mode only: frond shadows cast through the glass, swaying in a slow breeze (CSS, compositor-only). */
export function Leaves() {
  return (
    <div aria-hidden className="hero-leaves-wrap absolute inset-0 dark:hidden" data-testid="hero-leaves">
      <img src={FRONDS_FAR} alt="" className="hero-leaves hero-leaves-far" decoding="async" />
      <img src={FRONDS_NEAR} alt="" className="hero-leaves hero-leaves-near" decoding="async" />
    </div>
  );
}
