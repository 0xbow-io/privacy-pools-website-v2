import { useDebug } from '@/components/debug-provider';
import { compactPhoneLayout } from '@/services/header-nav';
import { hasCompletedSuiDiscovery, subscribeSuiNotes } from '@/services/sui-witness/note-store';
import { ArrowAction } from '@/components/ui/card-action';
import { PrivateBalanceTotal } from './my-pools-card-layout';
import { useStellarSession } from '@/hooks/use-stellar-session';
import { useWalletUnlockGate } from '@/hooks/use-wallet-unlock-gate';
import { RouteScrollView } from '@/components/ui/route-scroll-view';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { LOADING_FIGURE } from '@/services/token-format';
import { PAGE_CONTENT_TOP_GAP } from '@/services/page-layout';
import { AssetValue } from '@/components/ui/asset-ledger';
import { yieldEarnedKey, yieldEarnedRow } from '@/services/yield-earned';
import { cardYieldEarned } from '@/services/my-pools-display';
import { PENDING_BALANCE_HINT } from '@/services/funds-state';
import { CardSignInButton, SecondaryButton } from '@/components/ui/action-controls';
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
import { poolVisible } from '@/services/pool-visibility-rule';
import { isSupersededLegacyPool, poolSymbolFromRoute } from '@/config/pool-paths';
import { useState, useMemo, useEffect, useRef, useCallback, useSyncExternalStore } from 'react';
import { View, Text, Platform, useWindowDimensions } from 'react-native';
import { myActivityCells } from '@/services/pool-my-activity';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useAccount } from 'wagmi';
import { usePoolSession } from '@/hooks/use-pool-session';

import { Header } from '@/components/ui/header';
import { Footer } from '@/components/ui/footer';
import { Card, CardHeading } from '@/components/ui/card';
import { ActionHub } from '@/components/home/action-hub';
import { HubErrorBoundary } from '@/components/home/hub-error-boundary';
import {
  EMPTY_SELECTION,
  ExplorePanelProvider,
  SPLIT_GAP,
  SPLIT_LEFT_WIDTH,
  SPLIT_MAX_WIDTH,
  SPLIT_MIN_WIDTH,
  type PanelSelection,
  type SelectAssetInput,
} from '@/components/home/explore-panel-context';
import { getActionableTokens, getTokenMetadata, NATIVE_ASSET_ADDRESS, getTokenMetadataBySymbol } from '@/config/tokens';
import { getSwapInputTokens } from '@/config/intent-swaps';
import { resolveHandoffToken } from '@/services/swap-token-handoff';
import { sameSymbol } from '@/services/symbol-match';
import { CHAIN_OPTIONS } from '@/components/pools/chain-selector';
import { usePools, formatUsd } from '@/components/pools-provider';
import { formatUnits } from 'viem';
import { approxUnderlyingText, comingSoonDepositMessage, displayTokenSymbol } from '@/services/share-display';
import { useShareRates } from '@/hooks/use-share-rates';
import { shareNumberAsUnderlying, underlyingPriceFor } from '@/services/share-rates';
import { formatCompactTokenAmount } from '@/services/explore-pools';
import { shareBalanceDisplay } from '@/services/share-balance-display';
import { formatApyPercent } from '@/services/share-yield';
import { useOpenDepositModal } from '@/components/deposit-modal-provider';
import { useOpenWithdrawModal } from '@/components/withdraw-modal-provider';
import { useTransferActions } from '@/components/transfer-modal-provider';
import { useSwapModal } from '@/components/swap-modal-provider';
import { usePaymentRequestModal } from '@/components/payment-request-modal-provider';
import { useSupportedWalletConnection } from '@/hooks/use-supported-wallet-connection';
import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';
import { useNotes } from '@/hooks/use-notes';
import { fundedActionsDisabled } from '@/services/action-gate';
import { formatUsdBalance } from '@/services/format-fiat';
import { isMyDeposit, normalizeCommitment } from '@/services/deposit-ownership';
import { buildPaidRequestTxHashSet } from '@/services/paid-requests-store';
import { buildOutgoingDepositTxHashSet } from '@/services/outgoing-deposits-store';
import { isInternalSpendRow, mergeMyTransactions } from '@/services/transfer-direction';
import { anyLeg, isSwapRow } from '@/services/swap-rows';
import { useAllChainsPriceMap } from '@/hooks/use-all-chains-price-map';
import { defaultChainId, getChainConfig, getSupportedChains, isChainSelectable, supportedChainIds, STELLAR_TESTNET_ID, SUI_TESTNET_ID } from '@/config/chains';
import { useChainRouter } from '@/hooks/use-chain-router';
import { getConfiguredYieldDeployments, VAULT_DEPOSITS_PAUSED_MESSAGE, YIELD_APY_PERCENT } from '@/config/yield';
import { useShareYield } from '@/hooks/use-share-yield';
import {
  tokenIconFor,
  type PoolOption,
} from './pool-page-shared';
import { AccountEmptyRow, LedgerMessage } from '@/components/ui/account-empty-row';
import { PrivacyPoolsSteps, AwaitingSignInRow, DisconnectedAccountRow, EmptyTransactionRow, useStartShielding } from './my-pools-onboarding';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';
import { LedgerHeader, LedgerHeadingCell } from '@/components/ui/ledger-header';
import { PoolPageHeader } from './pool-page-header';
import { useGlobalStatistics } from '@/hooks/use-global-statistics';
import { PoolTvlChart } from './pool-tvl-chart';
import { PoolPageStatsCard } from './pool-page-stats-card';
import { useAssetStatistics } from '@/hooks/use-asset-statistics';
import { PoolActionPanel, type PoolPanelAction } from './pool-action-panel';
import { Transactions } from './transactions';

// The transfer modal's prefill only accepts these three symbols (EVM); a pool
// page for anything else simply doesn't pre-select a token.

function PhonePoolWidget({ pool }: { pool: { symbol: string; chainId: number } }) {
  const { activeChainId, selectChain } = useChainRouter();
  const [ready, setReady] = useState(activeChainId === pool.chainId);
  if (!ready && activeChainId === pool.chainId) setReady(true);
  if (!ready) return <SecondaryButton onPress={() => void selectChain(pool.chainId)}>
    Switch to {getChainConfig(pool.chainId)?.displayName}
  </SecondaryButton>;
  return <HubErrorBoundary><ActionHub pool={pool} /></HubErrorBoundary>;
}

export function PoolPageContent({ forcedPoolAsset }: { forcedPoolAsset?: string } = {}) {
  const tabClearance = useTabBarClearance();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const { address, isConnected, status: walletStatus } = useAccount();
  const router = useRouter();
  const { identityMode, sessionAddress, keysReady, isInitializing, sessionResuming, isSyncing, error: sessionError } = usePoolSession();
  const stellar = useStellarSession();
  const { requiresWalletUnlock, stellarLocked, unlockStellar } = useWalletUnlockGate();
  const { openSeedDerivationModal } = useSeedDerivationModal();
  const { connectWallet } = useSupportedWalletConnection();
  // isSui reflects the ACTIVE chain, which this page selects to be the pool's
  // chain (below). The connect gate is EVM-specific (connectWallet opens the
  // wagmi picker), so on a Sui pool we skip it and let the Sui deposit modal
  // drive its own connect — otherwise a Sui user would get the EVM picker.
  const { activeChainId, selectChain, isSui: isSuiChain, isStellar } = useChainRouter();
  // Non-EVM pools (Sui, Stellar) drive their own wallet connect.
  const isSui = isSuiChain || isStellar;

  // Same gating as my-privacy-pools: clicking Deposit/Withdraw/Transfer/Request
  // while disconnected should kick off the wallet-connection flow and then
  // open the originally-requested modal once the connection resolves.
  const gated = <T,>(action: () => T) => async () => {
    if (!isSui && !isConnected) {
      try {
        await connectWallet();
      } catch {
        // User cancelled — still open the modal so they can see context.
      }
    }
    action();
  };

  const { data, yieldEarned, activityUnavailable, isLoading: poolsLoading } = usePools();
  const { assets: publicPools, isAssetsLoading: publicStatsLoading } = useGlobalStatistics();
  // Live USDC-per-ppUSDC: a share pool prints the USDC it is worth (Pat, 2026-09-05).
  const { rateFor } = useShareRates();
  const openDepositModal = useOpenDepositModal();
  const openWithdrawModal = useOpenWithdrawModal();
  const { openTransferModal } = useTransferActions();
  const { openSwapModal } = useSwapModal();
  const { openRequestPaymentModal } = usePaymentRequestModal();
  // Off the public-feed grid. The unscoped getAllPrices() this replaces keyed a
  // cache scope the scheduler never warms, so opening a pool page fetched, and
  // so did every window focus past its staleTime. This page can also be showing
  // a SUI pool, whose id is not in the warmed set at all — another reason to
  // read what is already on the grid rather than ask for a scope.
  const priceMap = useAllChainsPriceMap(activeChainId);
  // Below this width the four action buttons can't fit on a single row
  // without truncating ("Dep…" / "Wit…"), so wrap into 2 rows of 2.
  // My Privacy Pools + the action panel sit side by side at 50/50 above this
  // width. Below it each half would be ~350px — narrower than the pools table
  // needs — so they stack full-width instead.
  const { chainName: routeChainName, poolAssetName: routeAssetName, action: routeAction } = useLocalSearchParams<{ chainName: string; poolAssetName: string; action?: string }>();
  const poolAssetName = forcedPoolAsset ?? routeAssetName;
  const routeSelectorChain = (routeChainName ?? getChainConfig(defaultChainId)?.name ?? '').toLowerCase();

  // The route segment is a SLUG, not a symbol: on a chain with a share pool
  // `eth` is ppETH and the emptied plain pool is `eth-legacy` (config/pool-paths).
  const slugChain = getSupportedChains().find(
    (c) => c.chainType === 'evm' && c.name.toLowerCase() === (routeChainName ?? '').toLowerCase(),
  );
  const currentPoolToken = poolSymbolFromRoute(poolAssetName || 'eth', slugChain?.id ?? defaultChainId);

  // Split screen, new themes only — Classic keeps the stacked page verbatim.
  // Same shape as the vault home: action widget on the left, the pool's data
  // in a column on the right. There is no open/close transition here because
  // nothing opens — on a pool page the data is the page.
  const phone = compactPhoneLayout(width);
  const { isDebugEnabled } = useDebug();
  const splitLayout = Platform.OS === 'web' && width >= SPLIT_MIN_WIDTH;
  // Measured width of the data column, so the tables inside size to IT and not
  // to the window (see explore-panel-context).
  const { width: dataColumnWidth, ref: dataColumnRef, onLayout: measureDataColumn } = useMeasuredWidth(
    Math.min(width - 40, SPLIT_MAX_WIDTH) - (splitLayout ? SPLIT_LEFT_WIDTH + SPLIT_GAP : 0),
  );
  // Seeds the shield widget with the pool you are looking at. Re-pins whenever
  // the route's pool changes; a later pill press inside the widget writes here
  // and is left alone, so switching asset in the widget still works.
  const [selection, setSelection] = useState<PanelSelection>(EMPTY_SELECTION);
  const selectAsset = useCallback((next: SelectAssetInput) => {
    setSelection({
      assetSymbol: next.assetSymbol,
      poolId: next.poolId ?? null,
      chainId: next.chainId ?? null,
    });
  }, []);
  const pinnedPoolRef = useRef<string | null>(null);
  useEffect(() => {
    if (pinnedPoolRef.current === currentPoolToken) return;
    pinnedPoolRef.current = currentPoolToken;
    // The XLM pool names its chain, so the shield widget opens on that pool
    // instead of the EVM fallback.
    const pinnedChainId = currentPoolToken === 'XLM' ? STELLAR_TESTNET_ID : null;
    setSelection({ assetSymbol: currentPoolToken, poolId: null, chainId: pinnedChainId });
  }, [currentPoolToken]);
  // A pool detail page is a chain context: select the pool's chain so the
  // events/stats and the Deposit/Withdraw actions target it (not whatever chain
  // happened to be active). Sui selection is debug-gated in ChainProvider.
  // The chain comes from the ROUTE segment when it names an enabled EVM chain
  // (/chains/citrea/cbtc must select Citrea, not the build default); unknown
  // or absent segments (legacy links, forcedPoolAsset embeds) keep the default.
  const routeChain = getSupportedChains().find(
    (c) => c.chainType === 'evm' && c.name.toLowerCase() === (routeChainName ?? '').toLowerCase(),
  );
  // Single-asset non-EVM pools map straight to their chain.
  const nonEvmPoolChainId = currentPoolToken === 'SUI' ? SUI_TESTNET_ID : currentPoolToken === 'XLM' ? STELLAR_TESTNET_ID : null;
  const poolChainId = nonEvmPoolChainId ?? (routeChain?.id ?? defaultChainId);
  const poolSelectable = activeChainId === poolChainId || (supportedChainIds.includes(poolChainId) && isChainSelectable(poolChainId, isDebugEnabled));
  const hubPool = useMemo(() => ({ symbol: currentPoolToken, chainId: poolChainId }), [currentPoolToken, poolChainId]);
  // Unknown chain segment, or an asset this chain has no token for: a
  // not-found state (rendered below, and the deep link stays inert), never a
  // plausible "DOGE Pool" built from fallback data. /chains/sui (no chain
  // segment) and a known chain's /sui stay valid; /chains/nowhere/sui does not.
  const routeChainKnown = !routeChainName || !!routeChain;
  const poolRouteKnown = routeChainKnown
    && (nonEvmPoolChainId !== null || !!getTokenMetadataBySymbol(currentPoolToken, poolChainId));
  // Once per visit, not on every chain change. Re-selecting whenever the active
  // chain differed made the page fight any other pick: the user choosing OP in
  // the header, or the wallet moving because ANOTHER tab of the site switched
  // it (MetaMask keeps one network per site), snapped straight back to the
  // route's chain and switched the wallet with it (Mike, 2026-09-28: "OP keeps
  // flipping back to Mainnet").
  // Keyed by the connection too: a visitor who arrives signed out and then
  // connects a wallet on another chain gets the route's chain asked for again.
  const chainPickedForRef = useRef<string | null>(null);
  useEffect(() => {
    // Stack routes stay mounted after departure. Only the active, valid pool
    // may choose the app-wide chain; retained pages must not fight the user.
    if (!focused) { chainPickedForRef.current = null; return; }
    const pickKey = `${poolChainId}:${isConnected}`;
    if (!poolRouteKnown || chainPickedForRef.current === pickKey) return;
    // Not while wagmi is still reconnecting: the pick would commit on the
    // disconnected fast path, the reconnect would then move the selection to
    // the wallet's chain, and the spent pick would never ask again.
    if (walletStatus === 'connecting' || walletStatus === 'reconnecting') return;
    chainPickedForRef.current = pickKey;
    if (poolChainId !== activeChainId) void selectChain(poolChainId);
  }, [focused, poolRouteKnown, poolChainId, activeChainId, walletStatus, isConnected, selectChain]);
  // Deep-link intent: `?action=deposit|withdraw` (used by the All Pools kebab)
  // opens the matching modal ONCE the pool's chain is active, so the modal
  // opens in the pool's chain context rather than racing the chain switch.
  const actionHandledRef = useRef(false);
  useEffect(() => {
    if (!focused || actionHandledRef.current) return;
    if (routeAction !== 'deposit' && routeAction !== 'withdraw') return;
    // A not-found route must not open a modal on the fallback token.
    if (!poolRouteKnown) return;
    if (activeChainId !== poolChainId) return;
    // Wait for wagmi to settle: while it is still reconnecting the modal's
    // connection gate sees "not connected", opens the wallet picker instead,
    // and the once-only intent is burned (the deep link silently did nothing).
    if (walletStatus === 'connecting' || walletStatus === 'reconnecting') return;
    actionHandledRef.current = true;
    // The route names the pool: open on ITS token, not the chain default.
    if (routeAction === 'deposit') openDepositModal({ tokenSymbol: currentPoolToken });
    else openWithdrawModal(undefined, { tokenSymbol: currentPoolToken });
  }, [focused, routeAction, poolRouteKnown, activeChainId, poolChainId, walletStatus, currentPoolToken, openDepositModal, openWithdrawModal]);
  // Stage-aware actions: with no SPENDABLE funds in any pool there's nothing
  // to withdraw or transfer yet. Tri-state and fail-open (see
  // services/action-gate.ts): exact ACTIVE balances only (pending isn't
  // spendable; sub-display dust still counts), loading balances never
  // disable, and the connection check is the active-chain one so Sui
  // sessions gate too. Request needs no funds and stays active.
  const { isConnected: activeChainConnected, address: activeWalletAddress } = useMultiChainWallet();
  const suiDiscoveryComplete = useSyncExternalStore(subscribeSuiNotes,
    () => phone && isSuiChain && !!activeWalletAddress && hasCompletedSuiDiscovery(activeWalletAddress), () => false);
  const { notes, isLoading: notesLoading } = useNotes();
  const personalPoolLoading = isInitializing || sessionResuming || (keysReady && (!data.holdingsReady || notesLoading)) || (!!sessionAddress && poolsLoading);
  const actionsDisabled = fundedActionsDisabled({
    connected: activeChainConnected,
    balancesLoading: notesLoading,
    // ACTIVE chain only: myPools spans chains now, and funds elsewhere must not
    // enable Withdraw/Transfer on a chain where the user holds nothing
    // (kimi review, finding 4).
    activeBalancesExact: data.myPools
      .filter((pool) => pool.chainId === activeChainId)
      .map((pool) => pool.balanceTokenExact),
  });

  const userPoolBalance = useMemo(() => {
    // Chain-matched (myPools spans chains): this page is about ONE pool on
    // one chain, so a same-symbol row from elsewhere must not answer for it.
    const poolEntry = data.myPools.find(
      (pool) => sameSymbol(pool.name, currentPoolToken) && pool.chainId === poolChainId,
    );
    // Exact strings, not the rounded display text: "<0.01 ppUSDC" parsed to 0.
    const activeExact = poolEntry?.balanceTokenExact ?? '0';
    const pendingExact = poolEntry?.pendingTokenExact ?? '0';
    const activeNum = parseFloat(activeExact) || 0;
    const pendingNum = parseFloat(pendingExact) || 0;
    const totalNum = activeNum + pendingNum;
    // A share pool shows the USDC its shares are worth (and prices THAT); the
    // share count only until the rate has been read. The route's own token
    // address answers when the visitor holds nothing here yet, so an empty
    // ppUSDC page still reads "0.00 USDC" under its "USDC Pool" title. The
    // price map has no entry for "PPUSDC", which is why the dollar line said $0.
    const shareAddress = poolEntry?.tokenAddress ?? getTokenMetadataBySymbol(currentPoolToken, poolChainId)?.address;
    const shareRate = rateFor(poolChainId, shareAddress);
    // The headline names the coin the figure is in: the underlying when the
    // rate is known, the share's own symbol when it is not, so a share count is
    // never printed as "ETH" (a 0.1 ETH shield read "0.09989 ETH", a fee look).
    const shareSymbol = poolEntry?.name ?? getTokenMetadataBySymbol(currentPoolToken, poolChainId)?.symbol ?? currentPoolToken;
    const priceFallback = priceMap[currentPoolToken] || 0;
    const activeView = shareBalanceDisplay({ sharesExact: activeExact, shareSymbol, rate: shareRate, priceMap, fallbackPrice: priceFallback });
    const pendingView = shareBalanceDisplay({ sharesExact: pendingExact, shareSymbol, rate: shareRate, priceMap, fallbackPrice: priceFallback });
    const converted = !!shareRate && activeView.converted && pendingView.converted;
    const price = converted ? underlyingPriceFor(shareRate, priceMap) : priceFallback;
    // What ONE unit of the pool token (a share) is worth in USD: the action
    // panel prices raw share amounts with it, so it carries the rate.
    const unitPrice = converted
      ? Number(formatUnits(shareRate.assetsPerShare, shareRate.underlyingDecimals)) * price
      : price;
    const progressPct = totalNum > 0 ? Math.round((activeNum / totalNum) * 100) : 0;
    return { activeNum, pendingNum, totalNum, price, unitPrice, progressPct, activeView, pendingView };
  }, [currentPoolToken, poolChainId, data.myPools, priceMap, rateFor]);

  // Every figure below is scoped to (symbol, chain): the feed spans chains, so
  // a same-symbol pool or transaction elsewhere must not count for this page.
  const isPoolTx = useCallback(
    (tx: { asset: string; chainId?: number }) => sameSymbol(tx.asset, currentPoolToken) && tx.chainId === poolChainId,
    [currentPoolToken, poolChainId],
  );
  const poolSpecificStats = useMemo(() => {
    const poolEntry = data.allPools.find((p) => sameSymbol(p.name, currentPoolToken) && p.chainId === poolChainId);
    const tvlUsd = poolEntry?.poolValue ?? '—';
    // The share pool's TVL sub-line in the underlying it is worth, share count until the rate is read.
    // Same rounding as Explore's pool size (formatCompactTokenAmount), display only (review of #35).
    const tvlRate = rateFor(poolChainId, getTokenMetadataBySymbol(currentPoolToken, poolChainId)?.address);
    const tvlShares = poolEntry?.poolValueTokenAmount ?? Number.NaN;
    const tvlToken = poolEntry
      ? (tvlRate && Number.isFinite(tvlShares)
        ? formatCompactTokenAmount(shareNumberAsUnderlying(tvlShares, tvlRate), displayTokenSymbol(tvlRate.underlyingSymbol))
        // The ASP's compact figure carries the SHARE's symbol; rename it and
        // mark it approximate rather than printing ppUSDC (Pat, 2026-09-12).
        : approxUnderlyingText(poolEntry.poolValueToken, currentPoolToken))
      : '—';

    const pendingTxs = data.transactions.filter(
      (tx) => isPoolTx(tx) && tx.type === 'Deposit' && tx.status === 'pending',
    );
    const pendingUsd = pendingTxs.reduce((sum, tx) => sum + tx.usdValue, 0);
    const pendingToken = pendingTxs.reduce((sum, tx) => sum + tx.tokenAmount, 0);

    let depositCount = 0;
    let withdrawalCount = 0;
    let transferCount = 0;
    let sumDepositUsd = 0;
    for (const tx of data.transactions) {
      if (!isPoolTx(tx)) continue;
      if (tx.type === 'Deposit') { depositCount += 1; sumDepositUsd += tx.usdValue; }
      else if (tx.type === 'Withdrawal' || tx.type === 'Exit') withdrawalCount += 1;
      else if (tx.type === 'Transfer') transferCount += 1;
    }
    // The ASP has no chain-scoped statistics endpoint, so the SUI pool would
    // otherwise inherit the global (Sepolia) Deposits/Average/Withdrawals. Use
    // the SUI-specific counts derived from the chain-102 events instead, and
    // compute Total deposited from them (the ASP pool-stats row is $0).
    const isSui = currentPoolToken === 'SUI' || currentPoolToken === 'XLM';
    // Stellar deposits are not in the ASP events feed this total reads, so any
    // XLM figure here would be a false zero: show a dash until a Stellar
    // index feeds it.
    const totalDeposited = currentPoolToken === 'XLM'
      ? '\u2014'
      : isSui ? formatUsd(sumDepositUsd) : (poolEntry?.totalDeposited ?? '—');

    return { tvlUsd, tvlToken, totalDeposited, pendingUsd, pendingToken, depositCount, withdrawalCount, transferCount, isSui };
  }, [currentPoolToken, poolChainId, isPoolTx, data.allPools, data.transactions, rateFor]);


  // Aave yield (A5, flag-gated): quiet APY chip in the header + accrued yield
  // under the balance. Active only when this pool's asset is the configured
  // yield underlying for the pool's chain; zero-state renders nothing.
  // Matched against EVERY vault on the chain, not just the first: mainnet has
  // ppUSDC and ppUSDT, and comparing the pool symbol to deployment[0] left the
  // USDT pool page with no yield line at all (codex, 2026-09-04).
  // The share pool (/ppusdc) is the Aave position, not the legacy plain-USDC
  // pool (/usdc): match the ROUTE token to the deployment's share address.
  const routeTokenAddress = getTokenMetadataBySymbol(currentPoolToken, poolChainId)?.address?.toLowerCase();
  const poolYieldDeployment = currentPoolToken === 'SUI' || currentPoolToken === 'XLM' || !routeTokenAddress
    ? undefined
    : getConfiguredYieldDeployments(poolChainId)
      .find((d) => d.ppUSDC.toLowerCase() === routeTokenAddress);
  const poolYieldActive = !!poolYieldDeployment;
  // previewRedeem is already in the underlying: name it from the deployment,
  // not from the share-rate request that may still be loading.

  const myPoolActivity = useMemo(() => {
    // Wallet-mode only, like pools-provider's myDeposits gating: in account-key
    // mode the connected wallet is merely the PAYER, so using its address as
    // the depositor fallback (or as the self-payment viewer) would count that
    // wallet's unrelated activity as the key account's (codex, round 2).
    const connected = identityMode === 'wallet' ? address?.toLowerCase() : undefined;
    const noteTxHashes = new Set<string>();
    const noteLabels = new Set<string>();
    const noteCommitments = new Set<string>();
    for (const n of notes) {
      if (n.txHash) noteTxHashes.add(String(n.txHash).toLowerCase());
      const label = n.label ? normalizeCommitment(String(n.label)) : null;
      if (label) noteLabels.add(label);
      const commitment = normalizeCommitment(String(n.commitment ?? ''));
      if (commitment) noteCommitments.add(commitment);
    }
    const paidRequestTxHashes = buildPaidRequestTxHashSet(connected ?? null);
    const outgoingDepositTxHashes = buildOutgoingDepositTxHashSet(connected ?? null);
    // Count the SAME merged rows the table below shows. A lineage spend row
    // replaces the ASP spend row with the same tx hash; otherwise a fee row can
    // leave the table correct while this strip still counts the raw ASP Transfer
    // it replaced.
    // Merged BEFORE the pool filter, so a swap folds in its output's Deposit
    // row even when only one leg is in this pool.
    const mineEvents: ReturnType<typeof usePools>['data']['transactions'] = [];
    for (const tx of data.transactions) {
      const txMatch = !!tx.txHash && noteTxHashes.has(tx.txHash.toLowerCase());
      const labelMatch = !!tx.label && noteLabels.has(normalizeCommitment(tx.label) ?? '');
      if (tx.type === 'Deposit') {
        // Ownership, not authorship: a "Pay via Wallet" payment is a deposit
        // SUBMITTED by this wallet for someone else, so the address match alone
        // counted money the user gave away. Same test the balance and the
        // global counts use.
        const mine = isMyDeposit(
          { txHash: tx.txHash, depositor: tx.fullAddress },
          { ownedCommitments: noteCommitments, paidRequestTxHashes, outgoingDepositTxHashes, connectedAddress: connected || null },
        ) && !(tx.txHash && (data.depositOwnership.notMine.has(tx.txHash.toLowerCase()) || data.depositOwnership.pending.has(tx.txHash.toLowerCase())));
        if (mine || txMatch) mineEvents.push(tx);
      } else if ((txMatch || labelMatch) && !isInternalSpendRow(tx, data.internalTxHashes)) {
        mineEvents.push(tx);
      }
    }
    const mergedRows = mergeMyTransactions(mineEvents, data.lineageRows, data.anchorTxHashes)
      .filter((tx) => anyLeg(tx, isPoolTx));
    const countedTxHashes = new Set<string>();
    let deposits = 0;
    let withdrawals = 0;
    let transfers = 0;
    for (const tx of mergedRows) {
      // Per pool, a swap is what it was to each pool: value left the source
      // pool and a deposit landed in the output pool.
      if (isSwapRow(tx)) {
        if (isPoolTx(tx)) withdrawals += 1;
        // An output still delivering is not a deposit yet.
        if (isPoolTx(tx.swapOut) && !tx.swapOut.delivering) deposits += 1;
        continue;
      }
      const dedupeKey = tx.txHash ? `${tx.type}:${tx.txHash.toLowerCase()}` : null;
      if (dedupeKey && countedTxHashes.has(dedupeKey)) continue;
      if (tx.type === 'Deposit') {
        deposits += 1;
        if (dedupeKey) countedTxHashes.add(dedupeKey);
      } else if (tx.type === 'Withdrawal' || tx.type === 'Exit') {
        withdrawals += 1;
        if (dedupeKey) countedTxHashes.add(dedupeKey);
      } else if (tx.type === 'Transfer') {
        transfers += 1;
        if (dedupeKey) countedTxHashes.add(dedupeKey);
      }
    }
    return { deposits, withdrawals, transfers };
  }, [address, identityMode, isPoolTx, data.transactions, data.lineageRows, data.anchorTxHashes, data.internalTxHashes, data.depositOwnership, notes]);

  // The provider's allPools is scoped to the active chain. Browse the build's
  // catalog instead; TVLs come from Explore's read-only all-chain feed. A
  // superseded pool stays listed while it holds the user's funds.
  const poolOptions = useMemo<PoolOption[]>(() => CHAIN_OPTIONS.flatMap((chain) =>
    getActionableTokens(chain.chainId)
      .filter((token) => {
        const held = data.myPools.find((p) => p.chainId === chain.chainId && p.tokenAddress.toLowerCase() === token.address.toLowerCase());
        return poolVisible({
          superseded: isSupersededLegacyPool(token.symbol, chain.chainId),
          active: Number(held?.balanceTokenExact ?? 0),
          pending: Number(held?.pendingTokenExact ?? 0),
          current: chain.chainId === poolChainId && sameSymbol(token.symbol, currentPoolToken),
        });
      })
      .map((token) => {
        const stats = publicPools.find((p) => p.chainId === chain.chainId && p.tokenAddress.toLowerCase() === token.address.toLowerCase());
        return {
          id: `${chain.chainId}:${token.address.toLowerCase()}`,
          name: token.symbol,
          tvl: stats?.tvlUsd != null ? formatUsd(stats.tvlUsd) : publicStatsLoading ? LOADING_FIGURE : '—',
          icon: tokenIconFor(token.symbol),
          chainId: chain.chainId,
          chainKey: chain.id,
        };
      }),
  ), [publicPools, publicStatsLoading, data.myPools, poolChainId, currentPoolToken]);

  const currentPoolMetadata = useMemo(() => {
    const symbol = currentPoolToken;
    // Scope to the PAGE's chain: /chains/citrea/cbtc must resolve Citrea's
    // native token, not fall back to mainnet ETH. Last resort is the chain's
    // own native asset (always registered), never another chain's.
    return getTokenMetadataBySymbol(symbol, poolChainId)
      ?? getTokenMetadata(NATIVE_ASSET_ADDRESS, poolChainId);
  }, [currentPoolToken, poolChainId]);
  // This pool exists and holds notes, but has not opened for deposits yet
  // (mainnet ETH). Withdraw / Transfer / Request are untouched — only the way
  // in is shut, so only Deposit is disabled. A vault pool with deposits
  // paused (EXPO_PUBLIC_YIELD_DEPOSITS_PAUSED) carries the same flag.
  const depositComingSoon = currentPoolMetadata.depositComingSoon === true;
  // Live on-chain net APY when this pool's asset is a yield-bearing share
  // (ppUSDC / ppUSDT on prod). Null for a plain asset, so the header chip stays off.
  const poolShareYield = useShareYield({
    chainId: poolChainId,
    tokenAddress: poolSpecificStats.isSui ? undefined : currentPoolMetadata.address,
  });

  // Pool-SCOPED statistics (asp-v2 PR #92 per-asset endpoint). Review P1: the
  // card must never read transfers from the global payload — that is
  // the protocol-wide aggregate and would render the same figure on every
  // pool page. 404s today; every dependent row is omitted until it deploys.
  const { assetStats, isPending: assetStatsPending } = useAssetStatistics({
    // The ROUTE's chain, not the app chain: the first render happens before
    // the chain-pin effect runs, and asking the ASP for another chain's asset
    // is a guaranteed 404 (mainnet has no statistics registration).
    chainId: poolChainId,
    tokenAddress: poolSpecificStats.isSui ? undefined : currentPoolMetadata.address,
  });

  // Pool ids are `${chainId}:${symbol}`, so the route's bare symbol is matched
  // on (name, chain) here; falling back to poolOptions[0] would show the first
  // pool's TVL under this page's title.
  const activePool: PoolOption = poolOptions.find((p) => sameSymbol(p.name, currentPoolToken) && p.chainId === poolChainId)
    ?? { id: `${poolChainId}:${currentPoolToken.toLowerCase()}`, name: currentPoolToken, tvl: poolSpecificStats.tvlUsd, icon: tokenIconFor(currentPoolToken), chainId: poolChainId, chainKey: routeSelectorChain };

  /**
   * The action panel's only way out. Every action re-enters the SAME `gated()`
   * wrapper the card's action bar uses above, so the disconnected case (kick
   * off the wallet-connection flow, then open the modal either way) and the
   * Sui case (`!isSui && !isConnected` — never pop the EVM picker on Sui,
   * bccccfd) behave identically whichever surface the user pressed. The panel
   * itself never touches a modal provider.
   *
   * Swap is the one deliberate exception, matching my-privacy-pools.tsx: the
   * swap modal owns its own connection gate (wallet OR account-key session),
   * so wrapping it in gated() would force the wagmi picker onto key sessions.
   */
  const launchPanelAction = (action: PoolPanelAction, amount: string) => {
    const initialAmount = amount || undefined;
    // The panel and every modal act on the ACTIVE chain, while this page only
    // asks for the route's chain in an effect: a pending or rejected wallet
    // switch leaves the two apart, and a figure typed against the route token
    // would land in a modal on another chain (codex on 16aca5c). Ask for the
    // switch again and hand nothing over until they agree, exactly like the
    // ?action= deep link above.
    if (activeChainId !== poolChainId) {
      selectChain(poolChainId);
      return;
    }
    switch (action) {
      case 'deposit':
        // Pool not open for deposits yet: the provider refuses the open with
        // the same sentence, so nothing here needs to duplicate the copy.
        void gated(() => openDepositModal({ tokenSymbol: currentPoolToken, initialAmount }))();
        return;
      case 'withdraw':
        void gated(() => openWithdrawModal(undefined, { tokenSymbol: currentPoolToken, amount: initialAmount }))();
        return;
      case 'transfer': {
        // The transfer modal forces SUI in Sui mode; every registered EVM token
        // passes through, shares included (a three-symbol whitelist used to drop
        // ppUSDC, so the modal kept its previous asset for the prefilled amount).
        const transferToken = !isSui && getTokenMetadataBySymbol(currentPoolToken, poolChainId) ? currentPoolToken : undefined;
        void gated(() => openTransferModal({
          ...(isSui || !transferToken ? {} : { tokenSymbol: transferToken }),
          amount: initialAmount,
        }))();
        return;
      }
      case 'swap': {
        // The swap modal falls back to the chain's first routeable asset when the
        // pool token has no swap route (a share, prod plain USDC) and says so, but
        // a prefilled amount would ride along onto that asset at its precision
        // (codex on fe21a7f). Hand the amount over only for a real swap input.
        // Same list and same resolution the swap modal uses, through the shared
        // rule rather than a copy of it: this line read `t.symbol ===
        // currentPoolToken.toUpperCase()`, which no mixed-case share symbol can
        // satisfy, so a share pool never handed its amount over either.
        const request = { tokenAddress: currentPoolMetadata.address, tokenSymbol: currentPoolToken };
        const swappable = !!resolveHandoffToken(request, getSwapInputTokens(activeChainId));
        openSwapModal({ ...request, ...(swappable ? { initialAmount } : {}) });
        return;
      }
      case 'request':
        void gated(() => openRequestPaymentModal())();
        return;
    }
  };

  const startShielding = useStartShielding(displayTokenSymbol(currentPoolToken));
  if (!poolRouteKnown) {
    const chainLabel = routeChain?.displayName ?? routeChainName ?? getChainConfig(poolChainId)?.displayName ?? 'this chain';
    return (
      <View className="flex-1 bg-background" testID="pool-not-found">
        <Header />
        <View className="flex-1 items-center justify-center p-[20px]">
          <Card className="w-full max-w-[420px] items-center gap-[12px] p-[24px]">
            <Text className="text-[20px] text-text font-pp-medium">Pool not found</Text>
            <Text className="text-center text-[14px] text-text-secondary font-pp-regular">
              There is no {displayTokenSymbol(currentPoolToken)} pool on {chainLabel}.
            </Text>
            <SecondaryButton onPress={() => router.replace('/explore')} testID="pool-not-found-explore">Browse pools</SecondaryButton>
          </Card>
        </View>
      </View>
    );
  }

  const compactOverview = (splitLayout ? dataColumnWidth : width - 40) < 540;
  const earned = poolYieldActive && (keysReady || yieldEarned.size > 0) && routeTokenAddress
    ? yieldEarnedRow(yieldEarned.get(yieldEarnedKey(poolChainId, routeTokenAddress)), displayTokenSymbol(currentPoolMetadata.symbol), userPoolBalance.totalNum > 0) : undefined;
  const personalHistoryReady = keysReady && !personalPoolLoading && !isSyncing && !sessionError && !activityUnavailable
    && data.portfolioClassification === 'ready' && !data.spendClassificationPending && !data.historyPendingChainIds.includes(poolChainId)
    && !data.ownTransfersPendingChainIds.includes(poolChainId);
  const noPoolActivity = userPoolBalance.totalNum === 0 && Object.values(myPoolActivity).every(count => count === 0);
  let state: 'visitor' | 'unsigned' | 'onboarding' | undefined;
  if (!state && !isSui && activeChainId === poolChainId) {
    if (walletStatus === 'disconnected' && !sessionAddress && identityMode !== 'key') state = 'visitor';
    else if (requiresWalletUnlock && noPoolActivity) state = 'unsigned';
    else if (personalHistoryReady && noPoolActivity) state = 'onboarding';
  }
  if (!state && isSui && activeChainId === poolChainId) {
    if (!activeChainConnected) state = 'visitor';
    else if (stellarLocked && noPoolActivity) state = 'unsigned';
    else if (phone && isSuiChain && suiDiscoveryComplete && !notes.length && noPoolActivity) state = 'onboarding';
    else if (isStellar && stellar.unlocked && stellar.address === stellar.wallet.address &&
      stellar.lastSyncedAt && !stellar.error && noPoolActivity && !stellar.notes.length) state = 'onboarding';
  }
  const unlockPool = isStellar ? unlockStellar : () => openSeedDerivationModal();
  const signedInAccount = isStellar ? stellar.wallet.isConnected && stellar.unlocked && stellar.address === stellar.wallet.address
    : !isSuiChain && keysReady && !!sessionAddress && (identityMode === 'key' || (isConnected && address?.toLowerCase() === sessionAddress.toLowerCase()));
  const defaultToMine = signedInAccount && !noPoolActivity;
  const showSync = (requiresWalletUnlock || stellarLocked) && activeChainId === poolChainId && !noPoolActivity;
  const statsApy = poolYieldActive ? {
    value: (poolShareYield.yield?.netApyPercent ?? YIELD_APY_PERCENT) != null ? formatApyPercent((poolShareYield.yield?.netApyPercent ?? YIELD_APY_PERCENT)!) + '%' : '—',
    loading: poolShareYield.loading && !poolShareYield.yield,
  } : undefined;
  const token = displayTokenSymbol(currentPoolToken);
  const balanceMetric = (label: string, balance: typeof userPoolBalance.activeView) => ({
    label, flex: 2, value: personalPoolLoading ? '…' : balance.text,
    detail: personalPoolLoading || balance.loading ? '…' : balance.amount > 0 && balance.usd <= 0
      ? data.pricesLoading ? '…' : undefined : formatUsdBalance(balance.usd),
  });
  const metrics = [
    balanceMetric('My pool balance', userPoolBalance.activeView),
    ...(poolYieldActive ? [{ label: 'Yield earned', flex: 1.7,
      value: personalPoolLoading || earned?.state === 'loading' ? '…' : earned?.state === 'ok' ? earned.display.text : '—',
      detail: earned?.state === 'ok' && userPoolBalance.price > 0 ? cardYieldEarned(earned, userPoolBalance.price) : undefined }] : []),
    ...(userPoolBalance.pendingNum > 0 ? [balanceMetric('Pending', userPoolBalance.pendingView)] : []),
    ...myActivityCells(myPoolActivity, isConnected || !!sessionAddress).map(({ label, value }) => ({
      label, value: personalPoolLoading ? '…' : value || '—', detail: undefined, flex: 1,
    })),
  ];
  const metricGroups = compactOverview || metrics.length > 5
    ? [metrics.slice(0, -3), metrics.slice(-3)] : [metrics];
  const depositNotice = currentPoolMetadata.depositPaused ? VAULT_DEPOSITS_PAUSED_MESSAGE
    : comingSoonDepositMessage(currentPoolToken, getChainConfig(poolChainId)?.displayName);
  const closedOnboarding = state === 'onboarding' && depositComingSoon;
  const prompt = state === 'onboarding' && !depositComingSoon ? {
    icon: 'shield' as const, title: 'No deposits in this pool yet',
    detail: `Shield ${token} to add to your private balance.`, action: `Shield your first ${token}`,
    onPress: splitLayout || (phone && poolChainId === activeChainId) ? startShielding : () => launchPanelAction('deposit', ''),
  } : null;
  return (
    <ExplorePanelProvider
      // 'page' keeps the data components on their normal table layouts; only
      // the measured width changes, so they fit the narrower right-hand column.
      surface="page"
      width={splitLayout ? dataColumnWidth : 0}
      selection={selection}
      selectAsset={selectAsset}
    >
    <View className="flex-1 bg-background">
      <Header />
      <RouteScrollView
        className="flex-1"
        contentContainerClassName="grow overflow-visible px-[20px]"
        // nw-keep(measured-or-inset): clearance for the floating bottom bar
        contentContainerStyle={{ paddingTop: PAGE_CONTENT_TOP_GAP, paddingBottom: 20 + tabClearance }}
      >
        <View
          // row-reverse while split: the shield widget keeps its place in DOM
          // order (primary control — focus and reading order follow it) but
          // paints on the RIGHT, matching My balances and the home split.
          className={`mx-auto min-h-screen w-full gap-[20px] overflow-visible${splitLayout ? ' flex-row-reverse items-start' : ' grow'}`}
          // nw-keep(measured-or-inset): all page layouts share the same full content band
          style={{ maxWidth: SPLIT_MAX_WIDTH, ...(splitLayout ? { gap: SPLIT_GAP } : null) }}
        >
        {/* The shield widget, seeded with this pool's asset. It replaces the
            per-pool action panel that used to sit beside My Privacy Pools
            below. Same actions, one place. First in DOM order, painted on the
            right by the row-reverse above. */}
        {splitLayout && (
          <View
            className="gap-[20px]"
            // nw-keep(measured-or-inset): fixed widget column of the split band
            // (SPLIT_LEFT_WIDTH is the shared constant's name, not its side)
            style={{ width: SPLIT_LEFT_WIDTH }}
          >
            <HubErrorBoundary>
              <ActionHub pool={hubPool} />
            </HubErrorBoundary>
          </View>
        )}

        <View
          className={`gap-[20px] overflow-visible${splitLayout ? ' flex-1' : ' w-full'}`}
          ref={splitLayout ? dataColumnRef : undefined}
          onLayout={splitLayout ? measureDataColumn : undefined}
        >
          {/* Side by side, the two cards share one height; the balance section
              takes any slack so My activity lines up with the bottom row. */}
          <View className="gap-[20px] overflow-visible z-[100]">
            <Card
              noPadding
              testID="pool-balance-card"
              className="w-full z-[100]"
              overflowVisible
            >
              <PoolPageHeader activePool={activePool} poolOptions={poolOptions} selectedChain={routeSelectorChain}
                action={showSync && <CardSignInButton retry={false} onPress={unlockPool} />} />
              {phone && prompt ? <View testID="pool-account-row" className="px-[16px] pb-[16px] gap-[12px]">
                <CardHeading title="My pool balance" />
                <PrivateBalanceTotal>$0.00</PrivateBalanceTotal>
                <View className="items-start"><ArrowAction primary disabled={!poolSelectable} label={prompt.action} testID="pool-account-action" onPress={prompt.onPress} /></View>
                <PrivacyPoolsSteps compact />
              </View> : (state === 'visitor' || state === 'unsigned' || state === 'onboarding') ? <View testID="pool-account-empty" className="px-[16px] min-[541px]:px-[24px] pb-[12px]">
                <LedgerHeader testID="pool-account-thumb" className="-mx-[8px] justify-between gap-x-[8px]">
                  {(compactOverview ? ['My pool balance', 'My activity'] : ['My pool balance', ...(poolYieldActive ? ['Yield earned'] : []), 'Deposits', 'Withdrawals', 'Transfers']).map(label =>
                    <LedgerHeadingCell key={label} label={label} />)}
                </LedgerHeader>
                <View className="pt-[6px]">
                  {closedOnboarding ? <LedgerMessage>{depositNotice}</LedgerMessage> : state === 'unsigned' ? <AwaitingSignInRow subject="pool balance" onPress={unlockPool}
                    testID="pool-account-row" actionID="pool-account-action" /> : prompt ? <AccountEmptyRow icon={prompt.icon} title={prompt.title} description={prompt.detail} action={prompt.action}
                  primary={state === 'onboarding'} onPress={prompt.onPress} testID="pool-account-row" actionID="pool-account-action" /> :
                    <DisconnectedAccountRow description="Connect your wallet to see your balance and activity in this pool."
                      testID="pool-account-row" actionID="pool-account-action" />}
                </View>
              </View> : <View testID="pool-active-position" className="px-[16px] min-[541px]:px-[24px] pb-[20px] gap-[12px]">
                {metricGroups.map(group =>
                  <View key={group[0].label} className="gap-[12px]">
                    <LedgerHeader className="-mx-[8px] gap-[8px]">
                      {group.map(metric => <LedgerHeadingCell key={metric.label} label={metric.label}
                        className={metric.flex === 2 ? 'flex-[2]' : metric.flex === 1.7 ? 'flex-[1.7]' : 'flex-1'}
                        hint={metric.label === 'Pending' ? PENDING_BALANCE_HINT : undefined} />)}
                    </LedgerHeader>
                    <View className="px-[4px] flex-row gap-[8px]">
                      {group.map(metric => <View key={metric.label} testID={metric.label === 'My pool balance' ? 'pool-private-balance' : metric.label === 'Yield earned' ? 'pool-yield-earned' : undefined} className={metric.flex === 2 ? 'flex-[2]' : metric.flex === 1.7 ? 'flex-[1.7]' : 'flex-1'}>
                        <AssetValue dense align="left" quantity={metric.detail ? metric.value : undefined} value={metric.detail ?? metric.value} />
                      </View>)}
                    </View>
                  </View>)}
              </View>}
              {/* The pool exists and holds notes — only the way IN is not open
                  yet. Say so under the actions rather than leaving a dead
                  button unexplained. */}
              {!splitLayout && depositComingSoon && !closedOnboarding && (
                <Text
                  testID="pool-deposit-coming-soon"
                  className="px-[12px] pb-[12px] text-[12px] text-center text-text-muted font-pp-regular"
                >
                  {depositNotice}
                </Text>
              )}
            </Card>

            {phone && poolSelectable && <PhonePoolWidget key={activePool.id} pool={hubPool} />}
            <PoolPageStatsCard
              apy={statsApy}
              loading={poolsLoading || publicStatsLoading}
              publicStats={publicPools.find(pool => sameSymbol(pool.symbol, currentPoolToken) && pool.chainId === poolChainId)}
              assetStats={poolSpecificStats.isSui ? null : assetStats}
              tvlUsd={poolSpecificStats.tvlUsd}
              tvlToken={poolSpecificStats.tvlToken}
              totalDeposited={poolSpecificStats.totalDeposited}
              depositCount={poolSpecificStats.depositCount}
              assetStatsPending={assetStatsPending}
              withdrawalCount={poolSpecificStats.withdrawalCount}
              transferCount={poolSpecificStats.transferCount}
            />
          </View>

          <PoolTvlChart key={`${poolChainId}:${currentPoolMetadata.address}`} chainId={poolChainId} asset={currentPoolMetadata.address}
            decimals={currentPoolMetadata.decimals} symbol={currentPoolMetadata.symbol} supported={poolChainId !== SUI_TESTNET_ID} />

          {/* Mid-sized layouts retain the existing pool-specific preparer. */}
          {splitLayout || phone ? null : (
            <View className="overflow-visible z-[10]">
              <PoolActionPanel
                poolToken={currentPoolToken}
                tokenPriceUsd={userPoolBalance.unitPrice}
                depositPriceUsd={userPoolBalance.price}
                depositSymbol={displayTokenSymbol(currentPoolToken)}
                depositDecimals={poolYieldDeployment?.underlyingDecimals}
                actionsDisabled={actionsDisabled}
                balanceLoading={personalPoolLoading}
                onLaunch={launchPanelAction}
              />
            </View>
          )}

          <View className="relative z-[1]">
            {/* DEV-220: removed the "Portfolio Net Value" chart + "My Assets"
                accounts grid from the pool-specific page. Portfolio-level
                content doesn't belong here. */}
            <Transactions mode="full" activityCard assetFilter={currentPoolToken} chainFilter={poolChainId}
              hideSignIn={state === 'unsigned' || showSync}
              defaultScope={defaultToMine ? 'mine' : 'all'}
              minePlaceholder={state === 'visitor' ? <LedgerMessage>Connect your wallet to see your transactions in this pool.</LedgerMessage> : state === 'unsigned' ?
                <LedgerMessage>Your transactions will appear after sign-in.</LedgerMessage> : closedOnboarding ? <LedgerMessage>No transactions yet.</LedgerMessage> : prompt ?
                <EmptyTransactionRow scope="mine" layout="text" onStartShielding={prompt.onPress} /> : undefined} />
          </View>
        </View>
        </View>
        <Footer />
      </RouteScrollView>
    </View>
    </ExplorePanelProvider>
  );
}
