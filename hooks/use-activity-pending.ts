import { usePools } from '@/components/pools-provider';
import { usePoolSession } from '@/hooks/use-pool-session';

/** Readiness only: never fetch on opening a history surface. Keep known rows visible. */
export function useActivityPending({ personal = true, chainIds }: { personal?: boolean; chainIds?: ReadonlySet<number> } = {}) {
  const { data } = usePools();
  const { keysReady } = usePoolSession();
  const feedPending = chainIds?.size
    ? data.historyPendingChainIds.some(id => chainIds.has(id))
    : data.historyPendingChainIds.length > 0;
  return feedPending || (personal && keysReady && (!data.holdingsReady || data.spendClassificationPending));
}
