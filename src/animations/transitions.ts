/**
 * Motion tokens for Motion for React (framer-motion).
 * Mirrors the CSS custom properties in styles/index.css so CSS and JS motion feel identical.
 */
export const duration = {
  instant: 0.1,
  fast: 0.14,
  standard: 0.18,
  medium: 0.24,
  slow: 0.32,
} as const;

export const ease = {
  standard: [0.2, 0, 0, 1],
  enter: [0, 0, 0.2, 1],
  exit: [0.4, 0, 1, 1],
  /** Editorial settle — long, calm deceleration used by the landing's reveals. */
  aurelia: [0.22, 1, 0.36, 1],
} as const satisfies Record<string, [number, number, number, number]>;

type Bezier = [number, number, number, number];

/** Ready-made transitions — entrances ease out, exits are faster and ease in. */
export const t = {
  enter: (d: number = duration.medium) => ({ duration: d, ease: ease.enter as unknown as Bezier }),
  exit: (d: number = duration.fast) => ({ duration: d, ease: ease.exit as unknown as Bezier }),
  standard: (d: number = duration.standard) => ({ duration: d, ease: ease.standard as unknown as Bezier }),
  /** Shared-layout indicators (tabs, nav): critically damped, no bounce */
  indicator: { type: 'spring', stiffness: 520, damping: 42, mass: 0.9 } as const,
  /** Sidebar active-page highlight: a softer, critically damped glide between items (~0.6s, no bounce). */
  navIndicator: { type: 'spring', stiffness: 150, damping: 24.5, mass: 1 } as const,
  /** Size/position changes for lists */
  layout: { type: 'spring', stiffness: 480, damping: 40, mass: 0.8 } as const,
};

/**
 * Editorial motion tokens (landing page). One vocabulary for every reveal so the page moves as a whole:
 * quick = hovers, base = reveals, slow = masked type, draw = SVG line drawing.
 */
export const editorial = {
  dur: { quick: 0.18, base: 0.42, slow: 0.8, draw: 1.2 },
  stagger: { lines: 0.08, items: 0.06 },
  rise: 14,
  ease: ease.aurelia as unknown as Bezier,
  press: { type: 'spring', stiffness: 420, damping: 30 } as const,
  float: { type: 'spring', stiffness: 170, damping: 24, mass: 0.55 } as const,
} as const;
