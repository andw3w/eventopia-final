/**
 * Hero atmosphere, off the main thread: the two OffscreenCanvases are drawn here at 30 fps and their frames go
 * straight to the compositor. The main thread only sends sizes, the theme and play / pause (see Atmosphere.tsx).
 */
import { createAtmosphere, type AtmosFrame } from './atmos-engine';

type Msg =
  | { type: 'init'; cv: OffscreenCanvas; sv: OffscreenCanvas; calm: boolean; dark: boolean; epoch: number; frame: AtmosFrame }
  | { type: 'resize'; frame: AtmosFrame }
  | { type: 'theme'; dark: boolean }
  | { type: 'play'; on: boolean };

// Typed locally (not via lib "webworker", which would leak worker globals into the whole project).
type WorkerScope = {
  onmessage: ((e: MessageEvent<Msg>) => void) | null;
  requestAnimationFrame?: (cb: (t: number) => void) => number;
  cancelAnimationFrame?: (id: number) => void;
  setTimeout: (cb: () => void, ms: number) => number;
};
const scope = self as unknown as WorkerScope;
const raf: (cb: (t: number) => void) => number =
  typeof scope.requestAnimationFrame === 'function' ? (cb) => scope.requestAnimationFrame!(cb) : (cb) => scope.setTimeout(() => cb(performance.now()), 16);
const caf = (id: number) => (typeof scope.cancelAnimationFrame === 'function' ? scope.cancelAnimationFrame!(id) : clearTimeout(id));

let eng: ReturnType<typeof createAtmosphere> = null;
let id = 0, playing = false, lastDraw = 0;
const loop = (now: number) => {
  // 30 fps, like footage (the drift is < 1 px per frame).
  if (now - lastDraw >= 30) { lastDraw = now; eng?.draw(now); }
  id = raf(loop);
};
const play = (on: boolean) => {
  if (on === playing) return;
  playing = on;
  if (on) { lastDraw = 0; id = raf(loop); } else { caf(id); id = 0; }
};

scope.onmessage = (e: MessageEvent<Msg>) => {
  const m = e.data;
  if (m.type === 'init') {
    // The clock is shared with the page: `epoch` is an absolute time, so the loop opens on the composed frame.
    const t0 = m.epoch - performance.timeOrigin;
    eng = createAtmosphere(m.cv, m.sv, (w, h) => new OffscreenCanvas(w, h), { calm: m.calm, dark: m.dark, t0 });
    eng?.resize(m.frame);
    eng?.draw(performance.now());
  } else if (!eng) return;
  else if (m.type === 'resize') { eng.resize(m.frame); if (!playing) eng.draw(performance.now()); }
  else if (m.type === 'theme') { if (eng.setDark(m.dark) && !playing) eng.draw(performance.now()); }
  else if (m.type === 'play') play(m.on);
};
