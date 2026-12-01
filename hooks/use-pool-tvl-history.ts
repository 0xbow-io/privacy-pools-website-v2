import { FEED_SHARE_RATE_BOOK } from '@/services/share-rate-feed';
import { useEffect, useMemo, useState } from 'react';
import { usePublicFeed } from './use-public-feed';
import { feedData, publicFeeds } from '@/services/public-feed-scheduler';
import { feedEventSnapshot, loadPoolEventSnapshot } from '@/services/snapshot-source';
import { useShareRateBook } from './use-share-rates';
import { shareRateKey } from '@/services/share-rates';
import { buildPoolTvlHistory, underlyingTvlHistory, type TvlHistory } from '@/services/pool-tvl-history';

/** Read only the already-scheduled public snapshot. Page/range/holding changes never fetch. */
export function usePoolTvlHistory(chainId: number, asset: string, decimals: number, convertUnderlying = false) {
  const book = useShareRateBook();
  const ratesFeed = usePublicFeed(FEED_SHARE_RATE_BOOK);
  const key = feedEventSnapshot(chainId);
  const feed = usePublicFeed<string>(key);
  const block = feedData(feed);
  const updatedAt = feed.status === 'ready' ? feed.at : feed.status === 'error' ? feed.dataAt : undefined;
  const identity = `${chainId}:${asset.toLowerCase()}:${decimals}`;
  const [result, setResult] = useState<{ identity: string; history: TvlHistory } | null>(null);
  useEffect(() => {
    if (!block || !publicFeeds.registered().includes(key)) return;
    let live = true;
    void loadPoolEventSnapshot(chainId).then(snapshot => {
      if (live) setResult({ identity, history: buildPoolTvlHistory(snapshot, chainId, asset, decimals) });
    }).catch(() => { if (live) setResult({ identity, history: { points: [], asOf: 0, error: 'Pool history is unavailable.' } }); });
    return () => { live = false; };
  }, [block, updatedAt, key, chainId, asset, decimals, identity]);
  const history = useMemo(() => {
    if (result?.identity !== identity) return null;
    return convertUnderlying ? underlyingTvlHistory(result.history, book?.get(shareRateKey(chainId, asset))) : result.history;
  }, [result, identity, convertUnderlying, book, chainId, asset]);
  return { history, pending: feed.status === 'empty' || (!!block && result?.identity !== identity) || (convertUnderlying && !book && ratesFeed.status === 'empty' && !result?.history.error), stale: feed.status === 'error' };
}
