import { useMemo } from 'react';
import { usePools } from '@/components/pools-provider';
import { normalizeCommitment } from '@/services/note-timestamp-heal';
import { useMyTransactionOwnership } from '@/hooks/use-my-transaction-ownership';
import { usePublicFeed } from '@/hooks/use-public-feed';
import { loadStoredNoteSpendTimes, useSdkContext } from '@/components/sdk-provider';
import { supportedEvmChainIds } from '@/config/chains';
import { feedData } from '@/services/public-feed-scheduler';
import { FEED_PROTOCOL_TVL, type ProtocolTvlPage } from '@/services/protocol-tvl-history';
import { FEED_PORTFOLIO_PRICES, type fetchRecentPortfolioPrices } from '@/services/recent-portfolio-prices';
import { indexedPortfolioHistory, type PortfolioPriceHistory, type DatedHolding } from '@/services/indexed-portfolio-history';
import { snapshotTimestampToMs } from '@/services/outgoing-transfers';
import { noteSpendTime } from '@/services/note-spend-times';

function noteTime(value: string | null): number {
  const seconds = Number(value);
  // Reject legacy block heights and millisecond timestamps. Notes newer than the
  // cached price feed are valid and enter the series only at a later sample.
  return Number.isSafeInteger(seconds) && seconds >= 1_500_000_000 && seconds < 10_000_000_000 ? seconds * 1000 : 0;
}

export function useIndexedPortfolioHistory(start: number, enabled: boolean) {
  const feed = usePublicFeed<ProtocolTvlPage>(FEED_PROTOCOL_TVL);
  const daily = feedData(feed);
  const recent = usePublicFeed<Awaited<ReturnType<typeof fetchRecentPortfolioPrices>>>(FEED_PORTFOLIO_PRICES);
  const tail = feedData(recent);
  const page = useMemo(() => {
    if (!daily || !tail?.length) return daily;
    const last = daily.series.at(-1)?.at;
    return { ...daily, series: [...daily.series, ...tail.filter(row => !last || row.at > last)] };
  }, [daily, tail]);
  const asOf = feed.status === 'ready' ? feed.at : feed.status === 'error' ? feed.dataAt ?? 0 : 0;
  const { data: { myDeposits } } = usePools();
  const { notesByChain } = useMyTransactionOwnership();
  const { sessionAddress, syncedHoldings } = useSdkContext();
  const points = useMemo(() => {
    if (!enabled || !page || !Number.isFinite(start) || !sessionAddress) return [];
    const owner = sessionAddress.toLowerCase();
    if (!supportedEvmChainIds.every(cid => syncedHoldings.has(owner + ':' + cid))) return [];
    return historyForOwner(owner, notesByChain, myDeposits, page, start, asOf);
  }, [enabled, page, asOf, start, sessionAddress, syncedHoldings, notesByChain, myDeposits]);
  return { points, pending: enabled && (supportedEvmChainIds.includes(1) || supportedEvmChainIds.includes(11155111)) && Number.isFinite(start) && (feed.status === 'empty' || (supportedEvmChainIds.includes(1) && !!daily && recent.status === 'empty')) };
}

function historyForOwner(
  owner: string,
  notesByChain: ReturnType<typeof useMyTransactionOwnership>['notesByChain'],
  myDeposits: ReturnType<typeof usePools>['data']['myDeposits'],
  page: PortfolioPriceHistory,
  start: number,
  asOf: number,
) {
  const deposits = new Map(myDeposits.map(d => [
    d.chainId + ':' + normalizeCommitment(d.outputCommitment), snapshotTimestampToMs(d.blockTimestamp),
  ]));
  const commitments = new Set<string>();
  const holdings: DatedHolding[] = [];
  for (const [chainId, notes] of notesByChain) {
    const persisted = loadStoredNoteSpendTimes(owner, chainId);
    for (const note of notes) {
      if (note.isOwned === false) continue;
      const key = chainId + ':' + normalizeCommitment(note.commitment);
      commitments.add(key);
      if (!['ACTIVE', 'SPENT', 'EXITED', 'EXIT_PENDING'].includes(note.status)) continue;
      if (!/^(0x[\da-f]+|\d+)$/i.test(note.value)) return [];
      const raw = BigInt(note.value);
      if (raw <= 0n) continue;
      const depositTime = deposits.get(key) ?? 0;
      const created = noteTime(note.createdAtBlock) || noteTime(String(depositTime / 1000));
      const closed = note.status !== 'ACTIVE';
      const closedAt = closed ? noteSpendTime(chainId, owner, note.commitment) ?? persisted.get(note.commitment.toLowerCase()) : undefined;
      holdings.push({ chainId, token: note.tokenId, raw, created, closed,
        spent: closed ? (closedAt ? closedAt * 1000 : noteTime(note.spentAtBlock) || null) : null });
    }
  }
  for (const key of deposits.keys()) if (!commitments.has(key)) return [];
  return indexedPortfolioHistory(page, holdings, start, asOf);
}
