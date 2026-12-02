/**
 * Capacity vs. what the venue holds, as one short line for the field under a capacity input.
 * Over the limit is an error; exactly full is a quiet heads-up; anything else is just the hint.
 */
export type CapacityNote = { tone: 'error' | 'warning' | 'hint'; text: string; overBy: number };

export function capacityNote(count: number, holds: number | undefined): CapacityNote | undefined {
  if (!holds || holds <= 0) return undefined;
  if (count > holds) return { tone: 'error', text: `Over by ${count - holds} · venue holds ${holds}`, overBy: count - holds };
  if (count === holds) return { tone: 'warning', text: `Venue full · ${holds} seats`, overBy: 0 };
  return { tone: 'hint', text: `Venue holds ${holds}`, overBy: 0 };
}
