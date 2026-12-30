import { RouteScrollView } from '@/components/ui/route-scroll-view';
import { useTheme } from '@/components/theme-provider';
import { Colors, PoolChartColors } from '@/constants/theme-data';
import { AwaitingSignInRow } from '@/components/pools/my-pools-onboarding';
import { CardSignInButton } from '@/components/ui/action-controls';
import { CardHeading, Card, CARD_CONTENT_INSET, LedgerHeadingRow } from '@/components/ui/card';
import { PortfolioHistory } from './portfolio-history';
import { PAGE_CONTENT_TOP_GAP } from '@/services/page-layout';
import { PageContent } from '@/components/ui/page-content';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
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
import { LooseShareUnwrap } from '@/components/yield/loose-share-unwrap';
import { poolDisplayLabel } from '@/config/pool-paths';
import { displayTokenSymbol, tokenAmountLabel } from '@/services/share-display';
import { yieldEarnedTotalText } from '@/services/yield-earned';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAccount } from 'wagmi';
import { Header } from '@/components/ui/header';
import { Footer } from '@/components/ui/footer';
import { usePools } from '@/components/pools-provider';
import { useTabSummary } from '@/hooks/use-tab-summary';
import { PortfolioStats } from '@/components/portfolio/portfolio-stats';
import { AllPositions } from '@/components/portfolio/all-positions';
import { PointsCard } from '@/components/points/points-card';
import { MyTransactionsSection } from '@/components/home/explore-panel';
import { PortfolioProvider, usePortfolio } from '@/components/portfolio-provider';
import { useSdkContext } from '@/components/sdk-provider';
import { useOpenDepositModal } from '@/components/deposit-modal-provider';
import { getChainConfig } from '@/config/chains';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useWalletUnlockGate } from '@/hooks/use-wallet-unlock-gate';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';

/**
 * Portfolio page shares the app header and plain theme background.
 *
 * Slots:
 *  - REAL: net/pending value + allocation (PortfolioProvider over the note
 *    set), the yield position card (previewRedeem totals + the
 *    YIELD_APY_PERCENT / apyLabel headline), and the positions table.
 *  - REAL yield earned: per row and in the tile, from the SDK's earned
 *    compute (services/yield-earned.ts, run app-wide by PoolsProvider).
 *
 * Always on for EVM chains, whether or not yield is configured: without a
 * yield deployment the page simply has no yield row.
 */
export function PortfolioPageContent() {
  const chainRouter = useChainRouter();
  // Non-EVM chain (Sui or Stellar): the EVM-only surfaces below stay off.
  const isSui = chainRouter.isSui || chainRouter.isStellar;
  // Chain scope decision: Sui still redirects (its note tokenIds would render
  // as mislabeled 18-decimal EVM assets), but any EVM chain loads the page —
  // the provider reads the ACTIVE chain's own pools, so the rows are labeled
  // correctly with or without a yield deployment; without one the yield card
  // simply doesn't render (QA 2026-08-18: Portfolio bounced back to / on
  // Optimism because it has no yield deployment).
  const { requiresWalletUnlock, keyInitFailed, retryKeyInit } = useWalletUnlockGate();
  const { openSeedDerivationModal } = useSeedDerivationModal();
  const signedOut = requiresWalletUnlock || keyInitFailed;
  if (isSui) {
    return <Redirect href="/" />;
  }
  return (
    <PortfolioProvider locked={signedOut}>
      <PortfolioBody signedOut={signedOut} onUnlock={() => keyInitFailed ? retryKeyInit() : openSeedDerivationModal()} retry={keyInitFailed} />
    </PortfolioProvider>
  );
}

function PortfolioBody({ signedOut, retry, onUnlock }: { onUnlock: () => void; signedOut: boolean; retry: boolean }) {
  const { colorScheme } = useTheme();
  const tabClearance = useTabBarClearance();
  const { isConnected, address } = useAccount();
  const { sessionAddress, identityMode, keysReady, isSyncing, isInitializing, sessionResuming, error: sessionError } = useSdkContext();
  const summaryOwner = identityMode === 'key' ? sessionAddress : address;
  const { positions, totalValue, totalValueFormatted, pendingDisplay, hasPositions, chainDisplayName, chainId, refreshingHoldings, isLoading: portfolioLoading, yieldEarnedDisplay } = usePortfolio();
  const openDepositModal = useOpenDepositModal();
  // Allocation over ACTIVE spendable USD only — rows and totals share the
  // same numerator/denominator, so the bar can never exceed 100% (codex P1).
  const portfolioAssets = useMemo(() => {
    if (!hasPositions || totalValue === 0 || positions.some(position => position.valueUnavailable || position.usdLoading)) return [];
    return positions.filter((p) => p.withdrawEnabled).map((p) => {
      // The drawn weight and the quoted share are the SAME number: a segment
      // that names a percentage the bar was not drawn at is worse than one
      // that names nothing (Nathaniel, QA 2026-09-21: the bar identified none
      // of its segments at all).
      const percentage = (p.valueUsd / totalValue) * 100;
      return {
        color: PoolChartColors[displayTokenSymbol(p.tokenSymbol).toUpperCase()]?.[colorScheme] ?? Colors[colorScheme].textSecondary,
        percentage,
        symbol: displayTokenSymbol(p.tokenSymbol),
        poolSymbol: p.shareSymbol ?? p.tokenSymbol,
        chainId: p.chainId ?? chainId,
        chain: getChainConfig(p.chainId ?? chainId)?.displayName ?? chainDisplayName,
        quantity: p.tokenLoading ? tokenAmountLabel('…', p.tokenSymbol) : p.tokenUnavailable ? 'Value temporarily unavailable' : tokenAmountLabel(p.balanceFormatted, p.tokenSymbol),
        value: p.usdLoading ? '…' : p.valueUnavailable ? '—' : p.valueUsdFormatted,
        label: `${tokenAmountLabel(p.balanceFormatted, p.tokenSymbol)} · ${p.valueUsdFormatted} · ${getChainConfig(p.chainId ?? chainId)?.displayName ?? chainDisplayName}`,

      };
    });
  }, [positions, totalValue, hasPositions, chainId, chainDisplayName, colorScheme]);

  const mappedPositions = useMemo(
    () => {
      const rows = [...positions].sort((a, b) => b.valueUsd - a.valueUsd).map((p) => {
        // Match the pool row on the position's OWN chain: allPools spans chains
        // and a symbol can exist on several.
        const rowChainId = p.chainId ?? chainId;
        return {
          id: `${rowChainId}:${p.tokenAddress.toLowerCase()}`,
          poolName: poolDisplayLabel(p.shareSymbol ?? p.tokenSymbol, rowChainId),
          tokenAddress: p.tokenAddress,
          canonicalPoolSymbol: p.shareSymbol ?? p.tokenSymbol,
          // The position's own chain — every row used to be labeled with the
          // ACTIVE chain, so a Citrea holding read as Ethereum (qwen3.8 review).
          chainName: getChainConfig(rowChainId)?.displayName ?? chainDisplayName,
          chainId: rowChainId,
          myValueToken: p.tokenLoading ? tokenAmountLabel('…', p.tokenSymbol) : p.tokenUnavailable
            ? 'Value temporarily unavailable'
            : tokenAmountLabel(p.balanceFormatted, p.tokenSymbol),
          allocation: portfolioAssets.find(asset => asset.chainId === rowChainId && asset.poolSymbol === (p.shareSymbol ?? p.tokenSymbol)),
          myValueUsd: p.usdLoading ? '…' : p.valueUnavailable ? '—' : p.valueUsdFormatted,
          shareHint: p.shareHint,
          pendingLabel: p.pendingLabel,
          pendingUsd: p.pendingUsd,
          earnedUsd: p.earnedUsd,
          // The row resolves APY from its own chain and vault.
          // Earned to date from the SDK's flow accounting (null renders "—").
          // Never substitute the redeemable total.
          ...(p.isYield
            ? {
                yield: true,
                earnedText: p.earnedText ?? null,
                earnedLoading: !signedOut && p.earnedLoading === true,
                venueLabel: 'Aave v3',
                actionSymbol: p.shareSymbol,
                shareAddress: p.tokenAddress,
              }
            : {}),
          withdrawEnabled: p.withdrawEnabled,

        };
      });

      return rows;
    },
    [chainDisplayName, chainId, positions, portfolioAssets, signedOut],
  );

  // A fully discovered, empty account also has a known zero.
  const hasRealYield = positions.some((p) => p.isYield);
  const yieldEarnedTile = portfolioLoading || hasRealYield || !hasPositions ? yieldEarnedDisplay : null;
  const { isLoading: poolsLoading, data: pools } = usePools();
  const allocationLoading = portfolioAssets.length === 0 && (poolsLoading || portfolioLoading || refreshingHoldings
    || (pools.hasStoredPortfolioNotes && pools.pricesLoading)
    || positions.some(p => p.usdLoading || p.tokenLoading));
  const summary = {
    balance: totalValueFormatted === '—' ? null : totalValueFormatted,
    pending: pendingDisplay.text,
    earned: yieldEarnedTile?.text ?? null,
    assets: portfolioAssets,
  };
  const settled = !signedOut && !!sessionAddress && !portfolioLoading && !refreshingHoldings && !pendingDisplay.loading
    && !allocationLoading && !yieldEarnedTile?.loading && !!summary.balance;
  const saved = useTabSummary(summaryOwner, 'portfolio:' + chainId, settled ? summary : null);
  const earnedRows = Object.fromEntries(mappedPositions.filter(row => row.earnedText && !row.earnedLoading)
    .map(row => [row.id, { earnedText: row.earnedText, earnedUsd: row.earnedUsd }]));
  const savedEarned = useTabSummary(summaryOwner, 'position-earnings:' + chainId,
    !signedOut && hasRealYield && yieldEarnedTile?.text && !yieldEarnedTile.loading
      ? { total: yieldEarnedTile.text, rows: earnedRows } : null);
  const previous = signedOut || !settled ? saved : null;
  const priorEarned = (signedOut || yieldEarnedTile?.loading || portfolioLoading) ? savedEarned?.total ?? previous?.earned : null;
  const earnedTotal = yieldEarnedTotalText(yieldEarnedTile, priorEarned);
  const displayPositions = savedEarned && (signedOut || refreshingHoldings || yieldEarnedTile?.loading)
    ? mappedPositions.map(row => {
      const prior = savedEarned.rows[row.id];
      return prior && row.yield && !row.earnedText ? { ...row, ...prior, earnedLoading: false } : row;
    }) : mappedPositions;
  const showingSaved = (!!previous || !!priorEarned) && (signedOut || portfolioLoading || allocationLoading || yieldEarnedTile?.loading);
  const assets = portfolioAssets.length ? portfolioAssets : previous?.assets ?? [];


  const visitor = !isConnected && !sessionAddress && identityMode !== 'key' && !isInitializing && !sessionResuming;
  const showUnlock = !visitor && signedOut;
  const signInAction = showUnlock && <CardSignInButton retry={retry} onPress={onUnlock} testID="portfolio-sign-in" />;
  const firstDeposit = !!sessionAddress && keysReady && !isSyncing && !sessionError && !signedOut && !portfolioLoading && !hasPositions && mappedPositions.length === 0
    && pools.portfolioClassification === 'ready'
    && pools.portfolioHoldingsReady && !pools.spendClassificationPending && !pools.historyPendingChainIds.length
    && !pools.myDeposits.length && !pools.myExits.length && !pools.hasStoredPortfolioNotes;
  const hasSavedDisplay = showingSaved || mappedPositions.length > 0;
  return (
    <View className="flex-1 bg-background">
      <Header />
      <RouteScrollView className="flex-1" contentContainerClassName="grow px-[20px]"
        // nw-keep(measured-or-inset): clearance for the floating bottom bar
        contentContainerStyle={{ paddingTop: PAGE_CONTENT_TOP_GAP, paddingBottom: 20 + tabClearance }}
      >

        <PageContent className="min-h-screen gap-[20px]">
          <LooseShareUnwrap />
          {visitor ? null : showUnlock && !hasSavedDisplay ? <Card noPadding testID="portfolio-summary">
            <View className={`${CARD_CONTENT_INSET} pb-[12px]`}>
              <LedgerHeadingRow><CardHeading title="Portfolio" /></LedgerHeadingRow>
              {/* Center the prompt across the card, including the 56px title band and 12px footer inset. */}
              <View className="relative -top-[22px]">
                <AwaitingSignInRow subject="portfolio" retry={retry} onPress={onUnlock}
                  testID="portfolio-summary-empty" actionID="portfolio-sign-in" />
              </View>
            </View>
          </Card> : <PortfolioStats
            firstDeposit={firstDeposit}
            signInAction={signInAction}
            positions={displayPositions}
            refreshing={refreshingHoldings}
            locked={signedOut}
            netValue={signedOut || portfolioLoading || !summary.balance ? previous?.balance ?? summary.balance : summary.balance}
            netValueLoading={portfolioLoading && !previous?.balance}
            pending={signedOut || pendingDisplay.loading || !pendingDisplay.text ? previous?.pending ?? pendingDisplay.text : pendingDisplay.text}
            pendingLoading={pendingDisplay.loading && !previous?.pending}
            yieldEarnedUsd={firstDeposit ? '$0.00' : earnedTotal}
            yieldEarnedLoading={yieldEarnedTile?.loading === true && !priorEarned}
            breakdownLoading={allocationLoading && !assets.length}
            assetsLabel={hasPositions ? 'Allocation unavailable' : 'No assets yet'}
            hasData={assets.length > 0}
            assets={assets}
          />}
          {(isConnected || !!sessionAddress) && <PointsCard locked={signedOut} />}
          {/* The yield POSITION is a row in All positions, so the page is one
              list of what you hold. */}
          <AllPositions
            firstDeposit={firstDeposit}
            locked={signedOut}
            refreshing={refreshingHoldings || signedOut}
            positionsCount={mappedPositions.length}
            isConnected={isConnected || !!sessionAddress}
            loading={!visitor && !showUnlock && portfolioLoading}
            hasPositions={hasPositions || mappedPositions.length > 0}
            onDeposit={() => openDepositModal()}
            positions={displayPositions}
          />
          {/* Activity lives here rather than in its own bar tab (Ameen, QA
              2026-10-25): the same collapsible feed My balances carries. */}
          {!visitor && !firstDeposit && (!showUnlock || hasSavedDisplay) && <PortfolioHistory locked={signedOut} key={sessionAddress} />}
          <MyTransactionsSection portfolio visitor={visitor} />
        </PageContent>
        <Footer />
      </RouteScrollView>
    </View>
  );
}
