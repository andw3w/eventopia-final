import type { SeatShape, SeatTable } from '@/types';

/*
 * Seating floor model: what each kind of item is, how many seats it can hold, and its geometry. Geometry is
 * expressed in floor units — 1u = 1% of the floor's width — so a plan looks identical at any screen size.
 */

export type ShapeGroup = 'tables' | 'seating' | 'room';
export interface ShapeSpec { label: string; group: ShapeGroup; min: number; max: number; seats: number; prefix: string; hint: string }

export const SHAPES: Record<SeatShape, ShapeSpec> = {
  round: { label: 'Round table', group: 'tables', min: 2, max: 14, seats: 8, prefix: 'Table', hint: 'Dinners and banquets' },
  square: { label: 'Square table', group: 'tables', min: 1, max: 12, seats: 4, prefix: 'Table', hint: 'Small groups, seats on four sides' },
  long: { label: 'Long table', group: 'tables', min: 2, max: 30, seats: 10, prefix: 'Table', hint: 'Seated on both sides' },
  oval: { label: 'Oval table', group: 'tables', min: 4, max: 20, seats: 10, prefix: 'Table', hint: 'Boardroom style' },
  head: { label: 'Head table', group: 'tables', min: 1, max: 20, seats: 6, prefix: 'Head table', hint: 'One side only, facing the room' },
  cocktail: { label: 'Cocktail table', group: 'tables', min: 1, max: 6, seats: 4, prefix: 'Cocktail', hint: 'High-top with stools' },
  chair: { label: 'Single chair', group: 'seating', min: 1, max: 1, seats: 1, prefix: 'Seat', hint: 'A one-seater for one guest' },
  row: { label: 'Chair row', group: 'seating', min: 2, max: 24, seats: 8, prefix: 'Row', hint: 'Theatre-style row of chairs' },
  sofa: { label: 'Lounge sofa', group: 'seating', min: 2, max: 5, seats: 3, prefix: 'Lounge', hint: 'Relaxed seating, 2–5 guests' },
  stage: { label: 'Stage', group: 'room', min: 0, max: 0, seats: 0, prefix: 'Stage', hint: 'Room feature' },
  podium: { label: 'Podium', group: 'room', min: 0, max: 0, seats: 0, prefix: 'Podium', hint: 'Lectern or screen' },
  dancefloor: { label: 'Dance floor', group: 'room', min: 0, max: 0, seats: 0, prefix: 'Dance floor', hint: 'Room feature' },
  bar: { label: 'Bar', group: 'room', min: 0, max: 0, seats: 0, prefix: 'Bar', hint: 'Drinks counter' },
  buffet: { label: 'Buffet', group: 'room', min: 0, max: 0, seats: 0, prefix: 'Buffet', hint: 'Food station' },
  entrance: { label: 'Entrance', group: 'room', min: 0, max: 0, seats: 0, prefix: 'Entrance', hint: 'Doors' },
};
export const GROUPS: { id: ShapeGroup; label: string }[] = [{ id: 'tables', label: 'Tables' }, { id: 'seating', label: 'Seating' }, { id: 'room', label: 'Room' }];

/** Spec for a stored shape; unknown (legacy) values behave like a round table. */
export const specOf = (shape: string): ShapeSpec => SHAPES[shape as SeatShape] ?? SHAPES.round;
/** Room features (stage, bar…) are landmarks: they never hold guests. */
export const isFixture = (shape: string) => specOf(shape).max === 0;
export const clampSeats = (shape: string, n: number) => { const s = specOf(shape); return Math.max(s.min, Math.min(s.max, Math.round(Number(n) || 0))); };
export const normRotation = (deg: number) => ((Math.round(deg) % 360) + 360) % 360;

/** Next free name for a new item of this shape: "Table 4", "Row 2", "Stage" (then "Stage 2"). */
export function nextName(shape: SeatShape, existing: Pick<SeatTable, 'name'>[]) {
  const { prefix } = SHAPES[shape];
  const names = new Set(existing.map((t) => t.name));
  if (isFixture(shape) && !names.has(prefix)) return prefix;
  for (let i = 1; ; i++) if (!names.has(`${prefix} ${i}`)) return `${prefix} ${i}`;
}

/* ------------------------------------------------------------------ geometry (floor units) */

export type Body = 'circle' | 'ellipse' | 'rect' | 'sofa' | 'none' | 'stage' | 'podium' | 'dancefloor' | 'bar' | 'buffet' | 'entrance';
/** A chair: centre relative to the item centre, facing angle (deg; 0 = back towards the top), scale. */
export interface Chair { x: number; y: number; a: number; s: number }
export interface Geometry { body: Body; w: number; h: number; chairs: Chair[]; /** outer box incl. chairs */ ow: number; oh: number }

const PITCH = 3.2; // chair spacing along an edge
const GAP = 1.75; // chair centre distance from the table edge
export const CHAIR = { w: 2.3, h: 2.1 };

const ring = (n: number, rx: number, ry: number, s = 1): Chair[] => Array.from({ length: n }, (_, k) => {
  const th = (k / n) * Math.PI * 2 - Math.PI / 2;
  return { x: Math.cos(th) * rx, y: Math.sin(th) * ry, a: (th * 180) / Math.PI + 90, s };
});
const line = (n: number, length: number, y: number, a: number): Chair[] => Array.from({ length: n }, (_, k) => ({ x: -length / 2 + (length / n) * (k + 0.5), y, a, s: 1 }));

export function geometry(t: Pick<SeatTable, 'shape' | 'seats'>): Geometry {
  const n = Math.max(0, t.seats);
  let body: Body = 'rect'; let w = 6; let h = 6; let chairs: Chair[] = [];
  switch (t.shape) {
    case 'round': { body = 'circle'; w = h = Math.max(5.6, (n * PITCH) / Math.PI); chairs = ring(n, w / 2 + GAP * 0.8, h / 2 + GAP * 0.8); break; }
    case 'cocktail': { body = 'circle'; w = h = 3.4; chairs = ring(n, w / 2 + 1.5, h / 2 + 1.5, 0.8); break; }
    case 'oval': { body = 'ellipse'; w = Math.max(10, Math.ceil(n / 2) * PITCH + 2); h = Math.max(5.6, w * 0.44); chairs = ring(n, w / 2 + GAP * 0.8, h / 2 + GAP * 0.8); break; }
    case 'square': {
      const per = [0, 1, 2, 3].map((i) => Math.floor(n / 4) + (i < n % 4 ? 1 : 0)); // top, right, bottom, left
      w = h = Math.max(5.2, Math.max(...per) * PITCH + 1);
      const o = w / 2 + GAP * 0.75;
      chairs = [...line(per[0], w, -o, 0), ...line(per[2], w, o, 180),
        ...line(per[1], h, 0, 0).map((c) => ({ x: o, y: c.x, a: 90, s: 1 })), ...line(per[3], h, 0, 0).map((c) => ({ x: -o, y: c.x, a: 270, s: 1 }))];
      break;
    }
    case 'long': { const top = Math.ceil(n / 2); w = Math.max(6, top * PITCH + 1); h = 4.6; const o = h / 2 + GAP * 0.75; chairs = [...line(top, w, -o, 0), ...line(n - top, w, o, 180)]; break; }
    case 'head': { w = Math.max(6, n * PITCH + 1); h = 4; chairs = line(n, w, -(h / 2 + GAP * 0.75), 0); break; }
    case 'row': { body = 'none'; w = Math.max(3, n * 3); h = 2.6; chairs = line(n, w, 0, 180); break; }
    case 'chair': { body = 'none'; w = h = 2.6; chairs = [{ x: 0, y: 0, a: 180, s: 1 }]; break; }
    case 'sofa': { body = 'sofa'; w = n * 3.3 + 1.4; h = 3.8; break; }
    case 'stage': { body = 'stage'; w = 26; h = 8.5; break; }
    case 'podium': { body = 'podium'; w = 4.6; h = 3; break; }
    case 'dancefloor': { body = 'dancefloor'; w = h = 15; break; }
    case 'bar': { body = 'bar'; w = 15; h = 3.8; break; }
    case 'buffet': { body = 'buffet'; w = 13; h = 3.6; break; }
    case 'entrance': { body = 'entrance'; w = 9; h = 2.2; break; }
    default: { body = 'circle'; w = h = Math.max(5.6, (n * PITCH) / Math.PI); chairs = ring(n, w / 2 + GAP * 0.8, h / 2 + GAP * 0.8); }
  }
  const cx = chairs.reduce((m, c) => Math.max(m, Math.abs(c.x) + (CHAIR.w * c.s) / 2), 0);
  const cy = chairs.reduce((m, c) => Math.max(m, Math.abs(c.y) + (CHAIR.h * c.s) / 2), 0);
  return { body, w, h, chairs, ow: Math.max(w, cx * 2), oh: Math.max(h, cy * 2) };
}

/** Half extents (floor units) of the item's rotated outer box — for spacing and keeping items on the floor. */
export function halfExtents(t: Pick<SeatTable, 'shape' | 'seats' | 'rotation'>) {
  const g = geometry(t); const r = ((t.rotation ?? 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(r)); const s = Math.abs(Math.sin(r));
  return { hx: (g.ow * c + g.oh * s) / 2, hy: (g.ow * s + g.oh * c) / 2 };
}

/** Floor proportions: width : height. Positions are % of each, sizes are % of the width. */
export const FLOOR_RATIO = 16 / 10;

/** A free spot for a new item (in %), scanning the floor in reading order; centre if it's packed. */
export function freeSpot(item: Pick<SeatTable, 'shape' | 'seats'>, placed: Pick<SeatTable, 'shape' | 'seats' | 'rotation' | 'x' | 'y'>[]) {
  const me = halfExtents(item);
  const toY = FLOOR_RATIO; // y% → width units
  for (let y = 12; y <= 88; y += 6) {
    for (let x = 8; x <= 92; x += 4) {
      if (x - me.hx < 1 || x + me.hx > 99 || (y / toY) - me.hy < 0.6 || (y / toY) + me.hy > 100 / toY - 0.6) continue;
      const clear = placed.every((p) => { const o = halfExtents(p); return Math.abs(p.x - x) > o.hx + me.hx + 1.2 || Math.abs(p.y / toY - y / toY) > o.hy + me.hy + 1.2; });
      if (clear) return { x, y };
    }
  }
  return { x: 50, y: 50 };
}
