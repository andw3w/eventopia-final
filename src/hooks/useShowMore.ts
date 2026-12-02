import { useEffect, useState } from 'react';

/**
 * Progressive list rendering (round 9): shows the first `step` items and grows by `step` on demand.
 * `resetKey` (filter, tab, search, event…) starts over at the first page whenever the view changes.
 */
export function useShowMore<T>(items: T[], resetKey: string, step = 50) {
  const [count, setCount] = useState(step);
  useEffect(() => { setCount(step); }, [resetKey, step]);
  return {
    visible: items.length > count ? items.slice(0, count) : items,
    remaining: Math.max(0, items.length - count),
    total: items.length,
    more: () => setCount((c) => c + step),
    step,
  };
}
