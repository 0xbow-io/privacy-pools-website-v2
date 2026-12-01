import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { mainnetChainIds } from '@/config/chains';
import { feedData, publicFeeds } from '@/services/public-feed-scheduler';
import { feedEventSnapshot, loadPoolEventSnapshot } from '@/services/snapshot-source';
import { currentPriceProtocolHistory } from '@/services/protocol-tvl-history';
import type { EventSnapshotResponse } from '@/services/api-types';
import type { GlobalStatisticsView } from './use-global-statistics';

/** Local reconstruction from held public snapshots, using Explore's exact current valuation basis. */
export function useProtocolTvlHistory(stats: GlobalStatisticsView) {
  const testnet = stats.totals.isTestnetScope ? stats.chainId : null;
  const chains = useMemo(() => testnet === null ? mainnetChainIds : [testnet], [testnet]);
  const keys = useMemo(() => chains.map(feedEventSnapshot), [chains]);
  const subscribe = useCallback((changed: () => void) => {
    const off = keys.map(key => publicFeeds.subscribe(key, changed));
    return () => off.forEach(unsubscribe => unsubscribe());
  }, [keys]);
  const version = useSyncExternalStore(subscribe, () => JSON.stringify(keys.map(key => {
    const state = publicFeeds.read(key);
    return [state.status, state.status === 'ready' ? state.at : state.status === 'error' ? state.dataAt : null];
  })), () => '');
  const [result, setResult] = useState<{ snapshots?: EventSnapshotResponse[]; error?: string } | null>(null);
  useEffect(() => {
    if (!keys.length || keys.some(key => !publicFeeds.registered().includes(key) || feedData(publicFeeds.read(key)) === undefined)) return;
    let live = true;
    void Promise.all(chains.map(chainId => loadPoolEventSnapshot(chainId)))
      .then(snapshots => { if (live) setResult({ snapshots }); })
      .catch(() => { if (live) setResult({ error: 'Complete protocol history is unavailable.' }); });
    return () => { live = false; };
  }, [version, keys, chains]);
  const history = useMemo(() => {
    if (result?.error) return { points: [], asOf: 0, error: result.error };
    if (!result?.snapshots || stats.isAssetsLoading || !stats.totals.cacheTimestamp) return null;
    const scope = new Set(chains);
    return currentPriceProtocolHistory(result.snapshots, stats.assets.filter(asset => scope.has(asset.chainId)), Date.parse(stats.totals.cacheTimestamp), stats.totals.tvlUsd);
  }, [chains, result, stats.assets, stats.isAssetsLoading, stats.totals.cacheTimestamp, stats.totals.tvlUsd]);
  const failed = keys.some(key => { const state = publicFeeds.read(key); return state.status === 'error' && !feedData(state); });
  const waitingForValuation = !!history?.error && stats.pricesLoading && !result?.error;
  return { history: failed ? { points: [], asOf: 0, error: 'Complete protocol history is unavailable.' } : history, pending: !failed && !result?.error && (!result || stats.isAssetsLoading || waitingForValuation || history?.error === 'Protocol history is syncing with statistics.') };
}
