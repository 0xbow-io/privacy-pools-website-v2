// The ppUSDC vault metrics feed (asp-v2 PR #90, issue #89), read from the
// public-feed grid:
//
//   GET /:chainId/public/ppusdc-vault-metrics?window=30d
//
// The rate history and deposits feeds are read per share by yield earned
// (services/yield-feed-grid.ts, hooks/use-yield-earned.ts).
//
// THESE HOOKS CANNOT FETCH. They read a cache the scheduler fills on a fixed
// cadence (services/yield-feed-grid.ts registers them, services/public-feeds.ts
// lists them). That is deliberate and it is a privacy property, not a style
// choice: until 2026-09-21 the history and deposit feeds were fetched from
// components/portfolio/all-positions.tsx and had exactly ONE trigger in the
// app — expanding a position's yield row — so the request announced that
// expansion, and its chain, to the ASP. There is no `enabled`, no `refetch`
// and no `sinceId` here on purpose; adding any of them hands a component the
// ability to put a request on the wire again.
//
// The feeds are CONFIG-GATED DORMANT server-side: until a chain's
// pool_configuration carries privacy_pool_router / pp_yield_token they answer
// 404. That is the normal "not deployed yet" answer and resolves to a clean
// `available: false` with empty data — no error surface. Live on chains 1 and
// 56 as of 2026-09-21; 4114, 10, 11155111 and all of staging still 404.
//
// The paged feeds ACCUMULATE across ticks rather than re-draining (the mainnet
// history is 68 KB and grows hourly) — see services/yield-feed-accumulator.ts.

import { useMemo } from 'react';

import { usePublicFeed } from '@/hooks/use-public-feed';
import { feedData, type FeedState } from '@/services/public-feed-scheduler';
import { feedPpUsdcVaultMetrics } from '@/services/yield-feed-grid';
import { YIELD_APY_PERCENT } from '@/config/yield';
import type {
  PpUsdcVaultMetricsResponse,
} from '@/services/api-types';
import {
  bpsToPercent,
  grossAaveApyPercent,
  netRealizedApyPercent,
  resolveYieldApy,
  type ResolvedYieldApy,
  type YieldFeedResult,
} from '@/services/yield-feeds';

export type YieldFeedState<T> = {
  /**
   * true only when the chain HAS the feed configured and it answered. false
   * covers: query disabled, still loading, real error, and the dormant-feed
   * 404 — i.e. "don't show real values".
   */
  available: boolean;
  data: T | undefined;
  isLoading: boolean;
  /** A REAL failure (network/5xx). A dormant-feed 404 is not an error. */
  isError: boolean;
};

/**
 * Map one public-feed-grid entry onto the state shape these hooks have always
 * returned. `empty` is the grid's "no tick has landed yet", which is the
 * honest loading state for data a component is not allowed to demand.
 */
function toFeedState<T>(state: FeedState<YieldFeedResult<T>>): YieldFeedState<T> {
  const result = feedData(state);
  const value = result?.status === 'ok' ? result.value : undefined;
  return {
    available: value !== undefined,
    data: value,
    isLoading: state.status === 'empty',
    // A dormant-feed 404 is folded into `{status:'unavailable'}` by
    // loadYieldFeed and is NOT an error; only a real fetch failure is. The
    // grid keeps its own cadence either way, so there is nothing to retry here.
    isError: state.status === 'error',
  };
}

// ── Current vault metrics (headline APY) ─────────────────────────

export type PpUsdcVaultMetricsState = YieldFeedState<PpUsdcVaultMetricsResponse> & {
  /** NET ppUSDC realized APY — what a holder earned, after the protocol fee. */
  netRealizedApyPercent: number | null;
  /** DERIVED GROSS Aave supply APY = net / (1 − feeBps). NOT interchangeable. */
  grossAaveApyPercent: number | null;
  /** Protocol yield fee at the latest observation, basis points. */
  feeBps: number | null;
  /** Trailing window the net figure was measured over. */
  netApyWindowDays: number | null;
  latestExchangeRate: string | null;
  latestObservationTimestamp: string | null;
  latestObservationBlock: string | null;
};

/**
 * Latest ppUSDC assets-per-share plus BOTH APYs. Consumers must keep them
 * apart: `netRealizedApyPercent` is the holder's realized yield,
 * `grossAaveApyPercent` is the pre-fee Aave supply figure.
 */
export function usePpUsdcVaultMetrics(params: { chainId: number }): PpUsdcVaultMetricsState {
  const state = toFeedState(
    usePublicFeed<YieldFeedResult<PpUsdcVaultMetricsResponse>>(feedPpUsdcVaultMetrics(params.chainId)),
  );
  const metrics = state.data;
  return {
    ...state,
    netRealizedApyPercent: netRealizedApyPercent(metrics),
    grossAaveApyPercent: grossAaveApyPercent(metrics),
    feeBps: metrics?.grossAaveApy?.feeBps ?? null,
    netApyWindowDays: metrics?.netRealizedApy?.windowDays ?? null,
    latestExchangeRate: metrics?.latest?.exchangeRate ?? null,
    latestObservationTimestamp: metrics?.latest?.observationTimestamp ?? null,
    latestObservationBlock: metrics?.latest?.observationBlock ?? null,
  };
}

// ── Headline APY (real feed → env placeholder → omitted) ─────────────────

export type ResolvedYieldApyState = ResolvedYieldApy & {
  /** Vault-metrics feed answered (real figures are usable). */
  feedAvailable: boolean;
  isLoading: boolean;
};

/**
 * The headline APY for any surface that shows one: the feed's NET ppUSDC
 * realized APY when available, else the static EXPO_PUBLIC_YIELD_APY
 * placeholder, else UNAVAILABLE (the number is omitted — config/yield.ts
 * policy). `source` travels with the value so a real figure is labelled as the
 * net realized APY rather than passed off as Aave's gross supply APY.
 *
 * Only the metrics feed is fetched (no rate history) — cheap enough for a
 * card header.
 */
export function useResolvedYieldApy(params: {
  chainId: number;
}): ResolvedYieldApyState {
  // The window is fixed by the grid (GRID_APY_WINDOW, '30d'). It used to be a
  // per-caller request parameter driven by the chart's selected period, which
  // put a UI selection into the URL and opened a second cache entry per
  // period; the headline figure now always states the 30-day realized APY and
  // `netApyWindowDays` travels with it so no surface can mislabel it.
  const metrics = usePpUsdcVaultMetrics({ chainId: params.chainId });
  const resolved = useMemo(
    () =>
      resolveYieldApy({
        feedNetApyBps: metrics.data?.netRealizedApy?.apyBps ?? null,
        feedWindowDays: metrics.netApyWindowDays,
        envApyPercent: YIELD_APY_PERCENT,
      }),
    [metrics.data, metrics.netApyWindowDays],
  );
  return { ...resolved, feedAvailable: metrics.available, isLoading: metrics.isLoading };
}

/** Re-exported so consumers don't need two imports for the percent helper. */
export { bpsToPercent };
