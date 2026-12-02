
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
 * Two 2D canvases (sprites, DPR ≤ 1.5). Plays only while the hero is on screen and the tab is visible.
 *
 * This module is the renderer only — no DOM access — so it runs unchanged either in a Web Worker on
 * OffscreenCanvases (preferred: the footage never competes with the page's own animations for the main
 * thread) or, where OffscreenCanvas is missing, on the main thread. See Atmosphere.tsx.
 * Reduced motion: still plays (like the marquees) as a "calm cut" — the camera holds still (no dolly, zoom
 * or parallax); everything else drifts as normal.
 */
type Mote = { x: number; y: number; z: number; r: number; a: number; tw: number; ph: number; vx: number; vy: number };
type Orb = { x: number; y: number; r: number; a: number; sp: number; ph: number; z: number; warm: boolean };
/** A large, soft cloud of light that wanders slowly across the hero (fractions of W/H). */
type Veil = { cx: number; cy: number; r: number; a: number; ax: number; ay: number; sp: number; ph: number; img: Surface };
/** A ✦ sparkle (the logo's star) that flashes somewhere in the light, then reappears elsewhere. */
type Spark = { period: number; off: number; size: number; i: number };

const rnd = (seed: number) => { const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const TAU = Math.PI * 2;
/** 0 → 1 → 0 bump over [a, b] (smooth), 0 outside. */
const bump = (u: number, a: number, b: number) => (u <= a || u >= b ? 0 : Math.sin(((u - a) / (b - a)) * Math.PI) ** 2);

function paintSprite(c: Surface, rgb: string, mid: number, midA: number) {
  const g = c.getContext('2d') as Ctx2D;
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${rgb},1)`);
  gr.addColorStop(mid, `rgba(${rgb},${midA})`);
  gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}

export type Surface = HTMLCanvasElement | OffscreenCanvas;
type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** Size of the hero, its copy block (the quiet zone) and the viewport, measured on the main thread. */
export type AtmosFrame = { W: number; H: number; dpr: number; vw: number; vh: number; quiet: { x: number; y: number; w: number; h: number } };
export type AtmosOptions = { calm: boolean; dark: boolean; t0: number };

/** Detail canvas + quarter-resolution soft canvas → { resize, setDark, draw }. `make` creates sprite canvases. */
export function createAtmosphere(cv: Surface, sv: Surface, make: (w: number, h: number) => Surface, opts: AtmosOptions) {
  const ctx = cv.getContext('2d') as Ctx2D | null, sctx = sv.getContext('2d') as Ctx2D | null;
  if (!ctx || !sctx) return null;
  const calm = opts.calm;
  const sprite = (rgb: string, mid: number, midA: number) => paintSprite(make(64, 64), rgb, mid, midA);
  const SOFT = 0.25;

  let W = 0, H = 0, dpr = 1, dark = opts.dark, vw0 = 1, vh0 = 1;
  let motes: Mote[] = [], orbs: Orb[] = [], veils: Veil[] = [], sparks: Spark[] = [];
  let moteImg: Surface, orbImg: Surface, orbWarmImg: Surface, sparkGlow: Surface;
  let keyImg: Surface, leakImg: Surface, cloudImg: Surface;
  const hush = sprite('0,0,0', 0.62, 1);
  // Quiet zone: the headline / lead / CTA block (measured), where the footage steps back.
  const quiet = { x: 0, y: 0, w: 0, h: 0 };
  // The clock starts at a fixed point in the loop, so every visit opens on the same composed frame: a clear
  // sky (the next cloud is ~12 s away), a warm light leak swelling in as the page settles, festoons shimmering.
  const t0 = opts.t0;

  const palette = () => {
    moteImg = dark ? sprite('255,247,232', 0.25, 0.5) : sprite('176,134,80', 0.32, 0.5);
    orbImg = dark ? sprite('226,201,165', 0.6, 0.55) : sprite('255,252,246', 0.55, 0.65);
    orbWarmImg = dark ? sprite('255,186,120', 0.55, 0.5) : sprite('240,208,160', 0.55, 0.55);
    sparkGlow = dark ? sprite('255,236,205', 0.18, 0.35) : sprite('214,170,110', 0.2, 0.35);
    keyImg = dark ? sprite('236,212,172', 0.4, 0.4) : sprite('255,246,226', 0.45, 0.55);
    leakImg = dark ? sprite('255,140,80', 0.4, 0.45) : sprite('250,190,140', 0.4, 0.45);
    cloudImg = sprite('118,104,92', 0.5, 0.55);
    const vs = dark
      ? [sprite('207,182,143', 0.45, 0.4), sprite('255,170,100', 0.45, 0.35), sprite('190,205,220', 0.45, 0.3)]
      : [sprite('236,206,160', 0.45, 0.45), sprite('255,252,244', 0.5, 0.6), sprite('226,196,150', 0.45, 0.4)];
    veils = (dark
      ? [{ cx: 0.74, cy: 0.18, r: 0.62, a: 0.2, ax: 0.16, ay: 0.12, sp: 0.00021, ph: 0.4 },
         { cx: 0.5, cy: 0.62, r: 0.5, a: 0.11, ax: 0.22, ay: 0.14, sp: 0.00016, ph: 2.1 },
         { cx: 0.24, cy: 0.3, r: 0.46, a: 0.09, ax: 0.14, ay: 0.16, sp: 0.00025, ph: 4.2 }]
      : [{ cx: 0.78, cy: 0.16, r: 0.62, a: 0.34, ax: 0.14, ay: 0.1, sp: 0.00019, ph: 0.9 },
         { cx: 0.6, cy: 0.55, r: 0.5, a: 0.5, ax: 0.2, ay: 0.14, sp: 0.00015, ph: 2.7 },
         { cx: 0.3, cy: 0.25, r: 0.42, a: 0.2, ax: 0.16, ay: 0.12, sp: 0.00023, ph: 4.6 }]
    ).map((v, i) => ({ ...v, img: vs[i] }));
  };

  const seed = () => {
    const area = W * H;
    const n = Math.round(Math.max(40, Math.min(170, area / (W < 640 ? 9000 : 7000))));
    motes = Array.from({ length: n }, (_, i) => {
      const z = 0.35 + rnd(i + 1) * 0.65;
      return { x: rnd(i + 11) * W, y: rnd(i + 21) * H, z, r: 0.9 + z * (dark ? 2.3 : 2.1), a: 0.45 + rnd(i + 31) * 0.55,
        tw: 0.0006 + rnd(i + 41) * 0.0016, ph: rnd(i + 51) * TAU, vx: 0, vy: 0 };
    });
    const m = W < 640 ? 0.6 : 1;
    orbs = Array.from({ length: Math.round((dark ? 18 : 10) * m) }, (_, i) => {
      const z = 0.3 + rnd(i + 101) * 0.7;
      // Dark: festoon lights along the glass roof (upper band) and down the right side.
      // Light: sun flares clustered near the sun (upper right).
      const x = dark ? W * (0.34 + rnd(i + 111) * 0.66) : W * (0.55 + rnd(i + 111) * 0.45);
      const y = dark ? H * (0.03 + rnd(i + 121) ** 1.6 * 0.5) : H * (0.02 + rnd(i + 121) * 0.38);
      return { x, y, z, r: (dark ? 18 : 24) + z * (dark ? 52 : 60), a: dark ? 0.16 + rnd(i + 131) * 0.22 : 0.4 + rnd(i + 131) * 0.35,
        sp: 0.00018 + rnd(i + 141) * 0.00028, ph: rnd(i + 151) * TAU, warm: rnd(i + 161) > 0.6 };
    });
    sparks = Array.from({ length: Math.round((dark ? 9 : 7) * m) }, (_, i) => ({
      period: 2600 + rnd(i + 201) * 3400, off: rnd(i + 211) * 6000, size: 5 + rnd(i + 221) * 7, i }));
  };

  // Where the light is: the dark beam (CSS .hero-beam: 40vw wide, rotated ~32° about the hero's top
  // right) or the light-mode sun (.hero-sun: 90vmax disc centred off the top right).
  let mask: (x: number, y: number) => number = () => 1;
  const geometry = () => {
    const vw = vw0 / 100, vmax = Math.max(vw0, vh0) / 100;
    if (dark) {
      const a = (32 * Math.PI) / 180, px = W * 1.02, py = -0.36 * H;
      const x0 = px - 20 * vw * Math.cos(a), y0 = py - 20 * vw * Math.sin(a);
      const dx = -Math.sin(a), dy = Math.cos(a), s2 = 2 * (8.5 * vw) ** 2;
      mask = (x, y) => { const d = (x - x0) * dy - (y - y0) * dx; return Math.exp(-(d * d) / s2); };
    } else {
      const cx = W * 1.1 - 45 * vmax, cy = -0.3 * H + 45 * vmax, s2 = 2 * (34 * vmax) ** 2;
      mask = (x, y) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / s2);
    }
  };

  const resize = (f: AtmosFrame) => {
    W = Math.max(1, Math.round(f.W)); H = Math.max(1, Math.round(f.H));
    dpr = f.dpr; vw0 = f.vw; vh0 = f.vh;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    sv.width = Math.max(1, Math.ceil(W * SOFT)); sv.height = Math.max(1, Math.ceil(H * SOFT));
    Object.assign(quiet, f.quiet);
    geometry(); seed();
  };

  let last = 0;
  const draw = (now: number) => {
    const t = now - t0;
    const dt = last ? Math.min(3, (now - last) / 16.67) : 1;
    last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    sctx.setTransform(sv.width / W, 0, 0, sv.height / H, 0, 0);
    sctx.clearRect(0, 0, W, H);
    const D = Math.max(W, H), phone = W < 640;

    // ---- camera: slow dolly + a breath of zoom; `cam(x, y, depth)` projects a point at a depth (0 far … 1 near)
    const camOn = calm ? 0 : 1; // calm cut: the camera holds still
    const camX = camOn * (Math.sin((t / 38000) * TAU) * (phone ? 26 : 60) + Math.sin((t / 91000) * TAU) * 20);
    const camY = camOn * Math.sin((t / 53000) * TAU + 1.3) * (phone ? 14 : 26);
    const zoom = camOn * 0.035 * Math.sin((t / 46000) * TAU);
    const cxm = W * 0.6, cym = H * 0.4;
    const camPX = (x: number, z: number) => cxm + (x - cxm) * (1 + zoom * z) - camX * z;
    const camPY = (y: number, z: number) => cym + (y - cym) * (1 + zoom * z) - camY * z;

    // ---- the timeline's "moments"
    // Key light: a soft pool roaming the room (≈ 26 s × 17 s Lissajous), biased to the right of the copy.
    const kx = W * (0.68 + 0.25 * Math.sin((t / 26000) * TAU)), ky = H * (0.44 + 0.3 * Math.sin((t / 17000) * TAU + 1.1));
    // Light: a cloud passes the sun every 23 s (9 s crossing). cover = how much the sun is veiled.
    const cu = (t % 23000) / 23000, cover = dark ? 0 : bump(cu, 0.18, 0.58);
    // Light leak from the edge of frame every 31 s.
    const lu = (t % 31000) / 31000, leak = bump(lu, 0.55, 0.78);
    // Dark: a shimmer rolls across the festoon lights every 13 s (front travels -0.2 → 1.2 in ~4 s).
    const su = (t % 13000) / 13000, front = -0.2 + (su / 0.32) * 1.4, shimmerOn = dark && su < 0.32;

    // ---- soft layer (quarter resolution)
    sctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

    // Veils (far: depth .25)
    for (const v of veils) {
      const x = camPX(W * (v.cx + v.ax * Math.sin(t * v.sp + v.ph)), 0.25), y = camPY(H * (v.cy + v.ay * Math.cos(t * v.sp * 0.73 + v.ph)), 0.25);
      const r = D * v.r * (0.92 + 0.08 * Math.sin(t * v.sp * 1.9 + v.ph));
      sctx.globalAlpha = v.a * (0.75 + 0.25 * Math.sin(t * v.sp * 2.6 + v.ph * 2)) * (1 - 0.45 * cover);
      sctx.drawImage(v.img, x - r, y - r, r * 2, r * 2);
    }
    // Key light pool (mid depth)
    {
      const r = D * (phone ? 0.42 : 0.3) * (0.9 + 0.1 * Math.sin((t / 7000) * TAU));
      const x = camPX(kx, 0.5), y = camPY(ky, 0.5);
      sctx.globalAlpha = (dark ? 0.2 : 0.34) * (1 - 0.6 * cover);
      sctx.drawImage(keyImg, x - r, y - r, r * 2, r * 2);
    }
    // Light mode: the passing cloud (a soft warm-grey shadow drifting right → left across the upper room)
    if (cover > 0.001) {
      sctx.globalCompositeOperation = 'source-over';
      const cp = (cu - 0.1) / 0.56; // 0 → 1 across the crossing
      const r = D * 0.55, x = W * (1.25 - cp * 1.15), y = H * 0.18;
      sctx.globalAlpha = 0.16 * cover;
      sctx.drawImage(cloudImg, x - r * 1.3, y - r * 0.8, r * 2.6, r * 1.6);
    }
    // Light leak: a warm bloom swelling in from the top-right edge of frame, then fading.
    if (leak > 0.001) {
      sctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      const r = D * 0.5;
      sctx.globalAlpha = (dark ? 0.2 : 0.16) * leak;
      sctx.drawImage(leakImg, W * 1.02 - r, H * (0.05 + 0.1 * leak) - r, r * 2, r * 2);
    }
    // Light mode: the sun returns from behind the cloud with a soft bloom.
    if (!dark) {
      const bloom = bump(cu, 0.52, 0.72);
      if (bloom > 0.001) {
        const r = D * 0.45;
        sctx.globalCompositeOperation = 'source-over';
        sctx.globalAlpha = 0.3 * bloom;
        sctx.drawImage(keyImg, W * 0.92 - r, H * 0.08 - r, r * 2, r * 2);
      }
    }

    // ---- detail layer (full resolution)
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

    // Bokeh / flares (depth = their z)
    for (const o of orbs) {
      const x = camPX(o.x + Math.sin(t * o.sp + o.ph) * 48 * o.z, 0.35 + o.z * 0.4);
      const y = camPY(o.y + Math.cos(t * o.sp * 0.8 + o.ph) * 30 * o.z, 0.35 + o.z * 0.4);
      let a = o.a * (0.62 + 0.38 * Math.sin(t * o.sp * 2.3 + o.ph));
      if (shimmerOn) a *= 1 + 1.6 * Math.exp(-(((x / W) - front) ** 2) / 0.006);
      a *= 1 - 0.75 * cover;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(o.warm ? orbWarmImg : orbImg, x - o.r, y - o.r, o.r * 2, o.r * 2);
      ctx.globalAlpha = Math.min(1, a) * (dark ? 0.55 : 0.35);
      ctx.strokeStyle = dark ? 'rgba(240,222,190,0.5)' : 'rgba(214,184,140,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, o.r * 0.62, 0, TAU); ctx.stroke();
    }

    // Motes (near: depth = their z), lit by the beam / sun and by the roaming key light
    const rise = dark ? 0.06 : -0.18;
    ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
    for (const m of motes) {
      {
        const ang = Math.sin(m.x * 0.0021 + t * 0.00011 + m.ph) + Math.cos(m.y * 0.0017 - t * 0.00009);
        m.vx += (Math.cos(ang) * 0.42 * m.z - m.vx) * 0.02 * dt;
        m.vy += (Math.sin(ang) * 0.3 * m.z + rise * m.z - m.vy) * 0.02 * dt;
        m.x += m.vx * dt; m.y += m.vy * dt;
        if (m.x < -80) m.x = W + 80; else if (m.x > W + 80) m.x = -80;
        if (m.y < -40) m.y = H + 40; else if (m.y > H + 40) m.y = -40;
      }
      const x = camPX(m.x, 0.5 + m.z * 0.7), y = camPY(m.y, 0.5 + m.z * 0.7);
      const lit = mask(x, y) * (1 - 0.6 * cover);
      const dk = Math.hypot(x - kx, y - ky), kr = D * 0.24, key = dk < kr ? (1 - dk / kr) : 0;
      const tw = 0.55 + 0.45 * Math.sin(t * m.tw * 1.6 + m.ph);
      const a = Math.min(1, m.a * tw * ((dark ? 0.34 : 0.26) + 0.9 * lit + key * 0.9));
      if (a < 0.015) continue;
      const s = m.r * (2.6 + key * 0.9);
      ctx.globalAlpha = a;
      ctx.drawImage(moteImg, x - s, y - s, s * 2, s * 2);
    }

    // ✦ sparkles: each flashes for ~30% of its cycle, then reappears somewhere new (biased into the light).
    ctx.fillStyle = dark ? '#FFF4E2' : '#B48A52';
    for (const sp of sparks) {
      const k = Math.floor((t + sp.off) / sp.period), ph = ((t + sp.off) % sp.period) / sp.period;
      if (ph > 0.32) continue;
      const life = Math.sin((ph / 0.32) * Math.PI) ** 2 * (1 - 0.7 * cover);
      let x = 0, y = 0;
      for (let tries = 0; tries < 4; tries++) {
        x = W * (0.08 + rnd(k * 13 + sp.i * 7 + tries) * 0.9); y = H * (0.04 + rnd(k * 17 + sp.i * 5 + tries) * 0.86);
        if (mask(x, y) > 0.35 || Math.hypot(x - kx, y - ky) < D * 0.2 || tries === 3) break;
      }
      const sz = sp.size * (0.5 + 0.7 * life), rot = (ph / 0.32) * 1.2 + sp.i;
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      ctx.globalAlpha = life * (dark ? 0.55 : 0.4);
      ctx.drawImage(sparkGlow, x - sz * 3, y - sz * 3, sz * 6, sz * 6);
      ctx.globalAlpha = life * (dark ? 0.95 : 0.8);
      ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath();
      ctx.moveTo(0, -sz); ctx.quadraticCurveTo(0, 0, sz, 0); ctx.quadraticCurveTo(0, 0, 0, sz);
      ctx.quadraticCurveTo(0, 0, -sz, 0); ctx.quadraticCurveTo(0, 0, 0, -sz); ctx.fill(); ctx.restore();
    }

    // Step back behind the copy: erase most of what was drawn there, with soft edges.
    if (quiet.w) {
      const pad = 110;
      for (const c of [ctx, sctx]) {
        c.globalCompositeOperation = 'destination-out';
        c.globalAlpha = 0.92;
        c.drawImage(hush, quiet.x - pad, quiet.y - pad, quiet.w + pad * 2, quiet.h + pad * 2);
      }
    }
    for (const c of [ctx, sctx]) { c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; }
  };

  palette();
  const setDark = (d: boolean) => { if (d === dark) return false; dark = d; palette(); geometry(); seed(); return true; };
  return { resize, setDark, draw };
}
