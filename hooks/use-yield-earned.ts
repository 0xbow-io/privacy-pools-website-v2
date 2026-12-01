/**
 * Wallet yield is computed locally from indexed deposit facts, rate history,
 * pool events and the same scheduled exchange rates used by the balance rows.
 * Recomputing after note discovery does not start a network read.
 */
import { useEffect, useRef, useState } from 'react';

import { feedEventSnapshot, peekPoolEventSnapshot } from '@/services/snapshot-source';
import { feedData, publicFeeds } from '@/services/public-feed-scheduler';
import type { PpUsdcRateHistoryResponse, YieldDepositsResponse } from '@/services/api-types';
import type { Address, Hex } from '@privacy-pools-v2/sdk';
import { loadStoredAccountExport } from '@/components/sdk-provider';
import { getChainConfig, supportedChainIds } from '@/config/chains';
import { getPinnedYieldDeployments } from '@/config/yield';
import type { PoolSession, Secret } from '@/services/sdk-types';
import { FEED_SHARE_RATES } from '@/services/share-rate-feed';
import { shareRateKey, type ShareRate } from '@/services/share-rates';
import { feedYieldDeposits, feedYieldRateHistory, firstYieldDepositPage, firstYieldObservation, subscribeFirstYieldObservation } from '@/services/yield-feed-grid';
import type { YieldFeedResult } from '@/services/yield-feeds';
import {
  EMPTY_YIELD_EARNED,
  memoizeYieldFeed,
  missingSectionDrops,
  feedValue,
  toYieldDepositFacts,
  toYieldEarnedEntry,
  toYieldRateSeries,
  yieldEarnedEventsForChain,
  yieldEarnedKey,
  yieldEarnedNotesForShare,
  type ChainTaggedSnapshot,
  type SnapshotEventsReducer,
  type StoredYieldNote,
  type YieldEarnedByShare,
  type YieldEarnedEntry,
} from '@/services/yield-earned';

/** Same cadence as the share-rate reads (hooks/use-share-rates.ts). */
export const YIELD_EARNED_INTERVAL_MS = 60_000;

function readYieldFeed<T>(key: string): T | null | undefined {
  const state = publicFeeds.read<YieldFeedResult<T>>(key);
  const value = feedValue(feedData(state));
  return value === undefined && state.status === 'error' ? null : value;
}

function sameEntries(a: YieldEarnedByShare, b: YieldEarnedByShare): boolean {
  if (a.size !== b.size) return false;
  for (const [key, x] of a) {
    const y = b.get(key);
    if (!y || x.status !== y.status) return false;
    if (x.status === 'ok' && y.status === 'ok') {
      if (x.earnedTotal !== y.earnedTotal || x.maxUnderstatement !== y.maxUnderstatement || x.assetDecimals !== y.assetDecimals || x.heldShares !== y.heldShares) return false;
    } else if (x.status !== 'ok' && y.status !== 'ok' && x.reason !== y.reason) {
      return false;
    }
  }
  return true;
}

export function useYieldEarned(params: {
  session: PoolSession | null;
  notes: readonly StoredYieldNote[];
  syncedHoldings: ReadonlySet<string>;
  /** The chain `session` was built for. */
  chainId: number | null;
  /** PoolsProvider's merged snapshot, chain-tagged; undefined until loaded. */
  snapshot: (ChainTaggedSnapshot & { loadedChainIds?: readonly number[] }) | undefined;
  /** Identity the per-chain account exports are stored under (session address first). */
  identity?: string | null;
  /** The session's keys: the nullifying key matches stored notes of other chains to their spends. */
  keystoreManager?: { getPrivateNullifyingKey: () => Secret } | null;
}): YieldEarnedByShare {
  const { session, chainId, keystoreManager } = params;
  const identity = params.identity?.toLowerCase() ?? null;
  // Pinned to the session it was computed for, so a new session reads empty
  // on its first render instead of showing the previous one's figures.
  const [state, setState] = useState<{ session: PoolSession | null; chainId: number | null; identity: string | null; keys: typeof keystoreManager; results: YieldEarnedByShare }>(
    { session: null, chainId: null, identity: null, keys: null, results: EMPTY_YIELD_EARNED },
  );

  const notesRef = useRef(params.notes);
  const snapshotRef = useRef(params.snapshot);
  useEffect(() => {
    notesRef.current = params.notes;
    snapshotRef.current = params.snapshot;
  });
  // The live tick of the current session effect, so a snapshot landing can run it.
  const tickRef = useRef<(() => void) | null>(null);
  // A snapshot that lands after the session was built used to wait for the next
  // 60s interval, the tile sitting on "—" meanwhile (QA 2026-10-12). The
  // snapshot moves on the public-feed grid (pools-provider re-reads it when
  // the grid publishes), so a compute timed by it is grid-timed, not UI-timed.
  useEffect(() => {
    tickRef.current?.();
  }, [params.snapshot, params.notes, params.syncedHoldings]);

  useEffect(() => {
    if (!session || chainId == null || !identity || !keystoreManager) return undefined;
    const chains = supportedChainIds.filter(cid => getChainConfig(cid)?.chainType === 'evm' && getPinnedYieldDeployments(cid).length > 0);
    if (!chains.length) return undefined;

    let cancelled = false;
    let hashService: Awaited<ReturnType<typeof import('@/services/sdk-runtime')['createHashService']>> | undefined;
    // Poseidon depends only on this session's nullifying key and the commitment.
    const nullifiers = new Map<Hex, Hex>();
    const eventCache = new Map<number, { source: object; events: ReturnType<SnapshotEventsReducer> }>();
    // Feed responses are replaced when new pages arrive. Keep normalized public
    // inputs across local recomputations without retaining superseded histories.
    const rateSeriesFor = memoizeYieldFeed(toYieldRateSeries);
    const depositFactsFor = memoizeYieldFeed(toYieldDepositFacts);
    let running = false;
    // A tick asked for while one runs (a snapshot landing mid-compute) reruns
    // after it, instead of being dropped until the next 60s interval.
    let rerun = false;

    // Every share of `cid` "—" with one reason. Local state only, no request:
    // an input that stopped being ready must not leave the last figures on
    // screen as if they were current.
    const markUnavailable = (next: Map<string, YieldEarnedEntry>, shares: readonly string[], cid: number, reason: string) => {
      for (const share of shares) next.set(yieldEarnedKey(cid, share), { status: 'unavailable', reason });
    };
    // An input not here YET: the row shows a shimmer, never a "0" and never
    // the dash, which says no figure is coming (QA of #67: "0 USDC" while loading).
    const markLoading = (next: Map<string, YieldEarnedEntry>, shares: readonly string[], cid: number, reason: string) => {
      for (const share of shares) next.set(yieldEarnedKey(cid, share), { status: 'loading', reason });
    };
    const computeChains = async (
      next: Map<string, YieldEarnedEntry>,
      snapshot: (ChainTaggedSnapshot & { loadedChainIds?: readonly number[] }) | undefined,
    ) => {
      const sharesOf = (cid: number) => getPinnedYieldDeployments(cid).map((d) => d.ppUSDC);
      let sdk: typeof import('@/services/sdk-runtime');
      let hash: (commitment: Hex) => Hex;
      try {
        sdk = await import('@/services/sdk-runtime');
        const service = hashService ??= await sdk.createHashService();
        const nullifyingKey = keystoreManager.getPrivateNullifyingKey();
        hash = (commitment) => {
          const cached = nullifiers.get(commitment);
          if (cached !== undefined) return cached;
          const nullifier = String(service.hash([nullifyingKey, commitment])) as Hex;
          nullifiers.set(commitment, nullifier);
          return nullifier;
        };
      } catch {
        for (const cid of chains) markUnavailable(next, sharesOf(cid), cid, 'compute-failed');
        return;
      }
      const rates = feedData(publicFeeds.read<Record<string, ShareRate>>(FEED_SHARE_RATES));
      for (const cid of chains) {
        const shares = getPinnedYieldDeployments(cid);
        try {
          const held = await peekPoolEventSnapshot(cid);
          if (!held && (!snapshot || (snapshot.loadedChainIds && !snapshot.loadedChainIds.includes(cid)))) {
            if (publicFeeds.read(feedEventSnapshot(cid)).status === 'error' || snapshot) {
              markUnavailable(next, sharesOf(cid), cid, 'snapshot-chain-failed');
            } else {
              markLoading(next, sharesOf(cid), cid, 'snapshot-not-ready');
            }
            continue;
          }
          const depositsFeed = readYieldFeed<YieldDepositsResponse>(feedYieldDeposits(cid));
          const availableDeposits = depositsFeed === undefined ? firstYieldDepositPage(cid) : depositsFeed;
          if (availableDeposits === undefined) {
            markLoading(next, sharesOf(cid), cid, 'deposits-feed-loading');
            continue;
          }
          const notes = cid === chainId ? notesRef.current : loadStoredAccountExport(identity, cid)?.notes ?? [];
          const reduce = sdk.yieldEarnedEventsFromSnapshot as unknown as SnapshotEventsReducer;
          const source = held ?? snapshot!;
          const cached = eventCache.get(cid);
          const events = cached?.source === source ? cached.events : held ? reduce({
            deposits: (held.deposits ?? []) as never[],
            transacts: (held.transacts ?? []) as never[],
            ragequits: (held.ragequits ?? []) as never[],
            drops: missingSectionDrops(held),
          }) : yieldEarnedEventsForChain(snapshot!, cid, reduce);
          if (cached?.source !== source) eventCache.set(cid, { source, events });
          for (const d of shares) {
            const key = yieldEarnedKey(cid, d.ppUSDC);
            const rateFeed = readYieldFeed<PpUsdcRateHistoryResponse>(feedYieldRateHistory(cid, d.ppUSDC));
            const rate = rates?.[shareRateKey(cid, d.ppUSDC)];
            const availableHistory = rateFeed === undefined ? firstYieldObservation(cid, d.ppUSDC) : rateFeed;
            if (availableHistory === undefined) { next.set(key, { status: 'loading', reason: 'rate-history-loading' }); continue; }
            if (rateFeed === null && depositsFeed === null) { next.set(key, { status: 'unavailable', reason: 'yield-feeds-unavailable' }); continue; }
            // No rates map yet is a wait. A map without this share is no figure.
            if (!rates) { next.set(key, { status: 'loading', reason: 'exchange-rate-loading' }); continue; }
            if (!rate) { next.set(key, { status: 'unavailable', reason: 'exchange-rate-read-failed' }); continue; }
            const rateSeries = rateSeriesFor(availableHistory, d.ppUSDC);
            try {
              const result = sdk.computeYieldEarned({
                share: d.ppUSDC.toLowerCase() as Address,
                shareDecimals: d.ppUSDCDecimals,
                notes: yieldEarnedNotesForShare(notes, d.ppUSDC, hash, sdk.noteTimestamp),
                depositFacts: depositFactsFor(availableDeposits, d.ppUSDC),
                rateSeries,
                events,
                exchangeRateNow: rate.assetsPerShare,
                now: Math.floor(Date.now() / 1000),
              });
              // Historical exchange rates cannot change the cost basis of an indexed
              // direct deposit. Any transfer, exit, or unresolved note waits for all pages.
              if ((depositsFeed === undefined || rateFeed === undefined) && (result.status !== 'ok' || !result.heldShares
                || !result.flows.every(flow => flow.basisSource === 'deposit-facts'))) {
                next.set(key, { status: 'loading', reason: depositsFeed === undefined ? 'deposits-feed-loading' : 'rate-history-loading' });
                continue;
              }
              next.set(key, toYieldEarnedEntry(result, rateSeries?.assetDecimals ?? rate.underlyingDecimals));
            } catch {
              next.set(key, { status: 'unavailable', reason: 'compute-failed' });
            }
          }
        } catch {
          // One chain's failure blanks that chain only.
          markUnavailable(next, sharesOf(cid), cid, 'compute-failed');
        }
      }
    };

    const tick = async () => {
      if (cancelled) return;
      if (running) { rerun = true; return; }
      running = true;
      try {
        const snapshot = snapshotRef.current;
        const next = new Map<string, YieldEarnedEntry>();
        await computeChains(next, snapshot);
        if (!cancelled) {
          setState((prev) => (prev.session === session && prev.chainId === chainId && prev.identity === identity && prev.keys === keystoreManager && sameEntries(prev.results, next)
            ? prev
            : { session, chainId, identity, keys: keystoreManager, results: next }));
        }
      } finally {
        running = false;
        if (rerun && !cancelled) { rerun = false; void tick(); }
      }
    };

    tickRef.current = () => { void tick(); };
    void tick();
    const interval = setInterval(() => { void tick(); }, YIELD_EARNED_INTERVAL_MS);
    // A grid feed landing is grid-timed, so computing on it is too.
    const unsubscribe = [
      FEED_SHARE_RATES,
      ...chains.flatMap(cid => [
        feedEventSnapshot(cid), feedYieldDeposits(cid),
        ...getPinnedYieldDeployments(cid).map(d => feedYieldRateHistory(cid, d.ppUSDC)),
      ]),
    ].map((key) => publicFeeds.subscribe(key, () => { void tick(); }));

    const stopObservations = subscribeFirstYieldObservation(() => { void tick(); });
    return () => {
      stopObservations();
      cancelled = true;
      tickRef.current = null;
      clearInterval(interval);
      for (const off of unsubscribe) off();
    };
  }, [session, chainId, identity, keystoreManager]);

  return state.session === session && state.chainId === chainId && state.identity === identity && state.keys === keystoreManager ? state.results : EMPTY_YIELD_EARNED;
}
