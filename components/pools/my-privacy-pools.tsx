import { InlineAction } from '@/components/ui/inline-action';
import { PendingHoldings } from '@/components/ui/pending-holdings';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { ACTION_CARD_LABEL_TYPE, COMPACT_INK_BUTTON, NEUTRAL_CONTROL_FACE } from '@/components/ui/action-card-styles';
import { metricStackGap } from '@/components/ui/asset-ledger';
import { AppIcon } from '@/components/ui/app-icon';
import { CARD_SHADOW } from '@/components/ui/web-style-shims';
import { BALANCE_LEDGER_MIN_WIDTH, myPoolsCardInset, MyPoolsAllocation, MyPoolsAssetYield, MyPoolsBalanceRow, MyPoolsBalanceTable } from '@/components/pools/my-pools-card-layout';
import { MY_POOLS_BALANCE_METRICS_WIDTH } from '@/services/my-pools-layout';
import { yieldEarnedKey, yieldEarnedRow } from '@/services/yield-earned';
import { cardYieldEarned, largestHoldings } from '@/services/my-pools-display';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getPoolPath, poolDisplayLabel } from '@/config/pool-paths';
import { View, Text, Pressable } from 'react-native';
import { useLayoutWidth } from '@/components/home/explore-panel-context';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useRouter, type Href } from 'expo-router';
import { Card } from '@/components/ui/card';
import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { ArrowAction, CardHeading, PrimaryAction, PrivacyPoolsSteps, UnlockBanner, useStartShielding } from '@/components/pools/my-pools-onboarding';
import { Skeleton } from '@/components/ui/skeleton';
import { approxUnderlyingText, displayTokenSymbol, isShareSymbol } from '@/services/share-display';
import { underlyingPriceFor } from '@/services/share-rates';
import { useShareRates } from '@/hooks/use-share-rates';
import { shareBalanceDisplay } from '@/services/share-balance-display';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { usePools, type MyPool } from '@/components/pools-provider';
import { useNotes } from '@/hooks/use-notes';
import { useWalletUnlockGate } from '@/hooks/use-wallet-unlock-gate';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useSessionChainId } from '@/hooks/use-session-chain-id';
import { readUnanchoredCommitments } from '@/services/unanchored-notes-store';
import { useNoteImport } from '@/hooks/use-note-import';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';
import { REGISTER_TO_SPEND_OPTIONS, useKeystoreRegistrationModal } from '@/components/keystore-registration-modal-provider';
import { claimCalloutVisible } from '@/services/funds-state';
import { bestConsolidation } from '@/services/consolidate-notes';
import { supportedEvmChainIds, getChainConfig } from '@/config/chains';
import { useTransferFeeEstimate } from '@/hooks/use-transfer-fee-estimate';
import { useTransferActions } from '@/components/transfer-modal-provider';
import { consolidatableNotesOn } from '@/components/consolidation-asset-list';
import type { Note } from '@/services/sdk-types';
import { FinishSetupBanner } from '@/components/home/finish-setup-banner';
import { LOADING_FIGURE } from '@/services/token-format';
import { formatUsd } from '@/services/format-fiat';
import { AccountUnlockNotice } from '@/components/account-unlock-help';

/**
 * How long the Syncing marker stays up after the last active sync flag.
 *
 * Sized from measurement, not taste. A real load showed two quiet windows
 * between phases, 1071ms and 581ms, so a 1200ms grace covered them with only
 * 11% headroom - a slower machine or a slower ASP would flicker again. 2500ms
 * covers the observed worst case more than twice over and still clears promptly
 * after a sync that genuinely ends (the marker sits beside a real figure, so
 * holding it a beat too long costs nothing; dropping it too early is the bug).
 */
const SYNC_MARKER_DELAY_MS = 300;
const SYNC_MARKER_GRACE_MS = 2_500;

export function MyPrivacyPools() {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  // Column decisions follow the CONTAINER, not the window: in the desktop
  // split screen this component renders into ~55% of the viewport. Falls back
  // to the window width outside a panel shell (Classic pools page).
  const availableWidth = useLayoutWidth();
  const { width, ref: cardRef, onLayout: measureCard } = useMeasuredWidth(availableWidth);
  // Split the summary from the ledger when the measured card has room.
  const { width: ledgerWidth, ref: ledgerRef, onLayout: measureLedger } = useMeasuredWidth(0);
  const stackBalanceMetrics = ledgerWidth ? ledgerWidth < BALANCE_LEDGER_MIN_WIDTH : width < MY_POOLS_BALANCE_METRICS_WIDTH;
  const { data, yieldEarned, isLoading: poolsLoading } = usePools();
  // Live USDC-per-ppUSDC so a share row prints the USDC it is worth, with the
  // share named in a hint (Pat, 2026-09-05: "38.10 ppUSDC" should read as USDC).
  const { rateFor, loading: ratesLoading } = useShareRates();


  const stats = data.myPoolsStats;
  const pools = data.myPools;
  const { isLoading: notesLoading, notes } = useNotes();
  // An active keystore sync is also a loading state for the figures: a just
  // signed-in account shows 0 for several seconds while discovery runs.
  const { isSyncing, isInitializing, sessionResuming, isInitialized, keysReady, error: sessionError, sessionAddress, sessionTarget, keystoreIdentityStatus } = usePoolSession();
  const sessionChainId = useSessionChainId();
  // Same flow the receipt page runs; the notes are already in the local store, so
  // the link is not needed to anchor them, only to have got them here.
  const { importOnChain, busy: anchorBusy, errMessage: anchorError } = useNoteImport();
  // Retain a known figure through a sync gap only for the same account.
  // State is adjusted before children render, so account switches cannot
  // paint the previous account's balance or mutate an abandoned render.
  const figureAccount = sessionAddress ?? null;
  const hasFigure = (pools.length > 0 || (data.hiddenEmptyPools ?? 0) > 0) && Number.isFinite(stats.acceptedFundsUsd);
  const waitingForBalancePrice = data.pricesLoading && (stats.acceptedFundsValue === LOADING_FIGURE ||
    (stats.acceptedFundsUsd === 0 && pools.some(pool => Number(pool.balanceTokenExact) !== 0)));
  const currentFigure = hasFigure && (stats.acceptedFundsUsd !== 0 || data.holdingsReady) && !waitingForBalancePrice && stats.acceptedFundsValue !== LOADING_FIGURE
    ? stats.acceptedFundsValue : null;
  const [lastFigure, setLastFigure] = useState<{ account: string | null; value: string | null }>(() => ({
    account: figureAccount, value: currentFigure,
  }));
  if (lastFigure.account !== figureAccount || (currentFigure !== null && lastFigure.value !== currentFigure)) {
    setLastFigure({ account: figureAccount, value: currentFigure });
  }
  const retainedFigure = lastFigure.account === figureAccount ? lastFigure.value : null;
  // The ACTIVE chain, not CHAIN_OPTIONS[0]: these balances belong to whatever
  // chain the app is on, and a link built without it falls back to the default
  // chain — which the pool page then pins the whole app to.
  const { activeChainId, isSui, isStellar } = useChainRouter();
  const fundedPools = pools.filter(pool => !(Number(pool.pendingTokenExact) > 0 && Number(pool.balanceTokenExact) === 0));

  const pendingPools = pools.filter(pool => Number(pool.pendingTokenExact) > 0);
  function holdingFigures(pool: MyPool) {
    const shareRate = isShareSymbol(pool.name) ? rateFor(pool.chainId, pool.tokenAddress) : undefined;
    const underlyingPrice = shareRate ? underlyingPriceFor(shareRate, data.priceMap) : 0;
    const viewOf = (sharesExact: string) => shareBalanceDisplay({ sharesExact, shareSymbol: pool.name, rate: shareRate, priceMap: data.priceMap, fallbackPrice: 0 });
    const balanceView = isShareSymbol(pool.name) ? viewOf(pool.balanceTokenExact) : null;
    const pendingView = isShareSymbol(pool.name) ? viewOf(pool.pendingTokenExact) : null;
    const missingRate = ratesLoading ? LOADING_FIGURE : '—';
    const balanceText = balanceView?.loading ? missingRate : balanceView?.text ?? approxUnderlyingText(pool.balanceToken, pool.name);
    const pendingText = pendingView?.loading ? missingRate : pendingView?.text ?? approxUnderlyingText(pool.pendingToken, pool.name);
    // Use the provider's valuation for both the row and the total.
    const balanceUsdText = pool.balance;
    const pendingUsdText = pool.pending;
    return { balanceText, balanceUsdText, pendingText, pendingUsdText, underlyingPrice };
  }

  const { openConsolidation } = useTransferActions();
  // Between the session key being restored and createSession finishing the
  // cached-account import, every loading flag is false but notes are still
  // empty — a 0 would flash before the real figure lands. Treat that init
  // window as loading too (unless init errored, so we don't dash forever).
  const sessionInitPending = !sessionError && (isInitializing || (keysReady && !isInitialized));

  /**
   * Syncing marker state, latched.
   *
   * The marker is an OR of five independent flags, and they GAP between phases:
   * a snapshot sync finishes a beat before discovery starts, every flag reads
   * false in that window, and the marker blinks off for about a second and comes
   * back (Pat, 2026-08-27). A figure that flickers its own status reads as a bug
   * even though the number is fine, so the marker latches: it appears the
   * only for sustained syncs and clears after a quiet period.
   */
  const holdingsLoading = !data.holdingsReady;
  const syncingNow =
    poolsLoading || notesLoading || isSyncing || sessionInitPending || waitingForBalancePrice || holdingsLoading;
  const [syncingLatched, setSyncingLatched] = useState(false);
  useEffect(() => {
    if (syncingNow === syncingLatched) return;
    const timer = setTimeout(() => setSyncingLatched(syncingNow), syncingNow ? SYNC_MARKER_DELAY_MS : SYNC_MARKER_GRACE_MS);
    return () => clearTimeout(timer);
  }, [syncingNow, syncingLatched]);
  // Returning tab: notes rehydrated from the tab cache (so the balance
  // renders), but the session keystore isn't rebuilt without a fresh
  // signature — nothing re-syncs (no incoming-transfer discovery, no
  // pending→active promotion) and the figure is frozen at the last sync.
  // The balance stays useful, so annotate it with a sign-in affordance that
  // triggers the re-sync instead of gating the card. The shared gate keeps
  // this to genuinely locked WALLET sessions (settled wagmi connection,
  // wallet identity mode, EVM); a failed account-key init instead gets a
  // direct retry, never the wallet-signature prompt.
  const { requiresWalletUnlock: evmRequiresUnlock, keyInitFailed, retryKeyInit, stellarLocked, unlockStellar } = useWalletUnlockGate();
  const { openSeedDerivationModal: openEvmSignIn } = useSeedDerivationModal();
  // Stellar's locked session wears the same sign-in affordance; its action is
  // the Varial unlock, not the EVM signature modal.
  const requiresWalletUnlock = evmRequiresUnlock || stellarLocked;
  const sessionLocked = requiresWalletUnlock || keyInitFailed;
  const openSeedDerivationModal = stellarLocked ? unlockStellar : () => openEvmSignIn();
  // Claim: this wallet holds a positive private balance it cannot spend until
  // its keystore is registered (a received payment, typically). One callout
  // here, the rows themselves carry the Claim badge (services/funds-state.ts).
  const { status: registrationStatus, openKeystoreRegistrationModal } = useKeystoreRegistrationModal();
  // From the notes, not the pool rows: `MyPool.balance` is a USD string and
  // reads -e wherever the price feed has no quote (testnets), which hid the
  // callout for a real 0.0002 ETH receipt.
  const hasSpendable = notes.some((n) => {
    if (String(n.status).toUpperCase() !== 'ACTIVE') return false;
    try { return BigInt(n.value) > 0n; } catch { return false; }
  });
  const noticeChainReady = keysReady && (isSui || isStellar || (
    !isInitializing && !sessionResuming && activeChainId === sessionChainId && sessionTarget?.chainId === sessionChainId
    && sessionTarget.address.toLowerCase() === sessionAddress?.toLowerCase()
  ));
  const showClaim = noticeChainReady && claimCalloutVisible(registrationStatus, hasSpendable);

  // The provider already sums active notes per network and token, separately
  // from deposits awaiting approval. Reuse those valuations without counting a holding twice.
  const needsRegistration = (pool: MyPool) => showClaim && pool.chainId === activeChainId && Number(pool.balanceTokenExact) > 0;
  const registrationPools = fundedPools.filter(needsRegistration);
  const balancePools = showClaim ? fundedPools.filter(pool => !needsRegistration(pool)) : fundedPools;
  const visiblePools = !isSui && !isStellar ? largestHoldings(balancePools, 5) : balancePools;
  function pendingRow(pool: MyPool, kind: 'registration' | 'approval') {
    const { balanceText, balanceUsdText, pendingText, pendingUsdText } = holdingFigures(pool);
    return { id: pool.id, symbol: pool.name, name: poolDisplayLabel(pool.name, pool.chainId), chainId: pool.chainId,
      chain: getChainConfig(pool.chainId)?.displayName ?? String(pool.chainId),
      quantity: kind === 'registration' ? balanceText : pendingText, usd: kind === 'registration' ? balanceUsdText : pendingUsdText,
      onPress: () => router.push(getPoolRoute(pool.name, pool.chainId)) };
  }

  // A SECOND, different question: do I hold value that is only reachable through
  // a receipt link?
  //
  // The callout above asks whether the WALLET is unregistered. That is not the
  // same thing, and Pat hit the gap on 2026-09-01: he imported a transfer receipt
  // device-only, was already registered, and My balances showed the money with no
  // way to act on it and nothing saying it was link-only. Close that tab without
  // the link and the balance is unreachable, silently.
  //
  // Note these notes ARE on-chain. The sender's transact created them. What they
  // are not is self-discoverable, which is what anchoring fixes, so the test
  // cannot be "is the commitment on-chain" (it is) and cannot be "did discovery
  // find it" (a stored note and a not-yet-run scan look identical). The flag is
  // recorded when the device-only path is taken and cleared only on a positively
  // confirmed anchor (services/unanchored-notes-store.ts).
  const unanchoredCommitments = readUnanchoredCommitments(sessionAddress, sessionChainId);
  const unanchoredNotes = unanchoredCommitments.size === 0 ? [] : notes.filter((n) => {
    if (String(n.status).toUpperCase() !== 'ACTIVE') return false;
    return unanchoredCommitments.has(String(n.commitment ?? '').toLowerCase());
  });
  // Both callouts can be true at once, and then they are two boxes whose
  // buttons go to the SAME place: an unregistered wallet holding a link-only
  // note needs registering AND anchoring, and the Claim flow already does both
  // (Pat, 2026-09-01, on the keystoreless run). So only one is ever shown. The
  // registration callout wins because it names the blocking condition, and it
  // absorbs the tab-only risk into its copy rather than dropping it, since that
  // risk is the data-loss warning and is the more urgent of the two facts.
  const unanchoredWhileUnregistered = showClaim && unanchoredNotes.length > 0;
  const showUnanchored = noticeChainReady && unanchoredNotes.length > 0 && !showClaim;
  // Plain console so the e2e harness and CI logs can explain a missing callout.
  useEffect(() => {
    console.debug('[Claim] callout inputs', { keysReady, registrationStatus, hasSpendable, notes: notes.length, showClaim });
  }, [keysReady, registrationStatus, hasSpendable, notes.length, showClaim]);

  // Retain a same-account figure through discovery. Only a settled session can establish zero.
  const settledEmpty = !syncingNow && !!sessionAddress;
  const shownFigure = currentFigure ?? (settledEmpty ? stats.acceptedFundsValue : retainedFigure);
  const sessionExpected = isInitializing || sessionResuming || keysReady || isInitialized;
  const figuresPending = !sessionLocked && ((!shownFigure && syncingNow && sessionExpected) || shownFigure === LOADING_FIGURE);
  const showFigure = Boolean(shownFigure && shownFigure !== '—' && shownFigure !== LOADING_FIGURE);

  const router = useRouter();
  const startShielding = useStartShielding();
  const [hideSmall, setHideSmall] = useState(false);
  // Nothing in the pools, settled: show how they work and the first shield.
  const identityIncompatible = !isSui && !isStellar && activeChainId === sessionChainId && !isInitializing && !sessionResuming && keysReady && keystoreIdentityStatus === 'incompatible';
  const noHoldings = pools.length === 0 && !holdingsLoading && !figuresPending && !identityIncompatible && !sessionLocked;
  const nativeSymbol = getChainConfig(activeChainId)?.nativeCurrency?.symbol;

  // Each holding's figures once, for the table, the yield total and the split.
  const holdingRows = visiblePools.map(pool => {
    const { balanceText, balanceUsdText, underlyingPrice } = holdingFigures(pool);
    const earnedRow = isShareSymbol(pool.name) ? yieldEarnedRow(
      yieldEarned.get(yieldEarnedKey(pool.chainId, pool.tokenAddress)),
      displayTokenSymbol(pool.name), Number(pool.balanceTokenExact) > 0 || Number(pool.pendingTokenExact) > 0,
    ) : undefined;
    const earned = earnedRow && !(sessionLocked && earnedRow.state !== 'ok') ? {
      quantity: earnedRow.state === 'ok' ? earnedRow.display.text : earnedRow.state === 'loading' ? '…' : '—',
      value: earnedRow.state === 'ok' && (underlyingPrice > 0 || (earnedRow.display.amount === 0 && !earnedRow.display.lowerBound)) ? cardYieldEarned(earnedRow, underlyingPrice) : earnedRow.state === 'loading' || (earnedRow.state === 'ok' && data.pricesLoading) ? '…' : '—',
    } : undefined;
    const earnedUsd = earnedRow?.state === 'ok' && underlyingPrice > 0 ? earnedRow.display.amount * underlyingPrice : 0;
    return { pool, balanceText, balanceUsdText, earned, earnedUsd, usd: Number.isFinite(pool.balanceUsd) ? pool.balanceUsd! : 0 };
  });
  const smallRows = holdingRows.filter(row => row.usd < 10).length;
  const tableRows = hideSmall && smallRows < holdingRows.length ? holdingRows.filter(row => row.usd >= 10) : holdingRows;
  const yieldUsd = holdingRows.reduce((sum, row) => sum + row.earnedUsd, 0);
  // Same asset on two chains is one slice of the split.
  const allocation = Object.values(holdingRows.reduce<Record<string, { key: string; label: string; symbol: string; usd: number }>>((parts, row) => {
    const label = displayTokenSymbol(row.pool.name);
    parts[label] = { key: label, label, symbol: label, usd: (parts[label]?.usd ?? 0) + row.usd };
    return parts;
  }, {})).sort((a, b) => b.usd - a.usd);

  // Routes to the ROW's own chain: with multichain balances a Citrea row used
  // to open the ACTIVE chain's page for that symbol (kimi review, finding 8).
  const getPoolRoute = useCallback(
    (poolName: string, chainId: number) =>
      getPoolPath(poolName, chainId) as Href,
    [],
  );

  return (
    <View ref={cardRef} onLayout={measureCard} testID="my-privacy-pools-card" className="gap-[14px] overflow-visible z-[100]">
      {!isSui && !isStellar && activeChainId === sessionChainId && !isInitializing && !sessionResuming && keysReady && keystoreIdentityStatus === 'incompatible' ? (
        <AccountUnlockNotice network={getChainConfig(sessionChainId)?.displayName ?? 'this network'} />
      ) : null}
      <FinishSetupBanner />
      {sessionLocked && <UnlockBanner retry={keyInitFailed} onPress={() => keyInitFailed ? retryKeyInit() : openSeedDerivationModal()} />}
      {showUnanchored && (
        <View
          testID="unanchored-callout"
          className="flex-row items-center gap-[8px] rounded-inner border border-border-light bg-warning-bg px-[12px] py-[10px]"
        >
          {/* nw-keep(data-color): warning glyph color is a theme token into the AppIcon sink (no className path) */}
          <AppIcon name="alert-circle" size={14} color={colors.warning} />
          <Text className="flex-1 font-pp-regular text-[12px] text-text">
            {unanchoredNotes.length === 1
              ? 'One payment is saved in this tab only. Add it on-chain to keep it.'
              : `${unanchoredNotes.length} payments are saved in this tab only. Add them on-chain to keep them.`}
          </Text>
          <Pressable
            className={COMPACT_INK_BUTTON}
            accessibilityRole="button"
            disabled={anchorBusy}
            onPress={() => { void importOnChain(unanchoredNotes as never, { expectedChainId: sessionChainId }); }}
          >
            <Text className="font-pp-semi-bold text-[12px] text-button-primary-text">
              {anchorBusy ? 'Adding…' : 'Add on-chain'}
            </Text>
          </Pressable>
        </View>
      )}
      {showUnanchored && anchorError ? (
        <Text className="font-pp-regular text-[11px] leading-[16px] text-warning">{anchorError}</Text>
      ) : null}
      <View testID="private-balance-card" style={/* nw-keep(forwarded-style-contract): Override the shared card surface for embedded content or unclipped menus. */ CARD_SHADOW[colorScheme]} className={`rounded-card border border-border bg-card-background ${myPoolsCardInset(width)} pt-[20px] pb-[16px]`}>
        <View className={`${metricStackGap} pb-[16px]`}>
          <View className="flex-row flex-wrap items-center justify-between gap-[12px]">
            <CardHeading icon="shield-check" accent title="My private balance" subtitle="Zero-knowledge shielded assets" />
            <View className="flex-row flex-wrap items-center justify-end gap-[8px]">
              {!isSui && !isStellar && <ArrowAction label="View portfolio" onPress={() => router.push('/portfolio')} />}
            </View>
          </View>
          {figuresPending ? (
            <BalanceTotalSkeleton />
          ) : showFigure && (
            <View className="flex-row flex-wrap items-center gap-x-[16px] gap-y-[6px]">
              <Text testID="private-balance-total" numberOfLines={1} className="font-pp-sans-semi-bold text-[30px] leading-[38px] min-[640px]:text-[36px] min-[640px]:leading-[44px] tracking-[-1px] text-text">
                {shownFigure}
              </Text>
              {yieldUsd >= 0.01 && <View testID="private-balance-yield" className="flex-row items-center gap-[6px] rounded-control border border-accent bg-accent-soft px-[10px] py-[3px]">
                {/* nw-keep(data-color): icon color is a theme token into the AppIcon sink (no className path) */}
                <AppIcon name="trending-up" size={14} color={colors.accent} />
                <Text className="font-pp-sans-medium text-[13px] leading-[18px] text-accent">+{formatUsd(yieldUsd)} yield</Text>
              </View>}
              {!sessionLocked && syncingLatched && sessionExpected ? (
                <View className="flex-row items-center gap-[8px]">
                  <ProgressIndicator color={colors.textSecondary} />
                  <Text className="font-pp-sans-medium text-[13px] leading-[18px] text-text-secondary">Syncing</Text>
                </View>
              ) : null}
              {holdingRows.length > 0 && <View className="ml-auto items-end">
                <Text className="font-pp-sans text-[12px] leading-[16px] text-text-secondary">Shielded pools</Text>
                <Text className="font-pp-sans-semi-bold text-[14px] leading-[20px] text-text">{holdingRows.length} {holdingRows.length === 1 ? 'asset' : 'assets'}</Text>
              </View>}
            </View>
          )}
          {showFigure && <MyPoolsAllocation parts={allocation} hideSmall={hideSmall} onToggleSmall={() => setHideSmall(value => !value)}
            canHideSmall={smallRows > 0 && smallRows < holdingRows.length} />}
          {noHoldings && !sessionLocked && (
            <View className="flex-row pt-[4px]">
              <PrimaryAction icon="shield" testID="shield-first" onPress={startShielding}
                label={nativeSymbol ? `Shield your first ${displayTokenSymbol(nativeSymbol)}` : 'Start shielding'} />
            </View>
          )}
        </View>
        {noHoldings && <PrivacyPoolsSteps compact={width < 640} />}

      <View ref={ledgerRef} onLayout={measureLedger} className="w-full">
      {/* Shared asset rows; the summary uses spacing rather than separators. */}
      <Card noPadding className="grow overflow-visible z-[1]" style={/* nw-keep(forwarded-style-contract): Override the shared card surface for embedded content or unclipped menus. */ { borderWidth: 0, borderRadius: 0, backgroundColor: 'transparent', boxShadow: 'none' }}>
        {/* No column header — the mock is a clean asset list (dot · symbol,
            amount, USD), not a table. Labels lived above BALANCE/PENDING; the
            values read for themselves now. */}

        {/* Empty state — wallet not connected, or connected but no
            deposits / pending notes yet. Text only: the action bar that used to
            follow it is gone (see below), so the next step comes from the
            shield widget / bottom bar rather than from inside this card. */}
        {pools.length === 0 && !sessionLocked && (holdingsLoading || identityIncompatible) && (
          <View className="min-h-[48px] justify-center">
            {holdingsLoading ? (
              <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading private assets"><AssetRowSkeleton /></View>
            ) : <Text className="py-[8px] font-pp-regular text-[13px] text-center text-text-secondary">
              Use your original unlock to see this account’s assets.
            </Text>}
          </View>
        )}

        {tableRows.length > 0 && <MyPoolsBalanceTable header={!stackBalanceMetrics}>
          {tableRows.map(({ pool, balanceText, balanceUsdText, earned }) =>
            <MyPoolsBalanceRow key={pool.id} symbol={pool.name} name={poolDisplayLabel(pool.name, pool.chainId)} chainId={pool.chainId}
              chain={getChainConfig(pool.chainId)?.displayName ?? String(pool.chainId)}
              amount={balanceText} usd={balanceUsdText} stackMetrics={stackBalanceMetrics}
              testID={`my-pool-row-${pool.id}`} onPress={() => router.push(getPoolRoute(pool.name, pool.chainId))}
              apy={isShareSymbol(pool.name) ? <MyPoolsAssetYield chainId={pool.chainId} tokenAddress={pool.tokenAddress} /> : null}
              earned={earned} />)}
        </MyPoolsBalanceTable>}
        <PendingHoldings testID="balance-pending-summary" dense
          rows={pendingPools.map(pool => pendingRow(pool, 'approval'))}
          registrationRows={registrationPools.map(pool => pendingRow(pool, 'registration'))}
          headerAction={showClaim && <InlineAction compact panelLabel testID="claim-callout"
            onPress={() => openKeystoreRegistrationModal(REGISTER_TO_SPEND_OPTIONS)}>
            {REGISTER_TO_SPEND_OPTIONS.primaryLabel}
          </InlineAction>}>
          {unanchoredWhileUnregistered && <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary">
            Funds received, saved in this tab only. Register to keep and spend them.
          </Text>}
        </PendingHoldings>
      </Card>
      {!isSui && !isStellar && keysReady && sessionAddress && fundedPools.length > 0 && <View className="mt-[8px] flex-row flex-wrap items-center justify-end gap-[8px]">
        <ConsolidationAction pools={fundedPools.filter(pool => supportedEvmChainIds.includes(pool.chainId))}
          activeChainId={activeChainId} activeNotes={notes} owner={sessionAddress} onPress={openConsolidation} />
      </View>}
      </View>
      </View>

    </View>
  );
}

function BalanceTotalSkeleton() {
  return <View className="h-[38px] min-[640px]:h-[44px] justify-center">
    <Skeleton width={144} height={28} accessibilityLabel="Private balance loading" />
  </View>;
}

function AssetRowSkeleton() {
  return <View aria-hidden importantForAccessibility="no-hide-descendants" className="flex-row items-center gap-[12px] py-[8px]">
    <View aria-hidden className="h-[32px] w-[32px] shrink-0" />
    <View className="flex-1 gap-[8px]"><Skeleton width={56} height={12} /><Skeleton width={44} height={8} /></View>
    <View className="items-end gap-[8px]"><Skeleton width={80} height={12} /><Skeleton width={48} height={8} /></View>
  </View>;
}

/** Stop at the first fee-eligible asset. All eligibility reads are local. */
function ConsolidationAction({ pools, ...context }: {
  pools: MyPool[]; activeChainId: number; activeNotes: Note[]; owner: string; onPress: () => void;
}) {
  const pool = pools[0];
  const chainId = pool?.chainId ?? context.activeChainId;
  const feeFor = useTransferFeeEstimate(chainId);
  const { activeChainId, activeNotes, owner } = context;
  const owned = useMemo(() => consolidatableNotesOn(chainId, activeChainId, activeNotes, owner), [chainId, activeChainId, activeNotes, owner]);
  if (!pool) return null;
  if (bestConsolidation(owned, pool.tokenAddress, feeFor(pool.tokenAddress))) {
    return <Pressable accessibilityRole="button" className={NEUTRAL_CONTROL_FACE} onPress={context.onPress} testID="consolidate-notes">
      <Text className={`${ACTION_CARD_LABEL_TYPE} text-text`}>Consolidate notes</Text>
    </Pressable>;
  }
  return pools.length > 1 ? <ConsolidationAction pools={pools.slice(1)} {...context} /> : null;
}
