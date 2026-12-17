import { cardYieldEarned } from '@/services/my-pools-display';
import { useBalanceDisplay } from '@/hooks/use-balance-display';
// RULE (Pat 2026-10-21): underlying is DISPLAY ONLY. All maths, MAX,
// amounts, validation, quotes, relayer and on-chain values stay in shares
// (exact strings/bigints). Never convert an amount to underlying and back,
// never feed a displayed underlying figure into an operation.
// Display headlines use underlying through shareBalanceDisplay; shares appear
// only in the (i) hint, in fields labelled with the share symbol, or while the
// rate is unknown. Never print a share count under the underlying symbol.
// Exception: Withdraw/Send edits cross shareAmountFromUnderlying once; untouched
// MAX retains the original exact shares. USD edits use an exact decimal price
// in that same boundary. No other operation converts display back.
import { useActiveEvmChain } from '@/hooks/use-active-evm-chain';
import { createContext, useContext, useMemo, useState, ReactNode } from 'react';
import { useAccount } from 'wagmi';
import { formatUnits, parseUnits } from 'viem';
import { usePools } from '@/components/pools-provider';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useShareRates } from '@/hooks/use-share-rates';
import { underlyingPriceFor } from '@/services/share-rates';

import { useChainPrices } from '@/hooks/use-all-chains-price-map';
import { priceFromMap } from '@/services/price-map-merge';
import { getChainConfig } from '@/config/chains';
import { getPinnedYieldDeployments } from '@/config/yield';
import { getKnownTokenMetadata, isStablecoin, formatTokenBalance } from '@/config/tokens';
import { buildPortfolioPositions } from '@/services/portfolio-positions';
import { formatUsdPrecise, formatUsd as formatYieldUsd } from '@/services/format-fiat';
import { tokenAmountLabel } from '@/services/share-display';
import { usePoolSession } from '@/hooks/use-pool-session';
import {
  FIGURE_LOADING,
  pendingValueDisplay,
  totalYieldEarnedUsd,
  yieldEarnedKey,
  yieldEarnedRow,
  yieldEarnedTileDisplay,
  type FigureDisplay,
  type YieldEarnedRow,
} from '@/services/yield-earned';

// --- Types ---

export type PortfolioPosition = {
  tokenSymbol: string;
  tokenAddress: string;
  /** Chain the holding lives on (balances span chains). */
  chainId?: number;
  /** ACTIVE (leaf-gated spendable) balance — yield rows: redeemable underlying. */
  balance: number;
  balanceFormatted: string;
  shareHint?: string | null;
  /** ACTIVE USD value — the only figure feeding Net Value / allocation. */
  valueUsd: number;
  valueUsdFormatted: string;
  /** Pending funds for this token, carried separately and labeled. */
  pendingLabel: string | null;
  pendingUsd?: string | null;
  earnedUsd?: string | null;
  tokenLoading?: boolean;
  usdLoading?: boolean;
  /** Configured yield shares presented under their underlying coin. */
  isYield: boolean;
  /** Yield value loading/errored — render "—", never $0. */
  tokenUnavailable: boolean;
  valueUnavailable: boolean;
  /** Spend action allowed only for canonical active funds. */
  withdrawEnabled: boolean;
  /** Actual note/payout symbol for a yield row, e.g. ppUSDC. */
  shareSymbol?: string;
  /**
   * Yield row only: earned to date in the underlying ("+1.23 USDC"), or null
   * for "—" (no figure, or one whose error bound shows at display precision).
   */
  earnedText?: string | null;
  /** Yield row only: the earned figure is still computing. `earnedText` is null, the row draws a shimmer. */
  earnedLoading?: boolean;
};

type PortfolioContextType = {
  positions: PortfolioPosition[];
  totalValue: number;
  totalValueFormatted: string;
  pendingValue: number;
  /** The Pending figure as shown: no text (a shimmer) while it is not known yet. */
  pendingDisplay: FigureDisplay;
  isLoading: boolean;
  hasPositions: boolean;
  refreshingHoldings: boolean;
  error: string | null;
  /** Display name of the chain the positions belong to. */
  chainDisplayName: string;
  /**
   * Chain the positions belong to. Exposed alongside the display name because
   * links out of the portfolio must target THAT chain — building a pool URL
   * without it silently falls back to the default chain, and the pool page
   * then switches the app to whatever the URL said.
   */
  chainId: number;
  /**
   * The Yield earned tile. The sum of the yield rows' figures, USD-formatted,
   * ending in "+" when a row without a figure was left out or a row's figure
   * is itself a lower bound, with `loading` while a row is still computing.
   * No text (a shimmer) while no row has a figure yet and one is
   * coming. Null renders "—": no row has a figure and none is coming.
   */
  yieldEarnedDisplay: FigureDisplay | null;
};

// --- Context ---

const PortfolioContext = createContext<PortfolioContextType | undefined>(undefined);

// Precise USD ("$1,234.56") — canonical rules in services/format-fiat.ts.
const formatUsd = formatUsdPrecise;

/**
 * Portfolio balance source (codex P1 rework): consumes the CANONICAL
 * per-token aggregation from pools-provider (notes + association-set leaf
 * gating + deduplicated deposit events) instead of re-deriving balances
 * from raw notes/history — a second model resurrected spent deposits as
 * phantom positions and showed leaf-unconfirmed value as withdrawable.
 * ppUSDC yield shares are classified BEFORE the generic rows and valued via
 * shared public vault rates under the underlying symbol.
 *
 * Chain scope (codex P2): the portfolio page is EVM-yield-only by design —
 * PortfolioPageContent redirects unless the ACTIVE chain is a yield-enabled
 * EVM chain, and this provider reads the same active chain, so rows can
 * never mislabel another chain's notes as default-chain assets.
 */
export function PortfolioProvider({ children, locked }: { children: ReactNode; locked: boolean }) {
  const { isSui: isSuiChain, isStellar, activeChainId } = useChainRouter();
  // Non-EVM chain (Sui or Stellar): the EVM-only surfaces below stay off.
  const isSui = isSuiChain || isStellar;
  const defaultChain = useActiveEvmChain();
  const chainId = !isSui && activeChainId ? activeChainId : defaultChain.id;
  const chainDisplayName = getChainConfig(chainId)?.displayName ?? `Chain ${chainId}`;

  const { data: poolsData, yieldEarned, error: poolsError } = usePools();
  const { rateFor, loading: ratesLoading } = useShareRates();
  const balanceDisplay = useBalanceDisplay(chainId);
  // Local session state only, no request. While the account is still syncing
  // a pending 0 only means "none found yet" (the balance hero reads the same
  // flags, components/pools/my-privacy-pools.tsx).
  const { sessionAddress, noteManager, sessionResuming, isInitializing, isSyncing, keysReady, firstHoldingsSweepFinished, error: sessionError } = usePoolSession();
  const accountSyncing = !sessionError && (sessionResuming || isInitializing || isSyncing || (!!sessionAddress && (!keysReady || !firstHoldingsSweepFinished)));

  // Off the public-feed grid, not a query. The chain-scoped getAllPrices()
  // this replaces shared the scheduler's cache scope, but only while that
  // cache was warm: the TTL and the grid period are both five minutes, so an
  // off-grid bootstrap left a window in which mounting this provider — or a
  // window focus, or a post-transaction invalidation — put the request on the
  // wire itself (codex, 2026-09-15). Every chain, so a foreign row gets its
  // OWN chain's price instead of the zero the guard below used to hand it.
  const { prices: priceMap, pending: pendingPriceChains } = useChainPrices(chainId);
  // Pending feeds use Skullet; a settled missing quote is unavailable.
  // The scheduler preserves last good prices after a failed refresh.
  const pricesLoading = pendingPriceChains.size > 0;

  const yieldSources = useMemo(() => poolsData.myPools.flatMap((pool) => {
    const deployment = getPinnedYieldDeployments(pool.chainId)
      .find((d) => d.ppUSDC.toLowerCase() === pool.tokenAddress.toLowerCase());
    if (!deployment) return [];
    const rate = rateFor(pool.chainId, deployment.ppUSDC);
    const underlyingPerShare = rate ? Number(formatUnits(rate.assetsPerShare, rate.underlyingDecimals)) : undefined;
    return [{
      chainId: pool.chainId,
      underlyingSymbol: deployment.underlyingSymbol,
      shareSymbol: getKnownTokenMetadata(deployment.ppUSDC, pool.chainId)?.symbol ?? pool.name,
      ppUSDCAddress: deployment.ppUSDC,
      underlyingPerShare,
      redeemableUnderlying: underlyingPerShare == null ? 0 : Number(pool.balanceTokenExact) * underlyingPerShare,
      hasShares: Number(pool.balanceTokenExact) > 0,
      pendingShares: parseUnits(pool.pendingTokenExact || '0', deployment.ppUSDCDecimals),
      // Whether the row holds shares at all: a compute that found none for it ran before the notes did.
      holdsShares: parseUnits(pool.balanceTokenExact || '0', deployment.ppUSDCDecimals) > 0n
        || parseUnits(pool.pendingTokenExact || '0', deployment.ppUSDCDecimals) > 0n,
      ppUSDCDecimals: deployment.ppUSDCDecimals,
      valueLoading: !rate && ratesLoading,
      valueError: !rate && !ratesLoading,
    }];
  }), [poolsData.myPools, rateFor, ratesLoading]);

  const calculated = useMemo(() => {
    // Chain-qualified. Every EVM chain shares the one native sentinel address
    // 0xEeee…, so a bare address lookup priced a Citrea cBTC row in ether
    // (qwen3.8 confirmation review). The old guard answered 0 for any foreign
    // row to avoid that; priceFromMap answers with the row's OWN chain's price
    // and only falls back to a bare key when that chain has no figure.
    const priceFor = (tokenAddress: string, symbol: string, rowChainId?: number) =>
      priceFromMap(priceMap, { chainId: rowChainId ?? chainId, address: tokenAddress, symbol })
      ?? (isStablecoin(symbol) ? 1 : 0);
    const aggregated = buildPortfolioPositions({
      pools: poolsData.myPools.map((pool) => ({
        symbol: pool.name,
        tokenAddress: pool.tokenAddress,
        chainId: pool.chainId,
        activeBalance: parseFloat(pool.balanceTokenExact) || 0,
        pendingBalance: parseFloat(pool.pendingTokenExact) || 0,
      })),
      priceFor,
      yieldSources,
    });

    // Earned per yield row, in the underlying the row is shown in. Read from
    // PoolsProvider, which computes it on its own cadence; nothing here asks.
    const earnedRows: { earned: YieldEarnedRow; underlyingPriceUsd: number }[] = [];
    // One USD price for earned yield, used by both the tile total and the
    // per-row column, and the same one the balance header's "yield earned"
    // badge uses (components/pools/my-privacy-pools.tsx). A symbol lookup with
    // a $1 stablecoin fallback could land on the other side of a half cent:
    // $0.14 in the header, $0.15 in the tile (QA 2026-12-14).
    const earnedPriceFor = (p: (typeof aggregated.positions)[number]): number => {
      const rate = p.chainId === undefined ? undefined : rateFor(p.chainId, p.tokenAddress);
      return rate ? underlyingPriceFor(rate, priceMap) : priceFor('', p.tokenSymbol, p.chainId);
    };
    const earnedFor = (p: (typeof aggregated.positions)[number]): YieldEarnedRow | null => {
      if (!p.isYield) return null;
      // A yield row with no chain has no figure; it must still count, or the
      // tile would sum the others and silently read low.
      if (p.chainId === undefined) {
        earnedRows.push({ earned: { state: 'unavailable' }, underlyingPriceUsd: 0 });
        return { state: 'unavailable' };
      }
      const source = yieldSources.find((s) => s.chainId === p.chainId
        && s.ppUSDCAddress.toLowerCase() === p.tokenAddress.toLowerCase());
      const earned = yieldEarnedRow(
        yieldEarned.get(yieldEarnedKey(p.chainId, p.tokenAddress)),
        p.tokenSymbol,
        source?.holdsShares ?? p.withdrawEnabled,
      );
      earnedRows.push({ earned, underlyingPriceUsd: earnedPriceFor(p) });
      return earned;
    };

    const positions: PortfolioPosition[] = aggregated.positions.map((p) => {
      const earned = earnedFor(p);
      const rowPricePending = pendingPriceChains.has(p.chainId ?? chainId);
      const held = p.isYield ? poolsData.myPools.find(pool => pool.chainId === p.chainId && pool.tokenAddress.toLowerCase() === p.tokenAddress.toLowerCase()) : undefined;
      const shareView = held ? balanceDisplay(held.balanceTokenExact, held.name, held.chainId, held.tokenAddress) : null;
      const pendingView = held ? balanceDisplay(held.pendingTokenExact || '0', held.name, held.chainId, held.tokenAddress) : null;
      let pendingLabel: string | null = null;
      if (p.pendingBalance > 0) {
        pendingLabel = pendingView ? pendingView.loading && !ratesLoading ? '—' : pendingView.text : tokenAmountLabel(formatTokenBalance(p.pendingBalance, p.tokenSymbol), p.tokenSymbol);
      }
      return {
        tokenSymbol: p.tokenSymbol,
        tokenAddress: p.tokenAddress,
        ...(p.chainId !== undefined ? { chainId: p.chainId } : {}),
        balance: p.activeBalance,
        balanceFormatted: formatTokenBalance(p.activeBalance, p.tokenSymbol),
        shareHint: shareView?.hint,
        valueUsd: p.activeValueUsd,
        valueUsdFormatted: formatUsd(p.activeValueUsd),
        pendingLabel,
        pendingUsd: p.pendingBalance > 0 ? (rowPricePending && p.pendingValueUnavailable) || (pendingView?.loading && ratesLoading) ? '…' : p.pendingValueUnavailable ? '—' : formatUsd(p.pendingValueUsd) : null,
        earnedUsd: earned?.state === 'ok' ? earned.display.amount === 0 || earnedPriceFor(p) > 0 ? cardYieldEarned(earned, earnedPriceFor(p)) : rowPricePending ? '…' : null : null,
        tokenLoading: shareView?.loading === true && ratesLoading,
        usdLoading: (rowPricePending && p.valueUnavailable) || (shareView?.loading === true && ratesLoading),
        isYield: p.isYield,
        ...(p.shareSymbol ? { shareSymbol: p.shareSymbol } : {}),
        tokenUnavailable: shareView?.loading === true && !ratesLoading,
        valueUnavailable: p.valueUnavailable,
        withdrawEnabled: p.withdrawEnabled,
        ...(p.isYield
          ? earned?.state === 'loading'
            ? { earnedText: null, earnedLoading: true }
            : { earnedText: earned?.state === 'ok' ? earned.display.text : null, earnedLoading: false }
          : {}),
      };
    });

    return {
      positions,
      totalValue: aggregated.totalValueUsd,
      pendingValue: aggregated.pendingValueUsd,
      pendingValueUnavailable: aggregated.pendingValueUnavailable,
      hasPositions: aggregated.hasPositions,
      yieldEarnedUsd: totalYieldEarnedUsd(earnedRows),
    };
  }, [poolsData.myPools, priceMap, chainId, yieldSources, yieldEarned, balanceDisplay, pendingPriceChains, ratesLoading, rateFor]);

  const { status: connectionStatus } = useAccount();
  const reconnecting = !sessionAddress && (connectionStatus === 'reconnecting' || connectionStatus === 'connecting');
  const classifying = poolsData.portfolioClassification === 'loading';
  const refreshingHoldings = !locked && (reconnecting || accountSyncing || classifying);
  const [prior, setPrior] = useState<{ sessionAddress: typeof sessionAddress; noteManager: typeof noteManager; chainId: number; data: typeof calculated } | null>(null);
  const sameSession = prior?.sessionAddress === sessionAddress && prior?.chainId === chainId && prior.noteManager === noteManager;
  if (prior && (!sameSession || locked)) setPrior(null);
  else if (!locked && sessionAddress && keysReady && !sessionError && !refreshingHoldings && !pricesLoading
    && poolsData.portfolioHoldingsReady && poolsData.portfolioClassification === 'ready' && prior?.data !== calculated
    && !calculated.positions.some(position => position.tokenLoading)) {
    setPrior({ sessionAddress, noteManager, chainId, data: calculated });
  }
  const retained = refreshingHoldings && keysReady && sameSession && prior ? prior.data : null;
  const cachedRows = poolsData.hasStoredPortfolioNotes && calculated.hasPositions;
  const cold = refreshingHoldings && !retained && !cachedRows;
  const { totalValue, pendingValue, pendingValueUnavailable, hasPositions } = retained ?? calculated;
  const positions = retained ? retained.positions.map(row => {
    if (!row.isYield) return row;
    const fresh = calculated.positions.find(p => p.chainId === row.chainId && p.tokenAddress === row.tokenAddress);
    if (!fresh?.earnedText) return row;
    return { ...row, earnedText: fresh.earnedText, earnedUsd: fresh.earnedUsd, earnedLoading: false };
  }) : calculated.positions;
  // Discovery may retain last-known balances while an independent yield feed finishes.
  const yieldEarnedUsd = calculated.hasPositions ? calculated.yieldEarnedUsd : (retained ?? calculated).yieldEarnedUsd;
  const awaitingZero = refreshingHoldings && !retained;
  const isLoading = cold || (awaitingZero && totalValue === 0) || (positions.some(position => position.usdLoading) && (!locked || cachedRows)) || (!locked && !poolsData.holdingsReady && !firstHoldingsSweepFinished && !sessionError)
    || positions.some(position => position.tokenLoading);
  // Pools or prices not in yet: nothing in the header is known, so every
  // figure there is a shimmer, never "$0.00".
  const incompleteHoldings = !poolsData.portfolioHoldingsReady || poolsData.portfolioClassification === 'unavailable';
  const zeroYield = yieldEarnedUsd.state === 'ok' && yieldEarnedUsd.usd === 0;
  const yieldEarnedTile = locked ? null : (cold && yieldEarnedUsd.state !== 'ok') || (zeroYield && awaitingZero) || (pricesLoading && (yieldEarnedUsd.state !== 'ok' || yieldEarnedUsd.partial)) || (!hasPositions && isLoading)
    ? FIGURE_LOADING
    : sessionAddress && keysReady && !sessionError && !incompleteHoldings && !hasPositions && !poolsData.hasStoredPortfolioNotes
      ? { text: formatUsd(0), loading: false }
      // Rounded DOWN like the balance header badge and the per-row column
      // (format-fiat formatUsd): rounding to the nearest cent here read
      // $0.15 beside a $0.14 badge for 0.149 earned (Matthew, PR #170).
      : zeroYield && incompleteHoldings ? null : yieldEarnedTileDisplay(yieldEarnedUsd, formatYieldUsd);
  const pendingDisplay = pendingValueDisplay({
    pageLoading: cold || (pricesLoading && pendingValueUnavailable) || (pendingValue === 0 && awaitingZero),
    accountSyncing: awaitingZero,
    ratesLoading,
    value: pendingValue,
    valueUnavailable: pendingValueUnavailable || (pendingValue === 0 && incompleteHoldings),
    formatUsd,
  });
  // usePools surfaces a string. The Error branch that used to be here existed
  // for the price query's thrown object, and the price read is not a query any
  // more: the grid keeps the last good map through a failed tick, so there is
  // no price error to report, only "not yet" (pricesLoading above).
  const error = poolsError ?? null;

  const value: PortfolioContextType = {
    positions: cold ? [] : positions,
    totalValue,
    totalValueFormatted: (!sessionAddress && !cachedRows) || (locked && totalValue === 0) || (totalValue === 0 && incompleteHoldings) || positions.some(position => position.valueUnavailable) ? '—' : formatUsd(totalValue),
    pendingValue,
    pendingDisplay: locked && pendingValue === 0 ? { text: null, loading: false }
      : sessionAddress || cachedRows || isLoading ? pendingDisplay : { text: null, loading: false },
    isLoading,
    hasPositions: !cold && hasPositions,
    refreshingHoldings,
    error,
    chainDisplayName,
    chainId,
    yieldEarnedDisplay: yieldEarnedTile,
  };

  return (
    <PortfolioContext.Provider value={value}>
      {children}
    </PortfolioContext.Provider>
  );
}

export function usePortfolio() {
  const context = useContext(PortfolioContext);
  if (context === undefined) {
    throw new Error('usePortfolio must be used within a PortfolioProvider');
  }
  return context;
}
