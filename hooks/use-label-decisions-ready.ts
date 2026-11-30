import { useCallback, useSyncExternalStore } from 'react';
import { LABEL_DECISIONS_MAX_AGE_MS, readLabelDecisions } from '@/services/label-decision-feed';

type DecisionFeed = Parameters<typeof readLabelDecisions>[0];
const serverSnapshot = () => false;

/** A time-bounded external snapshot. Reading it never starts a network request. */
export function useLabelDecisionsReady(feed: DecisionFeed): boolean {
  const getSnapshot = useCallback(() => readLabelDecisions(feed, Date.now()).ok, [feed]);
  const subscribe = useCallback((onChange: () => void) => {
    const current = readLabelDecisions(feed, Date.now());
    if (!current.ok) return () => {};
    // Match the existing expiry margin. getSnapshot also checks the clock on
    // unrelated renders, so a throttled timer cannot keep stale data ready.
    const timer = setTimeout(onChange, Math.max(0, LABEL_DECISIONS_MAX_AGE_MS - current.ageMs) + 50);
    return () => clearTimeout(timer);
  }, [feed]);
  return useSyncExternalStore(subscribe, getSnapshot, serverSnapshot);
}
