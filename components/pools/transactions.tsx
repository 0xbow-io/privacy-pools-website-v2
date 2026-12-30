import { LedgerMessage } from '@/components/ui/account-empty-row';
import { FilterIndicator } from '@/components/ui/selector-trigger';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { COMPACT_INK_BUTTON } from '@/components/ui/action-card-styles';
import { useTabSummary } from '@/hooks/use-tab-summary';
import { SupportingText, transactionValueType } from '@/components/ui/typography';
import { AssetValue, LedgerAmount, LedgerSwapPair } from '@/components/ui/asset-ledger';
import { REGISTER_TO_SPEND_OPTIONS, useKeystoreRegistrationModal } from '@/components/keystore-registration-modal-provider';
import { DialogButton } from '@/components/ui/dialog-button';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { useActivityPending } from '@/hooks/use-activity-pending';
import { ActionTabButton, CardSignInButton, SegmentedTabGroup } from '@/components/ui/action-controls';
import { NavigationAction } from '@/components/ui/navigation-action';
import { PageControls } from '@/components/ui/page-controls';
import { MenuSurface } from '@/components/ui/menu-controls';
import { ClearFiltersButton } from '@/components/ui/clear-filters-button';
import { AppIcon } from '@/components/ui/app-icon';
import { MY_POOLS_PAGE_SIZE, transactionPage } from '@/services/my-pools-pagination';
import { LedgerFilterButton } from '@/components/ui/ledger-header';
import { MY_POOLS_SUMMARY_WIDTH } from '@/services/my-pools-layout';
import { PoolAssetLink } from './pool-asset-link';
import { EmptyTransactionHeader, myPoolsCardPadding, MyPoolsSwapAmounts, MyPoolsColumnFilters, MyPoolsTransactionRow } from '@/components/pools/my-pools-card-layout';
import { cardAmount, myPoolsTransactionTitle, receiptClaimAvailable, transactionFundsStatus, transactionLedgerStatus, transactionParty, transactionPrivacyRoute } from '@/services/my-pools-display';
import { formatUnits } from 'viem';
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
import { useBalanceDisplay } from '@/hooks/use-balance-display';
import React, { useState, useEffect, useCallback, useMemo, useRef, useId } from 'react';
import { WEB_FIXED_POSITION } from '@/components/ui/web-style-shims';
import { View, Text, Pressable, Platform, Linking, Alert, useWindowDimensions } from 'react-native';
import { useLayoutWidth } from '@/components/home/explore-panel-context';
import { formatShortDate, formatShortTime } from '@/services/display-date';
import type { ViewStyle } from 'react-native';
import { HoverHint } from '@/components/ui/hover-hint';
import { useIsFocused, useRouter } from 'expo-router';

// Web-only style: position 'fixed' is valid in react-native-web but not in RN types.
import Svg, { Path } from 'react-native-svg';
import { Skeleton } from '@/components/ui/skeleton';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useWalletUnlockGate } from '@/hooks/use-wallet-unlock-gate';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { findStellarSentClaim } from '@/services/stellar/stellar-account';
import { findBySpelling, stellarClaimDisclosures } from '@/services/stellar/stellar-audit';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';
import { Card, CardTitle, CardCount, LedgerHeadingRow, CARD_TOOLBAR_ROW, CARD_TOOLBAR_GAP } from '@/components/ui/card';
import { TransactionStatusMark } from './transaction-status-mark';
import { AddressWithExplorer, CopyIconButton } from '@/components/ui/copy-address';
import { BlockchainFilter, type ChainFilterOption } from '@/components/pools/blockchain-filter';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { useDrawerHost, launchFromDrawer } from '@/components/home/drawer-host';
import { getUiParam, pushUiParamEntry, retireUiParamEntry, rebaseUiParamEntry, subscribeUiUrl } from '@/components/ui-url-events';
import { usePools, type Transaction } from '@/components/pools-provider';
import { useRagequitModal } from '@/components/ragequit-modal-provider';
import { stellarIncomingActions } from '@/services/stellar-activity';
import { useOpenWithdrawModal } from '@/components/withdraw-modal-provider';
import { useAccountRecoveryModal } from '@/components/account-recovery-modal-provider';
import { useNotes } from '@/hooks/use-notes';
import { registerDebugSnapshot } from '@/services/debug-snapshots';
import { exitableNotes } from '@/services/exit-eligibility';
import { FUNDS_REASON_COPY, STATUS_FILTER_HINTS, STATUS_FILTER_OPTIONS, isLiveNoteStatus, matchesStatusFilter } from '@/services/funds-state';
import { fullySpentDepositTxHashesByChain, type SpendableNoteLike } from '@/services/fully-spent';
import { rowTypeLabel } from '@/services/row-type-label';
import { swapRouteLabel, withPublicSwapRows } from '@/services/swap-route-evidence';
import { AMOUNT_SORTS, sortByAmount, type AmountSort, assetFilterOptions, matchesAssetFilter, multiFilterGroup, phoneFilterColumns, type FilterColumn } from '@/services/ledger-filters';
import { anyLeg, debugSafeRow, fundedBySwap, hexKey, isSwapRow, rowLegs, swapLegTexts, swapOutputDepositView, viaSwapRoute, type RowLeg, type SwapLeg } from '@/services/swap-rows';
import { lifiScanUrl } from '@/services/lifi-scan';
import { showMoreLabel } from '@/services/explore-pools';
import { findWithdrawRecipient, readAllWithdrawRecipients } from '@/services/withdraw-recipients-store';
import { findWithdrawRecipientIn } from '@/services/withdraw-recipients-core';
import { createRecordedTransferPayeeLookup, recordedTransferPayee } from '@/services/transfer-payee';
import { getExplorerTxUrl, getExplorerAddressUrl, getExplorerName, getChainConfig, isTestnetChain, STELLAR_TESTNET_ID, SUI_TESTNET_ID } from '@/config/chains';
import { useMyTransactionOwnership } from '@/hooks/use-my-transaction-ownership';
import { useSdkContext } from '@/components/sdk-provider';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useSessionChainId } from '@/hooks/use-session-chain-id';
import { pendingRowActionStep, type PendingRowAction } from '@/services/row-chain-action';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { tokenAmountLabel, displayTokenSymbol, isShareSymbol} from '@/services/share-display';
import { stableRowKeys } from '@/services/row-keys';
import { shareNumberAsUnderlying, underlyingPriceFor } from '@/services/share-rates';
import { formatUsd, formatUsdPrecise } from '@/services/format-fiat';
import { useShareRates } from '@/hooks/use-share-rates';
import { TransactionRowMenu, type TransactionRowMenuItem } from '@/components/pools/transaction-row-menu';
import { ExplorerPrivacyHint, explorerPrivacyText } from '@/components/ui/explorer-privacy-hint';
import { claimedNetAmount, classifyTransfer, computeUserTransferAmount, mergeMyTransactions, withLineageTransfers } from '@/services/transfer-direction';
import { findPaidRequest } from '@/services/paid-requests-store';
import { priceFromMap } from '@/services/price-map-merge';
import { compactPhoneLayout, phoneTransactionRows } from '@/services/header-nav';
import { findWithdrawFee } from '@/services/withdraw-fees-store';
import { relayerFeeFor, relayerFeeUsdNote } from '@/services/relayer-fee-row';
import { formatFeeUnits } from '@/services/relay-fee-split';
import { detailAmountDigits, isStablecoin, LOADING_FIGURE } from '@/services/token-format';
import { FigureText } from '@/components/ui/share-figure';
import { encodePaymentReceiptPayloadForUrl, type PaymentReceiptPayload } from '@/services/payment-request-codec';
import { PAY_URL_BASE } from '@/config/env';
import { SUPPORT_TELEGRAM_URL } from '@/config/support';
import { buildSentTxHashSet, findSentTransfer } from '@/services/sent-transfers-store';
import { createProvisionalPayeeLookup, findSentAuditsForRow } from '@/services/audit-store';
import { buildRecoveredClaimUrl, buildSentReceiptUrl } from '@/services/note-receipt';
import { recoverBlindDepositClaims } from '@/services/blind-deposit-recovery';
import { findSealedClaimsForTx } from '@/services/swap-send-claim-store';
import { claimRecoveryOutcome, claimsFromLoadedCiphertexts, openSwapSendClaim, SWAP_SEND_NO_CLAIM_IN_TX } from '@/services/swap-send-claim';
import { decryptBlindDepositBackup, type BackupCryptoLike } from '@/services/blind-deposit-backup';
import { noteCiphertextsFor } from '@/services/note-ciphertexts';
import { recordOutgoingDeposit } from '@/services/outgoing-deposits-store';
import { useToast } from '@/components/toast-provider';
import { buildOwnedNoteKey, buildSentPaymentKey, buildOriginProofForTarget, canProveOrigin } from '@/services/audit-receipt';
import { useAuditExport } from '@/components/audit-export-modal-provider';
import { useOriginProof } from '@/components/origin-proof-modal-provider';
import { getTokenMetadata, formatTokenBalance } from '@/config/tokens';
import { consolidationHeadline, incompleteActionHint, isFeeAmountRow } from '@/services/self-transfer-row';

// Same base the payment-request modal uses for its share links: the brand
// domain when configured, else this session's own origin.
const networkDisplayName = (chainId: number) => getChainConfig(chainId)?.displayName;

function receiptLinkBase(): string {
  if (PAY_URL_BASE) return PAY_URL_BASE;
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  return '';
}

/** Where a Transfer's amount goes while my spends on its chain are still being
 *  classified: the row may yet be mine, so it is not "Private" yet. */
const TRANSFER_RESOLVING_COPY = LOADING_FIGURE;

// nw-keep(svg-or-canvas): every fill/stroke below is SVG artwork — brand/status
// literals and the caller `color` prop feed the react-native-svg paths (no className path).
/**
 * Exact wei behind a row whose amount is the relayer fee (isFeeAmountRow),
 * for formatFeeUnits.
 *
 * `rawAmount` is the string the row was built from; `tokenAmount` is already a
 * lossy float, so re-deriving wei from it would reintroduce the rounding this
 * row exists to avoid. Falls back to 0n rather than throwing: a malformed
 * amount must not blank the whole transactions table.
 */
/** An exact on-chain figure in the detail's number style (detailAmountDigits). */


function feeRowWei(tx: { rawAmount?: string }): bigint {
  return rawWei(tx.rawAmount);
}

function rawWei(raw: string | undefined): bigint {
  try {
    return BigInt(raw ?? '0');
  } catch {
    return 0n;
  }
}

function RagequitIcon({ color = '#BA6B5D' }: { color?: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" fill="none">
      <Path d="M10 2H13V14H10M6 5L3 8L6 11M3 8H11" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/**
 * Token icon with the network it lives on badged onto its bottom-right corner.
 *
 * This is what lets the dedicated Chain column go away: the chain is a property
 * of the asset, so it rides the asset's icon instead of spending a whole column
 * on a word. The badge carries a card-coloured ring so it stays legible against
 * the token art underneath it.
 */
function AssetChainMark({ asset, chain, chainId, size = 22 }: { asset: string; chain: string; chainId?: number; size?: number }) {
  const testnet = chainId !== undefined && isTestnetChain(chainId);
  return (
    <View
      className="relative shrink-0"
      // nw-keep(measured-or-inset): mark size is a prop so the dense list and the table can share one component
      style={{ width: size, height: size }}
      accessibilityLabel={`${displayTokenSymbol(asset)} on ${chain}${testnet ? ' (testnet)' : ''}`}
    >
      <TokenNetworkIcon symbol={asset} size={size} chainId={chainId} />
    </View>
  );
}

/**
 * A deposit is "fully spent" once its lineage holds no live value —
 * the original was withdrawn, ragequit, or otherwise consumed and
 * the SDK's 0-value change note is the only thing left. Returns the
 * set of root deposit txHashes (lowercase) that are in this state.
 *
 * Decided by the lineages each tx STARTED (services/fully-spent.ts): a
 * reshield tx holds the source side's change next to the new deposit's note,
 * and only the new deposit's lineage speaks for that row (Mike, 2026-09-24).
 */
export function computeFullySpentDepositTxs(notesByChain: ReadonlyMap<number, readonly unknown[]>): Map<number, Set<string>> {
  return fullySpentDepositTxHashesByChain(notesByChain as ReadonlyMap<number, readonly SpendableNoteLike[]>, isLiveNoteStatus);
}

/**
 * Decimals for a transfer row's raw amount. A Stellar note's tokenId is a
 * Soroban contract id the EVM token registry does not know, so its 18-decimal
 * fallback printed 2 XLM as "<0.00001". Stellar pools hold the native asset.
 */
function transferRowDecimals(tx: Pick<Transaction, 'tokenAddress' | 'chainId'>): number {
  const chain = getChainConfig(tx.chainId);
  if (chain?.chainType === 'stellar') return chain.nativeCurrency.decimals;
  return getTokenMetadata(tx.tokenAddress, tx.chainId).decimals ?? 18;
}

export function isDepositFullySpentByTxHash(tx: Pick<Transaction, 'type' | 'txHash' | 'chainId'>, fullySpentTxs: ReadonlyMap<number, Set<string>>): boolean {
  if (tx.type !== 'Deposit') return false;
  if (!tx.txHash) return false;
  return fullySpentTxs.get(tx.chainId)?.has(tx.txHash.toLowerCase()) ?? false;
}

// Detail rows in the activity-card idiom: muted label left, emphasised
// value right. A transaction is a link out to its
// explorer (the arrow says it leaves the app); an address is something people
// paste, so it carries the copy control instead of a link.
function DetailRow({ label, value, mono, href, explorerName, copy, singleLine, wrap }: { label: string; value: string; mono?: boolean; href?: string; explorerName?: string; copy?: boolean; singleLine?: boolean; wrap?: boolean }) {
  const { colorScheme } = useTheme();
  const display = singleLine && value.length > 20 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value;
  const valueClass = `min-w-0 shrink text-right ${transactionValueType} ${mono ? 'tabular-nums' : ''}`;
  return (
    <View className={`flex-row justify-between gap-[14px] py-[5px] ${wrap ? 'items-baseline' : 'items-center'}`}>
      <SupportingText muted className="shrink-0">{label}</SupportingText>
      {href ? (
        <View className="min-w-0 shrink flex-row items-center justify-end gap-[6px]">
        {explorerName ? <ExplorerPrivacyHint explorerName={explorerName} size={12} /> : null}
        <Text
          accessibilityRole="link"
          onPress={() => { void Linking.openURL(href); }}
          className={valueClass}
          numberOfLines={1}
        >
          {display}
          {/* The arrow is decoration: the SVG stays out of the link's
              accessible name, which is the
              hash and nothing else. */}
          <Text aria-hidden>
            {' '}
            {/* nw-keep(data-color): icon color is a theme token into the vector-icon sink */}
            <AppIcon name="external-link" size={12} color={Colors[colorScheme].textMuted} />
          </Text>
        </Text>
        </View>
      ) : copy ? (
        <Text className={valueClass} numberOfLines={1}>
          {display}
          <CopyIconButton value={value} label={label} leading=" " />
        </Text>
      ) : (
        <Text
          className={valueClass}
          selectable
          numberOfLines={wrap ? undefined : singleLine ? 1 : 2}
          ellipsizeMode={singleLine ? 'middle' : 'tail'}
        >
          <FigureText text={value} />
        </Text>
      )}
    </View>
  );
}

function DetailLeg({ leg, caption, amount, usd, walletLeg, beforeNavigate }: { leg: RowLeg & { chain: string }; caption: string; amount: string; usd: string; walletLeg: boolean; beforeNavigate: () => void }) {
  return <View className="min-w-0 gap-[4px]">
    <Text className="font-pp-sans-semi-bold text-[13px] leading-[18px] text-text">{caption}</Text>
    <View className="min-w-0 flex-row items-center gap-[10px]">
      <PoolAssetLink asset={leg.asset} chainId={leg.chainId} walletTokenAddress={walletLeg ? leg.tokenAddress : undefined} beforeNavigate={beforeNavigate}>
        <AssetChainMark asset={leg.asset} chain={leg.chain} chainId={leg.chainId} size={48} />
      </PoolAssetLink>
      <AssetValue align="left" quantity={amount} value={usd} />
    </View>
  </View>;
}

export function TransactionDetailModal({ tx, onClose, onCloseForAction, actions, scope = 'mine' }: {
  scope?: 'mine' | 'all';
  tx: Transaction;
  onClose: () => void;
  /** Close before an action runs: drops the URL entry synchronously (see ui-entry-retire). */
  onCloseForAction?: () => void;
  /**
   * DEV-553: on phone web the row has no menu, so its actions (Withdraw, Exit,
   * Export note, explorer, links) are listed here. Omitted elsewhere.
   */
  actions?: TransactionRowMenuItem[];
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];


  // Web: Escape closes the detail modal. Capture phase + stopPropagation so
  // the hosting activity drawer's own Escape listener (bubble phase) doesn't
  // also fire and close the drawer underneath in the same keypress.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);
  const date = new Date(tx.timestamp);
  const fullDate = date.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'medium' });

  // Decode Transfer direction from owned notes for the detail header.
  // Falls back to plain "Transfer" when the user has no relevant notes.
  // The SESSION chain's notes, deliberately: another chain's notes include the
  // change of an own send there, and without a reconstructed spend that change
  // reads as "Transfer In" for the change amount, which is worse than
  // "Private". Other chains' own spends get their amount from the lineage row
  // (pools-provider reconstructs from every chain's notes).
  const { notes } = useNotes();
  const { data: poolsData } = usePools();
  // The detail header speaks the same units as the row that opened it.
  const { rateFor: rateForDetail } = useShareRates();
  const balanceDisplay = useBalanceDisplay(tx.chainId);
  const exactUnitsLabel = (wei: bigint, decimals: number, symbol: string) => isShareSymbol(symbol)
    ? balanceDisplay(formatUnits(wei, decimals), symbol, tx.chainId, tx.tokenAddress).text
    : tokenAmountLabel(detailAmountDigits(formatFeeUnits(wei, decimals), displayTokenSymbol(symbol)), symbol);
  const detailRate = isShareSymbol(tx.asset) ? rateForDetail(tx.chainId, tx.tokenAddress) : undefined;
  const detailPrice = detailRate ? underlyingPriceFor(detailRate, poolsData.priceMap) : 0;
  // Same rule as the feed row (services/share-display.ts): the underlying's
  // name always, exact with the rate, approximate without it.
  const detailAmount = (n: number): string => balanceDisplay(n, tx.asset, tx.chainId, tx.tokenAddress).text;
  // A share's dollar figure waits for its rate (the shimmer), never a count
  // priced as if it were the coin (DEV-621).
  const detailUsd = (n: number, fallback: number): string => (detailRate
    ? (detailPrice > 0 ? `≈ ${formatUsd(shareNumberAsUnderlying(n, detailRate) * detailPrice)}` : '')
    : isShareSymbol(tx.asset) ? LOADING_FIGURE : `≈ ${formatUsd(fallback)}`);
  const sentTxHashes = useMemo(() => buildSentTxHashSet(), []);
  const sentRecord = tx.type === 'Transfer' ? findSentTransfer(tx.txHash) : null;
  // Same two stores as the list row: a payment-request payment is stamped in
  // paid-requests, not sent-transfers, and the row builder mirrors both onto
  // fullAddress. Without this the detail panel said "Private" about a payee the
  // user themselves had chosen.
  const recordedTransferPayeeForRow = scope === 'mine' && tx.type === 'Transfer' ? recordedTransferPayee(tx.txHash) : null;
  // Prefer an explicit direction set on lineage-synthesized rows (#215); fall
  // back to the sender-stamp/notes heuristic for real event rows. Audit logic
  // is unchanged — this only resolves in/out.
  // A paid payment request is stamped in paid-requests, NOT sent-transfers, so
  // the note heuristic sees only the payer's own change note and calls it "in".
  // A paid-request record exists only when THIS device paid it, so it is exact
  // evidence of an outgoing spend and outranks the heuristic.
  const direction = tx.type === 'Transfer'
    ? (tx.direction ?? (findPaidRequest(tx.txHash) ? 'out' : classifyTransfer(tx, notes, sentTxHashes, poolsData.anchorTxHashes)))
    : null;
  // Not yet known to be a stranger's while my spends on its chain are still
  // being classified (the list row's rule).
  const transferResolving = tx.type === 'Transfer' && !direction
    && poolsData.ownTransfersPendingChainIds.includes(tx.chainId);
  // Per-note state is read from the row's own chain's notes.
  const { isDepositMine: isDepositMineForDetail, isDepositAuthoredByMe, notesByChain, ownAddress } = useMyTransactionOwnership();
  const { keysReady, identityMode } = usePoolSession();
  const party = transactionParty(tx, direction, tx.type === 'Withdrawal' && scope === 'mine' ? findWithdrawRecipient(tx.txHash, tx.chainId) : recordedTransferPayeeForRow ?? (scope === 'mine' && keysReady && direction === 'out' && tx.type === 'Transfer'
    ? createProvisionalPayeeLookup()(tx.chainId, tx.tokenAddress, poolsData.transactOutputsByTx?.get(tx.txHash.toLowerCase())) : null), scope, ownAddress, poolsData.ownTransfersPendingChainIds.includes(tx.chainId), networkDisplayName);
  // Named as its list row is (services/row-type-label.ts).
  const displayType = rowTypeLabel({ ...tx, direction: direction ?? undefined, authored: isDepositAuthoredByMe(tx) });
  const feeAmountRow = isFeeAmountRow(tx);
  // A Swap row's output is a deposit of its own: fully spent once its lineage is.
  const swap = isSwapRow(tx) ? tx : null;
  const compactPair = useWindowDimensions().width < 480;
  const fullySpentTxs = useMemo(() => computeFullySpentDepositTxs(notesByChain), [notesByChain]);
  const isFullySpent = isDepositFullySpentByTxHash(swap ? swapOutputDepositView(swap) : tx, fullySpentTxs);



  // Notification and pool receipts can retain a snapshot. Authorize the CTA
  // from the current account's projection on this exact chain and row.
  const { openKeystoreRegistrationModal, isOpen: registrationOpen, status: registrationStatus } = useKeystoreRegistrationModal();
  const claimChain = swap?.swapOut.chainId ?? tx.chainId;
  const matchesReceipt = (row: Transaction) => row.id === tx.id && row.chainId === tx.chainId
    && row.txHash === tx.txHash && row.tokenAddress === tx.tokenAddress && row.type === tx.type;
  const liveRow = tx.fundsState
    ? poolsData.lineageRows.find(matchesReceipt) ?? poolsData.transactions.find(matchesReceipt)
    : undefined;
  const claimAvailable = receiptClaimAvailable(liveRow, direction, isFullySpent, !!liveRow && isDepositAuthoredByMe(liveRow))
    && registrationStatus !== 'registered' && claimChain === poolsData.defaultChainId;
  const canClaim = claimAvailable && keysReady && identityMode === 'wallet';
  const [dismissForRegistration, setDismissForRegistration] = useState(false);
  const openRegistration = () => {
    // On iOS a notification sheet can be underneath the receipt. Leave it
    // presented so registration has a stable presenter after dismissal.
    if (Platform.OS === 'ios') onClose();
    else (onCloseForAction ?? onClose)();
    if (canClaim) openKeystoreRegistrationModal({ ...REGISTER_TO_SPEND_OPTIONS, targetChainId: claimChain });
  };

  // For the user's own transfers, decode the actual amount from
  // local notes; for everyone else's the on-chain `tokenAmount`
  // is just the public relayer fee, which would mislead.
  let transferRaw = direction && direction !== 'self'
    ? computeUserTransferAmount(
        tx, notes, direction,
        // A paid request's amount lives in paid-requests, so without this the
        // event row shows a bare fee and no reconciled total.
        sentRecord?.rawAmount ?? findPaidRequest(tx.txHash)?.rawAmount ?? null,
      )
    : null;
  // Lineage-synthesized rows (#215) carry the exact amount on the row (the
  // recipient note value). Use it when the note-scan returns null — e.g. a
  // note pruned from local state that the reconstruction still knows about.
  if (transferRaw === null && direction && direction !== 'self' && tx.isLineageSynthetic) {
    try { transferRaw = BigInt(tx.rawAmount); } catch { transferRaw = null; }
  }
  // A claimed payment leads with what reached the balance, as its list row
  // does; the amount sent and the claim fee are rows below (DEV-621).
  const claimGrossRaw = direction === 'in' && tx.claimTxHash ? transferRaw : null;
  if (direction === 'in') transferRaw = claimedNetAmount(tx, transferRaw);
  let transferTokenAmount: number | null = null;
  let transferUsd: number | null = null;
  if (transferRaw !== null) {
    const decimals = transferRowDecimals(tx);
    transferTokenAmount = Number(transferRaw) / Math.pow(10, decimals);
    // The row's own chain's price: the bare keys belong to the active chain.
    const price = priceFromMap(poolsData.priceMap ?? {}, { chainId: tx.chainId, address: tx.tokenAddress, symbol: tx.asset }) ?? 0;
    transferUsd = price > 0 ? transferTokenAmount * price : null;
  }
  // The relayer fee: the one number that makes a user's own arithmetic work,
  // and the one the feed can never carry. A transfer's row amount EXCLUDES it
  // (the relayer charges on top of what the recipient gets); a withdrawal's row
  // amount INCLUDES it (the gross left the pool). Either way, summing rows and
  // comparing to the balance came out wrong, which is what users report as
  // "money missing" (Mike, 2026-08-26). We stamped the fee at send time in
  // services/withdraw-fees-store, so name it here and show the reconciled
  // total next to it.
  // A batch relay emits one Transacted log per item, so the feed holds several
  // Withdrawal rows under ONE tx hash while the stamp keeps a single aggregate
  // fee. Showing that aggregate against a per-item gross would understate every
  // item, so the fee belongs only on a row that represents the whole tx (the
  // collapsed lineage row in My Transactions).
  const isBatchItemRow = tx.type === 'Withdrawal' && !!tx.txHash && !tx.isLineageSynthetic
    && poolsData.transactions.filter((t) => (t.txHash || '').toLowerCase() === tx.txHash.toLowerCase()).length > 1;
  // The fee recorded for this operation (services/relayer-fee-row.ts): the
  // stamp written at submit time, or, without one (another device, cleared
  // storage), the withdrawnValue the chain carries for an outgoing transfer. A
  // claimed payment's fee is the claim tx's. A withdrawal folds its fee into
  // the gross on-chain, so only the stamp can split it out. No record, no row.
  const relayerFee = relayerFeeFor({
    type: tx.type,
    direction: direction ?? null,
    txHash: tx.txHash,
    claimTxHash: tx.claimTxHash,
    claimTxHashes: tx.claimTxHashes,
    relayFeeRaw: tx.relayFeeRaw,
    feeAmountRow,
    rawAmount: tx.rawAmount,
    isBatchItemRow,
    findFee: findWithdrawFee,
  });
  // What a fee was worth, beside it, as the review step prints it. The price
  // stamped when this device paid it (services/withdraw-fees-store, read from
  // the public price feed it already held) is the historical figure. Without
  // one there is no private way to learn a past price, so today's is shown and
  // says so.
  const feeUsdNote = (wei: bigint, decimals: number, stampedPrice: number | undefined): string =>
    relayerFeeUsdNote(Number(wei) / 10 ** decimals, {
      stamped: stampedPrice,
      now: priceFromMap(poolsData.priceMap ?? {}, { chainId: tx.chainId, address: tx.tokenAddress, symbol: tx.asset }),
      stablecoin: isStablecoin(displayTokenSymbol(tx.asset)),
    });
  let feeText: string | null = null;
  let reconciledLabel: string | null = null;
  let reconciledText: string | null = null;
  if (relayerFee) {
    try {
      const feeWei = relayerFee.wei;
      const decimals = getTokenMetadata(tx.tokenAddress, tx.chainId).decimals ?? 18;
      // Exact, not the 4-dp balance formatter: it renders a real 0.000540 fee
      // as "0.0005" and anything under 0.0001 as "<0.0001", which is useless
      // for the arithmetic these two rows exist to support. Kept in bigint all
      // the way so nothing is lost to floating point either.
      const exact = (v: bigint) => exactUnitsLabel(v, decimals, tx.asset);
      feeText = exact(feeWei) + feeUsdNote(feeWei, decimals, relayerFee.priceUsd);
      if (tx.type === 'Transfer' && direction !== 'in' && transferRaw !== null) {
        reconciledLabel = 'Total spent';
        reconciledText = exact(transferRaw + feeWei);
      } else if (tx.type === 'Withdrawal') {
        const gross = BigInt(tx.rawAmount);
        if (gross > feeWei) {
          // Not "You received": on a swap exit ("Receive as") this net is
          // what went INTO the swap, and the user received the output token.
          // "Net after fee" is exact for both shapes.
          reconciledLabel = 'Net after fee';
          reconciledText = exact(gross - feeWei);
        }
      }
    } catch {
      // A malformed stored fee must never break the detail panel.
      feeText = null;
      reconciledText = null;
    }
  }
  // A claimed payment link is a Transfer In row. What the claim cost in all
  // (relayer fee plus any gas top-up, and the registration when it rode
  // along) rides on the row itself and used to have a Fee row of its own
  // (DEV-450). Its relayer fee alone is the Relayer fee row above, when this
  // device recorded it (DEV-517).
  let claimFeeText: string | null = null;
  if (tx.claimCostRaw) {
    try {
      const cost = BigInt(tx.claimCostRaw);
      if (cost > 0n) {
        const decimals = getTokenMetadata(tx.tokenAddress, tx.chainId).decimals ?? 18;
        // The same figure as the Relayer fee row says nothing new.
        if (!(relayerFee && relayerFee.wei === cost)) {
          claimFeeText = exactUnitsLabel(cost, decimals, tx.asset) + feeUsdNote(cost, decimals, undefined);
        }
      }
    } catch {
      claimFeeText = null;
    }
  }

  // Rows whose amount is the relayer fee print it exactly; a consolidation
  // leads with its note counts and keeps the fee underneath.
  const rowDecimals = getTokenMetadata(tx.tokenAddress, tx.chainId).decimals ?? 18;
  const exactFeeText = feeAmountRow ? exactUnitsLabel(feeRowWei(tx), rowDecimals, tx.asset) : '';
  const consolidationText = consolidationHeadline(tx);
  const headerAmount = feeAmountRow
    ? consolidationText ?? exactFeeText
    : tx.type === 'Transfer' && transferTokenAmount !== null
    ? detailAmount(transferTokenAmount)
    : tx.type === 'Transfer'
      ? (transferResolving ? TRANSFER_RESOLVING_COPY : 'Private')
      : detailAmount(tx.tokenAmount);
  const headerUsd = consolidationText
    ? `Fee ${exactFeeText}`
    : feeAmountRow
      ? detailUsd(tx.tokenAmount, tx.usdValue)
    : tx.type === 'Transfer' && transferUsd !== null
    ? (transferTokenAmount !== null ? detailUsd(transferTokenAmount, transferUsd) : `≈ ${formatUsd(transferUsd)}`)
    : tx.type === 'Transfer'
      ? ''
      : detailUsd(tx.tokenAmount, tx.usdValue);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);


  // Two legs (a swap, a receive-as withdrawal, a Shield swap), each in the
  // units its own row would use: a share prints the underlying it is worth.
  // Quote-only wallet legs identify their source in the caption.
  const legs = rowLegs(tx);
  const legUnits = (leg: SwapLeg) => {
    const rate = isShareSymbol(leg.asset) ? rateForDetail(leg.chainId, leg.tokenAddress) : undefined;
    return { rate, amount: rate ? shareNumberAsUnderlying(leg.tokenAmount, rate) : leg.tokenAmount };
  };
  const legAmount = (leg: SwapLeg) =>
    cardAmount(balanceDisplay(leg.tokenAmount, leg.asset, leg.chainId, leg.tokenAddress).text);
  const legUsd = (leg: SwapLeg) => {
    const { rate, amount } = legUnits(leg);
    // A share leg's dollar figure waits for its rate (DEV-621).
    if (isShareSymbol(leg.asset) && !rate) return LOADING_FIGURE;
    const price = rate ? underlyingPriceFor(rate, poolsData.priceMap) : 0;
    const usd = rate && price > 0 ? amount * price : leg.usdValue;
    return usd > 0 ? (usd < 0.01 ? '<$0.01' : formatUsdPrecise(usd)) : '';
  };
  // Effective rate: what one unit of the source bought, both legs in the
  // underlying a share stands for. Only once a swap's output is known.
  let effectiveRate: string | null = null;
  if (swap && !swap.swapOut.delivering && legs) {
    const inUnits = legUnits(legs.from).amount;
    const outUnits = legUnits(legs.to).amount;
    if (inUnits > 0 && outUnits > 0) {
      const outSymbol = displayTokenSymbol(legs.to.asset);
      effectiveRate = `1 ${displayTokenSymbol(legs.from.asset)} = ${tokenAmountLabel(formatTokenBalance(outUnits / inUnits, outSymbol), outSymbol)}`;
    }
  }
  // The route the value took, opened only when tapped (services/lifi-scan.ts).
  const lifiUrl = viaSwapRoute(tx) ? lifiScanUrl(tx.txHash) : null;
  // A receive-as payout is in another token, so a net in the input token says
  // nothing; a bridge that did not deposit is described by its delivery.
  const showReconciled = !tx.receivedAs && !tx.delivery;
  const row = liveRow ?? tx;
  const ledgerStatus = transactionFundsStatus(row, isFullySpent);
  const deliveryText = row.delivery === 'failed' ? "Didn't arrive" : row.delivery ? 'Recovered to your wallet' : null;
  // My own deposit the ASP tags as funded out of a pool on another network: a
  // swap made elsewhere arrived here. Strangers' rows stay as published, and a
  // device with the Shield record already shows what paid for it.
  const fundedBySwapRow = fundedBySwap(tx, isDepositMineForDetail(tx));

  type DetailRowProps = Parameters<typeof DetailRow>[0];
  const detailRows: DetailRowProps[] = [{ label: 'Date and time', value: fullDate }];
  if (legs) {
    const networkName = (leg: RowLeg & { chain: string }) => getChainConfig(leg.chainId)?.displayName ?? leg.chain;
    const crossChain = legs.from.chainId !== legs.to.chainId;
    detailRows.push({ label: crossChain ? 'Networks' : 'Network', value: crossChain
      ? `${networkName(legs.from)} → ${networkName(legs.to)}` : networkName(legs.from) });
  } else {
    detailRows.push({ label: 'Network', value: getChainConfig(tx.chainId)?.displayName ?? tx.chain });
  }
  // Facts first, then the transaction links. A swap names no recipient (its
  // row carries no address): the output is a note in a pool, which the card
  // already shows.
  if (deliveryText) detailRows.push({ label: 'Delivery', value: deliveryText });
  // DEV-432: an action this device submitted that only paid the relayer.
  if (tx.incompleteAction) detailRows.push({ label: 'What happened', value: incompleteActionHint(tx.incompleteAction), wrap: true });
  if (fundedBySwapRow) detailRows.push({ label: 'Funded by', value: 'A swap from another network' });
  if (party) {
    if (party.address) detailRows.push({ label: party.label, value: party.address, mono: true, singleLine: true, copy: true });
    else detailRows.push({ label: party.label, value: party.value });
  } else if (direction === 'self') {
    // Every output is my own note: the recipient is this account, named by its
    // address like a Deposit's.
    if (ownAddress) detailRows.push({ label: 'Recipient', value: ownAddress, mono: true, singleLine: true, copy: true });
  } else if (tx.fullAddress && !fundedBySwapRow) {
    detailRows.push({ label: tx.type === 'Deposit' ? 'From' : 'Address', value: tx.fullAddress, mono: true, singleLine: true, copy: true });
  }
  const routeLabel = swap && swapRouteLabel(swap, poolsData.swapRouteKinds);
  const linkedRoute = routeLabel === 'LI.FI' && lifiUrl;
  if (routeLabel) detailRows.push({ label: routeLabel === 'RelaySwaps' ? 'Processor' : 'Route', value: routeLabel, ...(linkedRoute ? { href: linkedRoute, explorerName: 'LI.FI Scan' } : {}) });
  if (effectiveRate) detailRows.push({ label: 'Effective rate', value: effectiveRate });
  if (consolidationText) detailRows.push({ label: 'Notes', value: consolidationText });
  if (direction === 'self' && !tx.incompleteAction && tx.movedAmountRaw) {
    detailRows.push({ label: consolidationText ? 'Amount consolidated' : 'Amount moved', value: exactUnitsLabel(rawWei(tx.movedAmountRaw), rowDecimals, tx.asset) });
  }
  if (feeText) detailRows.push({ label: 'Relayer fee', value: feeText });
  if (claimGrossRaw !== null && transferRaw !== null && claimGrossRaw !== transferRaw) {
    detailRows.push({ label: 'Sent to you', value: exactUnitsLabel(claimGrossRaw, transferRowDecimals(tx), tx.asset) });
  }
  if (claimFeeText) detailRows.push({ label: tx.withRegistration ? 'Claim and registration fee' : 'Claim fee', value: claimFeeText });
  if (showReconciled && reconciledLabel && reconciledText) detailRows.push({ label: reconciledLabel, value: reconciledText });
  // Keep the payment link alongside its claim or cross-chain delivery links.
  const receiveTx = swap?.swapOut.deliveryTxHash;
  if (tx.txHash) {
    detailRows.push({ label: receiveTx ? 'Swap transaction' : 'Transaction', value: tx.txHash, mono: true, singleLine: true, href: getExplorerTxUrl(tx.chainId, tx.txHash), explorerName: getExplorerName(tx.chainId) });
  }
  const claimTxHashes = tx.claimTxHashes ?? (tx.claimTxHash ? [tx.claimTxHash] : []);
  claimTxHashes.forEach((hash, i) => {
    detailRows.push({ label: claimTxHashes.length > 1 ? `Claim transaction ${i + 1}` : 'Claim transaction', value: hash, mono: true, singleLine: true, href: getExplorerTxUrl(tx.chainId, hash), explorerName: getExplorerName(tx.chainId) });
  });
  if (swap && receiveTx) {
    detailRows.push({ label: 'Receive transaction', value: receiveTx, mono: true, singleLine: true, href: getExplorerTxUrl(swap.swapOut.chainId, receiveTx), explorerName: getExplorerName(swap.swapOut.chainId) });
  }
  if (lifiUrl && !swap) detailRows.push({ label: 'Swap route', value: 'LI.FI Scan', href: lifiUrl, explorerName: 'LI.FI Scan' });

  if (!deliveryText) {
    // A cached receipt alone cannot establish that this account needs registration.
    const label = ledgerStatus && (ledgerStatus.tone !== 'claim' || claimAvailable)
      ? ledgerStatus.label : row.status.charAt(0).toUpperCase() + row.status.slice(1);
    if (swap) {
      // These rows pair a mined spend with its output, or an outstanding delivery.
      const execution = transactionLedgerStatus(swap, isFullySpent)!.label;
      if (!swap.swapOut.delivering && ledgerStatus && label !== execution && (ledgerStatus.tone !== 'claim' || claimAvailable)) {
        detailRows.unshift({ label: 'Received funds', value: label });
      }
      detailRows.unshift({ label: 'Status', value: execution });
    } else {
      detailRows.unshift({ label: 'Status', value: label });
    }
  }

  // Use React Native's Modal so the overlay portals to document.body on web
  // and covers the whole viewport regardless of the parent's stacking context
  // or overflow:hidden (the previous absolute backdrop was getting clipped by
  // the <Card> wrapping the transactions list).
  return (
    <UtilityDialog footer={canClaim ? (
      <DialogButton variant="primary" testID="transaction-detail-register" disabled={registrationOpen} onPress={() => {
        if (Platform.OS === 'ios') setDismissForRegistration(true);
        else openRegistration();
      }}>{REGISTER_TO_SPEND_OPTIONS.primaryLabel}</DialogButton>
    ) : (row.delivery ? row.delivery === 'failed' : ledgerStatus?.tone === 'attention') ? (
      <DialogButton onPress={() => Linking.openURL(SUPPORT_TELEGRAM_URL)}>Contact support</DialogButton>
    ) : undefined} visible={!dismissForRegistration} onDismiss={dismissForRegistration ? openRegistration : undefined} onClose={onClose} title={myPoolsTransactionTitle(displayType)} dismissOnBackdrop closeLabel="Close transaction details" closeTestID="transaction-detail-close">
        <View>
          {/* Each leg retains its source network, exact display units and quote semantics. */}
          {legs ? (
            <LedgerSwapPair stacked={compactPair} captioned
              from={<DetailLeg leg={legs.from} walletLeg={legs.fromApprox} beforeNavigate={onCloseForAction ?? onClose} caption={legs.fromApprox ? 'Estimated input' : legs.fromCaption} amount={legAmount(legs.from)} usd={legUsd(legs.from)} />}
              to={<DetailLeg leg={legs.to} walletLeg={!!tx.receivedAs} beforeNavigate={onCloseForAction ?? onClose} caption={legs.toApprox ? 'Quoted output' : legs.toCaption} amount={legAmount(legs.to)} usd={legUsd(legs.to)} />} />
          ) : (
          <View className="flex-row items-center gap-[12px]">
            <PoolAssetLink asset={tx.asset} chainId={tx.chainId} beforeNavigate={onCloseForAction ?? onClose}>
              <AssetChainMark asset={tx.asset} chain={tx.chain} chainId={tx.chainId} size={compactPair ? 32 : 48} />
            </PoolAssetLink>
            <AssetValue align="left" quantity={cardAmount(headerAmount)} value={cardAmount(headerUsd || '')} />
          </View>
          )}
        </View>

        {/* Flat metadata rows only render when their values are known. */}
        {(detailRows.length > 0 || (actions && actions.length > 0)) && (
          <View>
            {detailRows.length > 0 && (
            <View>
              {detailRows.map((row) => (
                <DetailRow key={row.label} {...row} />
              ))}
            </View>
            )}
            {actions && actions.length > 0 && (
              <View className={detailRows.length > 0 ? 'mt-[12px]' : undefined} testID="transaction-detail-actions">
                {actions.map((item) => (
                  <Pressable
                    key={item.key}
                    accessibilityRole="button"
                    accessibilityLabel={item.label}
                    testID={`transaction-detail-action-${item.key}`}
                    // Close first, synchronously: the action opens its own modal
                    // (which pushes its own URL entry) or leaves the page.
                    onPress={() => { (onCloseForAction ?? onClose)(); item.onPress(); }}
                    className="flex-row items-center gap-[10px] px-[14px] py-[12px] interaction-surface active:bg-control-pressed"
                  >
                    {item.icon}
                    <View className="min-w-0 flex-1">
                      {/* nw-keep(data-color): per-item override color (Exit red) or the theme text token */}
                      <Text numberOfLines={1} className="font-pp-sans-medium text-[14px]" style={{ color: item.color ?? colors.text }}>{item.label}</Text>
                      {item.warning ? <Text className="font-pp-sans text-[11.5px] text-danger">{item.warning}</Text> : null}
                    </View>
                    {/* nw-keep(data-color): chevron glyph is a theme token into the vector-icon sink */}
                    <AppIcon name="chevron-right" size={16} color={colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        )}

    </UtilityDialog>
  );
}

const TRANSACTIONS_PAGE_SIZE = 20;
const TRANSACTIONS_FULL_PAGE_SIZE = 25;
// Compact hosts (initialRows set, e.g. /explore): "Show more" grows the list
// by this step…
const EMBEDDED_LOAD_STEP = 50;
// …until the list holds this many rows, at which point growing further would
// make the section unscrollably tall — the table flips to page-at-a-time
// (EMBEDDED_PAGE_SIZE rows per page, replacing the list in place).
const EMBEDDED_PAGED_THRESHOLD = 100;
const EMBEDDED_PAGE_SIZE = 100;

type TransactionDetailsHandle = { open: (tx: Transaction, rowKey?: string) => void };

// Keep opening a receipt independent of rendering the underlying page of rows.
function TransactionDetailsHost({ ref, data, phoneRows, rowActions, scope }: {
  scope: 'mine' | 'all';
  ref: React.Ref<TransactionDetailsHandle>;
  data: ReturnType<typeof usePools>['data'];
  phoneRows: boolean;
  rowActions: ReadonlyMap<string, () => TransactionRowMenuItem[]>;
}) {
  const focused = useIsFocused();
  const inDrawer = !!useDrawerHost();
  const active = focused || inDrawer;
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  // DEV-553: which row a phone tap opened, so its own actions ride along.
  const [detailRowKey, setDetailRowKey] = useState<string | null>(null);
  // Tx detail deep linking: the open detail modal lives in the URL as
  // `#tx=<hash>` (a marked history entry), so it's shareable, browser
  // back/forward open and close it, and Escape pops the entry.
  // The link names only a hash, so a swap's legs must already be one row here
  // or the link opens whichever leg comes first.
  const detailTransactions = useMemo(() => {
    const source = scope === 'all' ? data.recentPublicTransactions ?? data.transactions : data.transactions;
    const rows = withPublicSwapRows(source, data.swapRouteKinds);
    return [...mergeMyTransactions(rows, data.lineageRows, data.anchorTxHashes), ...rows];
  }, [scope, data.transactions, data.recentPublicTransactions, data.lineageRows, data.anchorTxHashes, data.swapRouteKinds]);
  React.useImperativeHandle(ref, () => ({
    open(tx: Transaction, rowKey?: string) {
      setDetailRowKey(rowKey ?? null);
      setDetailTx(tx);
      if (tx.txHash) pushUiParamEntry('tx', tx.txHash);
    },
  }), []);
  // `followedByAction`: a detail action is about to open something (the
  // withdraw modal pushes its own URL entry), so drop the receipt fragment synchronously
  // rather than with an async back that would close that modal again.
  const closeDetail = useCallback((opts?: { followedByAction?: boolean }) => {
    setDetailTx(null);
    setDetailRowKey(null);
    retireUiParamEntry('tx', opts);
  }, []);

  // A retained route and a drawer can both have the same transaction in memory.
  // Only the foreground ledger owns the shareable receipt and browser history.
  useEffect(() => {
    if (Platform.OS !== 'web' || !active) return;
    const sync = () => {
      const panel = getUiParam('panel');
      const drawerOpen = window.location.pathname !== '/' && (panel === 'activity' || panel === 'balances');
      const hash = !inDrawer && drawerOpen ? null : getUiParam('tx')?.toLowerCase();
      if (!hash) {
        setDetailTx(null);
        setDetailRowKey(null);
        return;
      }
      rebaseUiParamEntry('tx');
      const found = detailTransactions.find(tx => tx.txHash?.toLowerCase() === hash);
      if (found) setDetailTx(found);
    };
    sync();
    return subscribeUiUrl(sync);
  }, [active, inDrawer, detailTransactions]);

  return active && detailTx && (
    <TransactionDetailModal
      tx={detailTx} scope={scope}
      onClose={() => closeDetail()}
      onCloseForAction={() => closeDetail({ followedByAction: true })}
      actions={phoneRows
        ? ((detailRowKey ? rowActions.get(`row:${detailRowKey}`) : undefined)
          ?? (detailTx.txHash ? rowActions.get(`tx:${detailTx.txHash.toLowerCase()}`) : undefined))?.()
        : undefined}
    />
  );
}

function TransactionCount({ count, unavailable }: { count: number | null; unavailable: boolean }) {
  const [lastSettled, setLastSettled] = useState<number | null>(null);
  if (count !== null && count !== lastSettled) setLastSettled(count);
  const displayed = count ?? lastSettled;
  if (displayed !== null) return <CardCount>{displayed}</CardCount>;
  return unavailable ? null : <Skeleton width={24} height={20} accessibilityLabel="Loading transaction count" />;
}

export type TransactionsMode = 'compact' | 'full';

  // The public feed carries no review verdicts (DEV-587) and none of a stranger's note states, so offer only the
  // statuses a row in this scope can match.
function useTransactionStatusOptions(scopedTransactions: Transaction[], statusFilter: string, isDepositFullySpent: (tx: Transaction) => boolean) {
  return useMemo(() => STATUS_FILTER_OPTIONS.filter((option) => option === 'All' || option === statusFilter
    || scopedTransactions.some((tx) => matchesStatusFilter(option, tx, option === 'Fully spent' && isDepositFullySpent(isSwapRow(tx) ? swapOutputDepositView(tx) : tx)))),
  [scopedTransactions, statusFilter, isDepositFullySpent]);
}


export function Transactions({
  mode = 'compact',
  assetFilter,
  chainFilter: chainScope,
  defaultScope,
  fixedScope,
  activityCard = false,
  embedded = false,
  initialRows,
  onMyCountChange,
  collapsed: collapsedProp,
  hideScopeToggle = false,
  compactMyPools = false,
  contentWidth,
  outsetEmptyHeader = false,
  heading,
  emptyState,
  minePlaceholder,
  hideSignIn = false,
}: {
  /** The host shows one sign-in banner for the page; drop this card's own button. */
  hideSignIn?: boolean;
  /** Shown in place of the plain empty line when the scope has no rows at all. */
  emptyState?: React.ReactNode;
  minePlaceholder?: React.ReactNode;
  mode?: TransactionsMode;
  /** Use the polished ledger without changing feed ownership or scope. */
  activityCard?: boolean;
  fixedScope?: 'all' | 'mine';
  /** Optional host title, sharing the row with filter reset. */
  heading?: React.ReactNode;
  compactMyPools?: boolean;
  /** Measured inside the personal card’s horizontal padding. */
  contentWidth?: number;
  outsetEmptyHeader?: boolean;
  /**
   * Drop the "Mine | All" scope toggle and pin the table to the user's own
   * rows. For a host whose own title already fixes the scope: the My balances
   * panel (/?panel=balances) heads this table "My transactions", so an "All"
   * tab under it would let the table contradict its own heading (Pat,
   * 2026-08-29). The other hosts keep the toggle; it is the reason they exist.
   */
  hideScopeToggle?: boolean;
  /**
   * Open with this many rows and grow by the same step on "Show more",
   * instead of the full table's page-at-a-time pager.
   *
   * For hosts where the feed is one section among several (Explore) rather
   * than the page itself: a 25-row table there buries everything below it.
   * The filters and the scope toggle stay — they are controls, not chrome —
   * so a filtered view still starts short. Unset ⇒ unchanged behaviour.
   */
  initialRows?: number;
  /**
   * Which scope the table opens on. Everywhere else a connected wallet lands
   * on 'mine' (people come for their own activity); /explore is protocol-wide by
   * definition, so it pins 'all' even when connected.
   */
  defaultScope?: 'all' | 'mine';
  /**
   * If provided, restrict the feed to rows whose `tx.asset` (case-insensitive)
   * equals this symbol — used by the per-pool view at /chains/[chain]/[asset]
   * to reuse this component without forking the table.
   */
  assetFilter?: string;
  /**
   * If provided, restrict the feed to rows on this chain. The per-pool page is
   * one pool on one chain; the multi-chain feed's same-symbol rows from other
   * chains must not appear in it. Also hides the Chain control (one option).
   */
  chainFilter?: number;
  /**
   * Render inside a host that already provides the card and the title (the
   * "My transactions (N)" section in My balances). Drops this component's own
   * card chrome and its title/count — two nested cards each announcing
   * "Transactions" read as a bug, and the two counts disagreed by design
   * (the host counts the user's rows, this one counted the visible scope).
   * The scope toggle and filters still render: they are controls, not chrome.
   */
  embedded?: boolean;
  /**
   * Host-controlled collapse. When set it overrides this component's own
   * persisted state, so an embedding host's chevron is the single control.
   * Embedded + collapsed renders nothing at all — but the component stays
   * MOUNTED so onMyCountChange keeps reporting; the host's collapsed title is
   * exactly where the count needs to be right.
   */
  collapsed?: boolean;
  /**
   * Reports how many rows the user owns, regardless of which scope tab is
   * showing. Lets an embedding host title itself without re-deriving
   * ownership — that logic (note lineage, internal-spend suppression) lives
   * here and must not be forked.
   */
  onMyCountChange?: (count: number) => void;
} = {}) {
  const personalLedger = compactMyPools && embedded && hideScopeToggle;
  const ledgerCard = activityCard || !embedded;
  const myPoolsLayout = ledgerCard || personalLedger;
  const isFull = mode === 'full';
  const assetFilterUpper = assetFilter?.toUpperCase();
  const router = useRouter();
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];

  // Column decisions follow the CONTAINER, not the window: in the desktop
  // split screen this component renders into ~55% of the viewport. Falls back
  // to the window width outside a panel shell (Classic pools page).
  const availableWidth = useLayoutWidth();
  const { width: measuredCardWidth, ref: cardRef, onLayout: measureCard } = useMeasuredWidth(availableWidth);
  const { width: windowWidth } = useWindowDimensions();
  const cardPadding = activityCard && fixedScope === 'all' && compactPhoneLayout(windowWidth)
    ? { pixels: 16, className: 'px-[16px]' }
    : measuredCardWidth < MY_POOLS_SUMMARY_WIDTH
    ? myPoolsCardPadding(measuredCardWidth)
    : { pixels: 24, className: 'px-[24px]' };
  const width = ledgerCard ? measuredCardWidth - 2 * cardPadding.pixels
    : contentWidth ?? availableWidth;
  const { data, activityUnavailable, publicHistoryStatus } = usePools();
  // Live USDC-per-ppUSDC: a share row prints the USDC it is worth, share named in a hint.
  const { rateFor } = useShareRates();
  const balanceDisplay = useBalanceDisplay();
  // The feed is a LIST of self-describing rows, not a column grid, so there are
  // no per-column visibility breakpoints left: each row carries its own asset
  // mark, direction glyph and stacked amount, and the meta line ellipsizes.
  // That is what removed the character-by-character wrapping the 8-column
  // table produced once its container got narrow (the split panel, the sheet).
  // `width` still drives the filter row, which genuinely needs the room.
  const showFilters = width >= 550;
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [openFilter, setOpenFilter] = useState<string | null>(null);
  const [detailsSearch, setDetailsSearch] = useState('');

  const detailHost = useRef<TransactionDetailsHandle>(null);
  const openDetail = useCallback((tx: Transaction, rowKey?: string) => detailHost.current?.open(tx, rowKey), []);
  // Row budget + page, keyed by the view they were set on (see the derivation
  // below). Keeping them together is what lets a filter change fall back to
  // the first short page without a reset effect.
  const [pager, setPager] = useState<{ viewKey: string; count: number; page: number }>({
    viewKey: '',
    count: initialRows ?? TRANSACTIONS_PAGE_SIZE,
    page: 1,
  });

  const drawerHost = useDrawerHost();
  const { openRagequitModal } = useRagequitModal();
  const openWithdrawModal = useOpenWithdrawModal();
  const { openExportNotesModal } = useAccountRecoveryModal();
  const { openAuditExport } = useAuditExport();
  const { openOriginProof } = useOriginProof();
  const { notes } = useNotes();
  const { toast } = useToast();
  // DEV-808: with the activity feeds down there are no rows, so no row menu
  // carries Exit. Offer it from the local notes instead. Derived from data
  // already in hand: showing it, or pressing it, sends nothing a row's Exit
  // would not.
  const hasExitableNote = useMemo(() => exitableNotes(notes, new Set<string>()).length > 0, [notes]);
  const openExitWithoutActivity = useCallback(() => {
    launchFromDrawer(drawerHost, () => openRagequitModal());
  }, [drawerHost, openRagequitModal]);

  // Withdraw, Exit and Export Note act on the note's own chain
  // (services/row-chain-action.ts). A row on another chain switches there
  // first and opens once the selection and the session have both moved. The
  // pending action is a ref and is tried from the switch's own resolution and
  // from the render that carries the new chain, whichever lands last, each
  // reading the latest committed chain and modal callbacks.
  const { activeChainId: selectedChainId, selectChain, isSui: onSui, isStellar: onStellar } = useChainRouter();
  const evmSessionChainId = useSessionChainId();
  const sessionChainId = onSui ? SUI_TESTNET_ID : onStellar ? STELLAR_TESTNET_ID : evmSessionChainId;
  type RowActionKind = 'withdraw' | 'exit' | 'export';
  const openRowAction = useCallback((kind: RowActionKind, tx: Transaction) => {
    launchFromDrawer(drawerHost, () => {
      if (kind === 'withdraw') openWithdrawModal(tx);
      else if (kind === 'exit') openRagequitModal(tx);
      else openExportNotesModal();
    });
  }, [drawerHost, openWithdrawModal, openRagequitModal, openExportNotesModal]);
  // The EVM SDK session this render sees: an EVM row waits until the old
  // chain's session is gone or the new one is built.
  const { sessionTarget, isInitializing: sdkInitializing, sessionResuming: sdkResuming } = useSdkContext();
  const rowSdkState = (chainId: number) => (getChainConfig(chainId)?.chainType === 'evm'
    ? { sdkSessionChainId: sessionTarget?.chainId ?? null, sdkInitializing, sdkResuming }
    : { sdkSessionChainId: null, sdkInitializing: false });
  const pendingRowActionRef = useRef<(PendingRowAction<RowActionKind> & { tx: Transaction }) | null>(null);
  // Every row action takes a generation; a switch that resolves after a newer
  // action started is ignored, so an older action can never open over it.
  const rowActionGenRef = useRef(0);
  const rowActionLatestRef = useRef({ selectedChainId, sessionChainId, openRowAction, sdk: rowSdkState });
  // Declared before the effect below, so it has run when that one reads it.
  useEffect(() => {
    rowActionLatestRef.current = { selectedChainId, sessionChainId, openRowAction, sdk: rowSdkState };
  });
  const tryPendingRowAction = useCallback(() => {
    const latest = rowActionLatestRef.current;
    const pending = pendingRowActionRef.current;
    const step = pendingRowActionStep(
      pending,
      { selectedChainId: latest.selectedChainId, sessionChainId: latest.sessionChainId, ...latest.sdk(pending?.chainId ?? latest.selectedChainId) },
      Date.now(),
    );
    if (step === 'drop') pendingRowActionRef.current = null;
    if (step !== 'open' || !pending) return;
    pendingRowActionRef.current = null;
    latest.openRowAction(pending.kind, pending.tx);
  }, []);
  useEffect(() => { tryPendingRowAction(); }, [selectedChainId, sessionChainId, sessionTarget, sdkInitializing, sdkResuming, openRowAction, tryPendingRowAction]);
  const runOnRowChain = useCallback((kind: RowActionKind, tx: Transaction) => {
    pendingRowActionRef.current = null;
    const gen = ++rowActionGenRef.current;
    const chainId = tx.chainId;
    if (chainId === selectedChainId && chainId === sessionChainId) {
      openRowAction(kind, tx);
      return;
    }
    void selectChain(chainId).then((outcome) => {
      if (gen !== rowActionGenRef.current) return;
      if (outcome === 'committed') {
        pendingRowActionRef.current = { kind, tx, chainId, at: Date.now() };
        tryPendingRowAction();
      } else if (outcome === 'declined') {
        toast({ title: `Switch to ${getChainConfig(chainId)?.displayName ?? 'that network'} to continue.`, variant: 'destructive' });
      }
    });
  }, [selectedChainId, sessionChainId, openRowAction, selectChain, tryPendingRowAction, toast]);

  const { getCommittedManagers, keysReady, keyFingerprint, isSyncing, viewOnly } = usePoolSession();
  const evmViewOnly = viewOnly && !onSui && !onStellar;
  // Ownership of a row (notes on every chain by tx hash or label, deposits by
  // the identity's address, deposits made FOR someone else excluded) comes
  // from the hook every mine-scoped surface shares, so the home preview and
  // the bell agree with this table (hooks/use-my-transaction-ownership.ts).
  const { ownAddress, isDepositMine, isDepositAuthoredByMe, isDepositRecoverable, isMine, sentTxHashes, filterMineEvents, notesByChain } = useMyTransactionOwnership();

  // Returning tab: the note cache rehydrates (deposit rows and balances
  // render) but the session keystore isn't rebuilt without a fresh
  // signature — nothing re-syncs, and the user's own transfers/withdrawals
  // can't be classified without the private nullifying key (pools-provider
  // keeps userSpends not-ready). That state is permanent until sign-in, so
  // My Transactions surfaces an action instead of silently stale data. The
  // shared gate keeps this to genuinely locked WALLET sessions (settled
  // wagmi connection, wallet identity mode, EVM); a failed account-key init
  // gets a direct retry, never the wallet-signature prompt.
  const { requiresWalletUnlock: evmRequiresUnlock, keyInitFailed, retryKeyInit, stellarLocked, unlockStellar } = useWalletUnlockGate();
  const stellarWallet = useStellarWallet();
  const stellarWalletAddress = stellarWallet.isConnected ? stellarWallet.address ?? null : null;
  const { openSeedDerivationModal: openEvmSignIn } = useSeedDerivationModal();
  // Stellar's locked session: same banner, Varial unlock as the action.
  const requiresWalletUnlock = evmRequiresUnlock || stellarLocked;
  const openSeedDerivationModal = stellarLocked ? unlockStellar : () => openEvmSignIn();
  const sessionLocked = requiresWalletUnlock || keyInitFailed;
  const [statusFilter, setStatusFilter] = useState('All');
  const [amountFilter, setAmountFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  // Chain filter (Mike): empty set = All chains. Only shown with 2+ chains.
  const [chainFilter, setChainFilter] = useState<Set<number>>(new Set());
  const [assetChoice, setAssetChoice] = useState<ReadonlySet<string>>(new Set());
  const [amountSort, setAmountSort] = useState<AmountSort>('Newest first');
  const clearFilters = () => {
    setAmountSort('Newest first');
    setDetailsSearch(''); setDateFilter('All'); setTypeFilter('All'); setStatusFilter('All'); setAmountFilter('All');
    setChainFilter(new Set()); setAssetChoice(new Set());
  };
  // Follow the available history until the user chooses a scope for this account and pool.
  const scopeKey = JSON.stringify([ownAddress, chainScope, assetFilterUpper, sessionLocked, hideScopeToggle]);
  const [choice, setChoice] = useState<{ key: string; scope: 'mine' | 'all' } | null>(null);
  if (choice && choice.key !== scopeKey) setChoice(null);
  const scopeTab = fixedScope ?? (hideScopeToggle ? 'mine' : choice?.scope ?? defaultScope ?? (ownAddress ? 'mine' : 'all'));
  // A row narrower than this cannot fit the type, the amount, the status column
  // and the menu: "Withdrawal" was cut to "With…" on a phone. There the status
  // moves to the start of the date line, shown only when it is not plain
  // Completed, and the menu column narrows. Measured on the row itself, so a
  // narrow embed on a wide screen gets the same treatment.
  // Until the first row reports its width, a phone-width window decides, so the
  // first paint is already right.
  const personalHeader = useRef<View>(null);
  const [rowWidth, setRowWidth] = useState(0);
  const compactRows = rowWidth > 0 ? rowWidth < 360 : windowWidth < 480;
  // DEV-553: phone web rows are one line, no menu; a tap opens the details,
  // which list every action the menu had. Desktop and native are unchanged.
  const phoneRows = phoneTransactionRows(Platform.OS, windowWidth);
  // Only an embedding host folds the table (My transactions in My balances);
  // a page's own Transactions card is always open, like its other cards.
  const collapsed = collapsedProp ?? false;

  // A Swap row is listed under either of its legs, so scoping runs on the
  // merged rows, after each swap has folded in the rows it explains.
  /* eslint-disable react-hooks/preserve-manual-memoization -- chainScope is an immutable number prop. Keep the explicitly keyed row memoization to avoid feed flicker. */
  const inScope = useCallback(
    (tx: Transaction) => anyLeg(tx, (leg) =>
      (!assetFilterUpper || leg.asset.toUpperCase() === assetFilterUpper)
      && (chainScope === undefined || leg.chainId === chainScope)),
    [assetFilterUpper, chainScope],
  );
  const scoped = useCallback(
    (rows: Transaction[]) => (!assetFilterUpper && chainScope === undefined ? rows : rows.filter(inScope)),
    [assetFilterUpper, chainScope, inScope],
  );
  const allTransactions = useMemo(() => scoped(data.transactions), [data.transactions, scoped]);
  /* eslint-enable react-hooks/preserve-manual-memoization */

  // Deposits whose entire lineage has no ACTIVE value left (fully withdrawn
  // or exited). Partial withdrawals leave a non-zero ACTIVE change note
  // behind, which keeps the deposit actionable. A 0-value change note (the
  // SDK adds one per lineage even on full withdrawals) is treated as spent.
  // PENDING/INACTIVE notes (e.g. fresh deposit awaiting ASP approval) keep
  // the lineage live — they'll flip to ACTIVE once approved. Judged per
  // chain against that chain's notes, whichever chain is selected.
  const fullySpentDepositTxs = useMemo(
    () => computeFullySpentDepositTxs(notesByChain),
    [notesByChain],
  );

  const isDepositFullySpent = useCallback(
    (tx: Transaction) => isDepositFullySpentByTxHash(tx, fullySpentDepositTxs),
    [fullySpentDepositTxs],
  );

  // Computed regardless of the active tab: the host header reports the user's
  // count even while the table is showing "All".
  const myTransactions = useMemo(() => {
    // "mine" merges in the lineage rows. mergeMyTransactions dedupes by
    // txHash, preferring the reconstructed spend row over the mislabeled ASP row
    // for the same tx (#215), and sorts newest-first.
    // No fall-back-to-all: a "My Transactions" tab that quietly shows other
    // people's activity misleads (the count and rows disagree with the label).
    // An empty personal feed renders the honest empty state below instead.
    //
    // Internal spends (self merge/split, from the nullifier reconstruction)
    // get no lineage row, so nothing replaces their ASP row in the merge —
    // and with SPENT notes now valid 'in' signals, that leftover row would
    // render as a received transfer. Suppress those rows outright.
    //
    // While my spends are being re-classified for a new snapshot, a Transact
    // event row I own only through a note has no trustworthy direction yet:
    // my own change note would read as Transfer In until the lineage row
    // replaces it (DEV-394). Hold exactly those rows; a row this device
    // stamped itself (a send, a paid request) keeps its known direction.
    const mineEvents = filterMineEvents(data.transactions, { internalTxHashes: data.internalTxHashes, spendClassificationPending: data.spendClassificationPending });
    return scoped(mergeMyTransactions(mineEvents, data.lineageRows, data.anchorTxHashes));
  }, [data.transactions, filterMineEvents, data.lineageRows, data.anchorTxHashes, data.internalTxHashes, data.spendClassificationPending, scoped]);

  const publicTransactions = useMemo(
    // The "all" feed is ASP-event-only: lineage rows (#215) add nothing to it,
    // but one of mine stands in for its own feed Transfer or swap rows there
    // too, and anyone else's same-chain swap is one Swap row like mine.
    () => scoped(withPublicSwapRows(withLineageTransfers(data.recentPublicTransactions ?? data.transactions, data.lineageRows), data.swapRouteKinds)),
    [data.transactions, data.recentPublicTransactions, data.lineageRows, data.swapRouteKinds, scoped],
  );
  const scopedTransactions = scopeTab === 'all' ? publicTransactions : myTransactions;

  useEffect(() => {
    onMyCountChange?.(myTransactions.length);
  }, [myTransactions.length, onMyCountChange]);

  // Debug recording snapshot (services/debug-snapshots.ts): every row of this
  // table in both scopes, with how it decodes here (direction, amount, whether
  // it is mine) and its spent / funds status, so a recording shows the table
  // exactly as the user saw it.
  const debugTableRef = useRef({ allTransactions, myTransactions, notes, sentTxHashes, scopeTab });
  useEffect(() => {
    debugTableRef.current = { allTransactions, myTransactions, notes, sentTxHashes, scopeTab };
  });
  // useId: two tables of the same mode on one screen must not overwrite each other.
  const debugTableId = useId();
  useEffect(() => registerDebugSnapshot(`transactionsTable:${mode}${assetFilterUpper ? ':' + assetFilterUpper : ''}:${debugTableId}`, () => {
    const cur = debugTableRef.current;
    const decode = (tx: Transaction) => {
      const direction = tx.type === 'Transfer'
        ? (tx.direction ?? (findPaidRequest(tx.txHash) ? 'out' : classifyTransfer(tx, cur.notes, cur.sentTxHashes)))
        : null;
      const sent = direction === 'out' ? findSentTransfer(tx.txHash) : null;
      const decodedAmount = direction && direction !== 'self' ? computeUserTransferAmount(tx, cur.notes, direction, sent?.rawAmount ?? null) : null;
      return {
        ...debugSafeRow(tx),
        decoded: {
          direction,
          decodedAmountRaw: decodedAmount !== null ? decodedAmount.toString() : null,
          sentRecord: sent ?? null,
          paidRequest: findPaidRequest(tx.txHash) ?? null,
          isMine: isMine(tx),
          depositMine: isDepositMine(tx),
          depositAuthoredByMe: isDepositAuthoredByMe(tx),
          fullySpent: tx.type === 'Deposit' ? isDepositFullySpent(tx) : null,
        },
      };
    };
    return {
      scopeTab: cur.scopeTab,
      mine: cur.myTransactions.map(decode),
      all: cur.allTransactions.map(decode),
    };
  }), [mode, assetFilterUpper, debugTableId, isMine, isDepositMine, isDepositAuthoredByMe, isDepositFullySpent]);

  // Distinct chains present in the feed — drives the Chain filter dropdown.
  // Built from the full (unscoped) feed so the option list is stable as the
  // user toggles scope/other filters.
  const chainFilterOptions = useMemo<ChainFilterOption[]>(() => {
    const seen = new Map<number, ChainFilterOption>();
    for (const tx of allTransactions) {
      if (tx.chainId === undefined || seen.has(tx.chainId)) continue;
      const cfg = getChainConfig(tx.chainId);
      seen.set(tx.chainId, {
        id: tx.chainId,
        label: cfg?.displayName ?? tx.chain ?? String(tx.chainId),
        chainType: cfg?.chainType ?? 'evm',
      });
    }
    return Array.from(seen.values());
  }, [allTransactions]);

  // Prune selections for chains that leave the feed (e.g. a refresh drops a
  // chain, or debug is turned off). Otherwise a stale selected id keeps hiding
  // every remaining row while the Chain control is gated out of view.
  if (chainFilter.size > 0) {
    const available = new Set(chainFilterOptions.map((option) => option.id));
    const next = new Set([...chainFilter].filter((id) => available.has(id)));
    if (next.size !== chainFilter.size) setChainFilter(next);
  }

  // The assets of the listed rows, under the name each row prints.
  const assetOptions = useMemo(() => assetFilterOptions(scopedTransactions), [scopedTransactions]);
  // As for chains: a choice that left the list must not keep hiding rows.
  if ([...assetChoice].some((asset) => !assetOptions.includes(asset))) {
    setAssetChoice(new Set([...assetChoice].filter((asset) => assetOptions.includes(asset))));
  }

  const statusOptions = useTransactionStatusOptions(scopedTransactions, statusFilter, isDepositFullySpent);

  // My own transfer's amount, decoded from local notes (recipient: their note
  // value; sender: spent inputs − their change). The feed's amount is only the
  // relayer fee, and a stranger's transfer decodes to nothing.
  // Same paid-request precedence as the detail modal: paying a request leaves
  // no sent-transfers stamp, so without it the payer's own payment reads as
  // "Transfer In" and carries no fee.
  const decodeTransfer = (tx: Transaction) => {
    const direction = tx.direction ?? (findPaidRequest(tx.txHash) ? 'out' : classifyTransfer(tx, notes, sentTxHashes, data.anchorTxHashes));
    const sentRecord = direction === 'out' ? findSentTransfer(tx.txHash) : null;
    let raw = direction && direction !== 'self' ? computeUserTransferAmount(tx, notes, direction, sentRecord?.rawAmount ?? null) : null;
    // #215: lineage rows carry the exact amount; use it when the note scan finds none (a since-SPENT received note).
    if (raw === null && direction && direction !== 'self' && tx.isLineageSynthetic) {
      try { raw = BigInt(tx.rawAmount); } catch { raw = null; }
    }
    // A claimed payment shows what reached the balance (DEV-621).
    if (direction === 'in') raw = claimedNetAmount(tx, raw);
    const tokenAmount = raw === null ? null : Number(raw) / Math.pow(10, transferRowDecimals(tx));
    // The row's own chain's price: the bare keys belong to the active chain.
    const price = priceFromMap(data.priceMap ?? {}, { chainId: tx.chainId, address: tx.tokenAddress, symbol: tx.asset }) ?? 0;
    return { direction, tokenAmount, usd: tokenAmount !== null && price > 0 ? tokenAmount * price : null };
  };
  // The dollar figure the row shows, for the Amount filter and sort. A row that shows none matches no bucket.
  const amountUsd = (tx: Transaction): number | null => {
    if (isFeeAmountRow(tx)) return tx.usdValue;
    const transfer = tx.type === 'Transfer' ? decodeTransfer(tx) : null;
    const tokenAmount = transfer ? transfer.tokenAmount : tx.tokenAmount;
    if (tokenAmount === null) return null;
    const rate = isShareSymbol(tx.asset) ? rateFor(tx.chainId, tx.tokenAddress) : undefined;
    const underlying = rate ? underlyingPriceFor(rate, data.priceMap) : 0;
    if (rate && underlying > 0) return shareNumberAsUnderlying(tokenAmount, rate) * underlying;
    if (transfer) return transfer.usd;
    // Priced at $0 means no price feed: the row leaves its dollar line empty.
    return tx.usdValue === 0 && tokenAmount > 0 ? null : tx.usdValue;
  };

  const searchQuery = myPoolsLayout ? detailsSearch.trim().toLowerCase() : '';
  // Scope the lazy local indexes to this render so new stamps are never stale.
  const rowPayee = createRecordedTransferPayeeLookup();
  const provisionalPayee = createProvisionalPayeeLookup();
  const payouts = scopeTab === 'mine' ? readAllWithdrawRecipients() : [];
  const filteredTransactions = sortByAmount(scopedTransactions.filter((tx) => {
    if (searchQuery) {
      const searchable = scopeTab === 'all' && tx.type === 'Transfer' ? 'private'
        : [tx.address, tx.fullAddress, tx.recipient, tx.type === 'Transfer' ? rowPayee(tx.txHash) : null].join(' ').toLowerCase();
      if (!searchable.includes(searchQuery)) return false;
    }
    // Chain filter (empty = all chains)
    if (chainFilter.size > 0 && !anyLeg(tx, (leg) => chainFilter.has(leg.chainId))) return false;
    if (!matchesAssetFilter(tx, assetChoice)) return false;
    // Type filter (Deposit / Withdrawal / Transfer / Exit)
    if (typeFilter !== 'All' && tx.type !== typeFilter) return false;
    // Status filters distinguish confirmed exits from other spent funds.
    if (statusFilter !== 'All' && !matchesStatusFilter(statusFilter, tx, statusFilter === 'Fully spent' && isDepositFullySpent(isSwapRow(tx) ? swapOutputDepositView(tx) : tx))) return false;
    // Amount filter
    if (amountFilter !== 'All') {
      const usd = amountUsd(tx);
      if (usd === null) return false;
      if (amountFilter === '< $100' && usd >= 100) return false;
      if (amountFilter === '$100 - $1K' && (usd < 100 || usd >= 1000)) return false;
      if (amountFilter === '$1K - $10K' && (usd < 1000 || usd >= 10000)) return false;
      if (amountFilter === '> $10K' && usd < 10000) return false;
    }
    // Date filter
    if (dateFilter !== 'All') {
      const txDate = new Date(tx.timestamp);
      const now = new Date();
      if (dateFilter === 'Today') {
        if (txDate.toDateString() !== now.toDateString()) return false;
      } else if (dateFilter === 'Last 7 days') {
        const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        if (txDate < weekAgo) return false;
      } else if (dateFilter === 'This Month') {
        if (txDate.getMonth() !== now.getMonth() || txDate.getFullYear() !== now.getFullYear()) return false;
      } else if (dateFilter === 'This Year') {
        if (txDate.getFullYear() !== now.getFullYear()) return false;
      }
    }
    return true;
  }), amountSort, amountUsd);

  // The row budget and the page are stored WITH the view they belong to, so a
  // new scope tab or filter falls back to the first short page by derivation.
  // A carried-over expansion contradicted the short-by-default contract, and
  // in pager mode could leave the page past the end of a shorter result set.
  const viewKey = `${ownAddress ?? ''}|${chainScope ?? ''}|${scopeTab}|${typeFilter}|${statusFilter}|${amountFilter}|${amountSort}|${dateFilter}|${[...chainFilter].sort().join(',')}|${[...assetChoice].sort().join(',')}|${assetFilter ?? ''}|${myPoolsLayout ? detailsSearch : ''}`;
  const rowBudget = initialRows ?? TRANSACTIONS_PAGE_SIZE;
  const onCurrentView = pager.viewKey === viewKey;
  // Commit a new view's reset, so clearing filters cannot resurrect the
  // page stored for an earlier view with the same key.
  if (!onCurrentView) setPager({ viewKey, count: rowBudget, page: 1 });
  const visibleCount = onCurrentView ? pager.count : rowBudget;
  // Embedded hosts (initialRows set) flip to page-at-a-time once "Show more"
  // has grown the list to the threshold — pages of EMBEDDED_PAGE_SIZE replace
  // the list in place rather than growing it forever. The full /transactions
  // page is paged from the start at its own smaller size.
  const embeddedPaged = initialRows !== undefined && isFull && visibleCount >= EMBEDDED_PAGED_THRESHOLD;
  const paged = personalLedger || activityCard || (initialRows === undefined && isFull) || embeddedPaged;
  const pageSize = (personalLedger || activityCard) ? MY_POOLS_PAGE_SIZE : embeddedPaged ? EMBEDDED_PAGE_SIZE : TRANSACTIONS_FULL_PAGE_SIZE;
  const pageBounds = transactionPage(filteredTransactions.length, onCurrentView ? pager.page : 1, pageSize);
  const totalPages = pageBounds.pages;
  // Clamped on read as well as on the buttons: the page survives a refetch
  // that shrinks the list within the SAME view (a tx dropping out of a live
  // feed), where the view key cannot reset it.
  const currentPage = pageBounds.page;
  const pageStart = pageBounds.start;

  const transactions = paged
    ? filteredTransactions.slice(pageStart, pageStart + pageSize)
    : filteredTransactions.slice(0, visibleCount);
  // The row id only: the type is a classification that can change for the
  // same row (a Transfer In settling as Transfer Out), and a key that moves
  // with it would remount the row (cubic, #153).
  const rowKeys = stableRowKeys(transactions, (tx) => String(tx.id));
  // DEV-553: each rendered row's actions (minus "View Details"), by row key and
  // by tx hash, for the phone detail view. Built in this render, never stored.
  const rowActions = new Map<string, () => TransactionRowMenuItem[]>();
  const hasMore = !paged && visibleCount < filteredTransactions.length;
  const remainingRows = filteredTransactions.length - transactions.length;
  const historyPending = useActivityPending({ personal: scopeTab === 'mine', chainIds: chainFilter });
  const previewing = scopeTab === 'all' && data.recentPublicTransactions !== undefined;
  const protocolFeed = fixedScope === 'all' && !assetFilter && chainScope === undefined;
  const protocolWithoutRows = protocolFeed && scopedTransactions.length === 0;
  const publicFeedUnavailable = protocolWithoutRows && publicHistoryStatus === 'unavailable';
  const emptyFeedLoading = protocolWithoutRows
    ? publicHistoryStatus === 'loading' || publicHistoryStatus === 'available'
    : ((scopedTransactions.length === 0 && historyPending) || (previewing && !filteredTransactions.length));
  const personalCount = scopeTab === 'mine';
  const countChains = heading ? undefined : chainFilter;
  const privateCountPending = personalCount && (sessionLocked || sdkInitializing || sdkResuming || !data.holdingsReady
    || (keysReady && (isSyncing || !data.portfolioHoldingsReady || data.portfolioClassification === 'loading'
      || data.ownTransfersPendingChainIds.some(cid => !countChains?.size || countChains.has(cid)))));
  // The rows the list can page through, so the count agrees with every filter and page. It waits for every input to
  // settle: the ASP's event total would count a swap's two events as two.
  const headerCount = previewing || privateCountPending || historyPending || (!!heading && data.historyPendingChainIds.length > 0)
    ? null
    : heading ? myTransactions.length : filteredTransactions.length;

  const cachePersonalCount = personalCount && !chainScope && !assetFilter && (heading || (!detailsSearch.trim()
    && !chainFilter.size && !assetChoice.size && [typeFilter, statusFilter, dateFilter, amountFilter].every(filter => filter === 'All')));
  const savedCount = useTabSummary(cachePersonalCount ? ownAddress : null, 'my-transactions', headerCount);

  // No clamp effect needed: `currentPage` resets with the view (derived
  // above) and both pager buttons clamp at the ends, so it can never point
  // past a shrunken result set.
  const closeFilter = () => setOpenFilter(null);
  const changePersonalPage = (page: number) => {
    setPager({ viewKey, count: visibleCount, page });
    if (Platform.OS === 'web') requestAnimationFrame(() => {
      const header = personalHeader.current as unknown as HTMLElement | null;
      header?.scrollIntoView({ block: 'start' });
      header?.focus({ preventScroll: true });
    });
  };

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenFilter(null);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Mounted but silent: every hook above has run (so the host has its count),
  // and there is nothing to draw under a collapsed host header.
  // React retries this render before committing the pager reset. Build rows
  // once for the new view, after its scope and pagination agree.
  if (!onCurrentView || (embedded && collapsed)) return null;

  const mineBody = scopeTab === 'mine' && scopedTransactions.length === 0 && (minePlaceholder ||
    (personalLedger && sessionLocked && <LedgerMessage>Your transactions will appear after sign-in.</LedgerMessage>));
  const showScopeToggle = (!!ownAddress || !!assetFilter) && !collapsed && !hideScopeToggle && !fixedScope;
  const compactScope = width > 0 && width < 500;
  const signInAction = !mineBody && !hideSignIn && scopeTab === 'mine' && sessionLocked && (
    <View className="-my-[9px]"><CardSignInButton retry={keyInitFailed} onPress={() => keyInitFailed ? retryKeyInit() : openSeedDerivationModal()} /></View>
  );
  const lockedEmpty = scopeTab === 'mine' && sessionLocked && scopedTransactions.length === 0;
  const countBadge = mineBody ? null : <TransactionCount key={`${viewKey}|${personalCount ? keyFingerprint ?? '' : ''}`}
    count={protocolWithoutRows ? (publicHistoryStatus === 'empty' ? 0 : null) : headerCount ?? savedCount} unavailable={(publicFeedUnavailable || activityUnavailable || (personalCount && sessionLocked))} />;
  const phone = compactPhoneLayout(windowWidth);
  // On phones only the public list has filters: it runs to thousands of rows.
  const phoneFilters = phone && fixedScope === 'all';
  const showFilterControls = !phone || phoneFilters;
  const filtersActive = !!detailsSearch || amountSort !== 'Newest first' || chainFilter.size > 0 || assetChoice.size > 0
    || [dateFilter, typeFilter, statusFilter, amountFilter].some((value) => value !== 'All');
  const compactFilters = myPoolsLayout && width < MY_POOLS_SUMMARY_WIDTH;
  const ledgerFilters: FilterColumn[] = [
    { label: 'Time', active: dateFilter !== 'All', groups: [{ label: 'Period', value: dateFilter, options: ['All', 'Today', 'Last 7 days', 'This Month', 'This Year'], onChange: setDateFilter }] },
    { label: 'Status', active: statusFilter !== 'All', groups: [{ label: 'Status', value: statusFilter, options: statusOptions, onChange: setStatusFilter }] },
    { label: 'Transaction', active: typeFilter !== 'All', groups: [
      { label: 'Type', value: typeFilter, options: ['All', 'Deposit', 'Withdrawal', 'Transfer', 'Swap', 'Exit'], onChange: setTypeFilter },
    ] },
    ...(assetOptions.length > 1 ? [{ label: 'Asset', active: assetChoice.size > 0, groups: [multiFilterGroup('Asset', assetOptions, assetChoice, setAssetChoice)] }] : []),
    { label: 'Amount', active: amountFilter !== 'All' || amountSort !== 'Newest first', groups: [
      { label: 'Sort', value: amountSort, options: AMOUNT_SORTS, onChange: (value) => setAmountSort(value as AmountSort) },
      { label: 'Value in USD', value: amountFilter, options: ['All', '< $100', '$100 - $1K', '$1K - $10K', '> $10K'], onChange: setAmountFilter },
    ] },
    { label: 'Details', active: chainFilter.size > 0 || !!detailsSearch.trim(), groups: [multiFilterGroup('Network',
      chainFilterOptions.map((option) => option.label),
      new Set(chainFilterOptions.filter((option) => chainFilter.has(option.id)).map((option) => option.label)),
      (labels) => setChainFilter(new Set(chainFilterOptions.filter((option) => labels.has(option.label)).map((option) => option.id))))] },
  ];
  const emptyPersonalHeader = !!mineBody || personalLedger && scopedTransactions.length === 0 && (lockedEmpty || !emptyFeedLoading);
  const filterButton = showFilterControls && !emptyPersonalHeader && !lockedEmpty && compactFilters && <LedgerFilterButton label="Transaction filters" expanded={filtersExpanded}
    activeCount={[dateFilter !== 'All', statusFilter !== 'All', typeFilter !== 'All', amountFilter !== 'All' || amountSort !== 'Newest first', assetChoice.size > 0, chainFilter.size > 0 || !!detailsSearch.trim()].filter(Boolean).length}
    onPress={() => setFiltersExpanded(value => !value)} />;
  const Frame = embedded ? View : Card;
  return (<>
    <Frame
      {...(embedded ? {} : { noPadding: true, overflowVisible: true })}
      className={ledgerCard ? `z-[80] ${cardPadding.className} pt-[14px] pb-[8px]` : "z-[80]"}
      ref={ledgerCard ? cardRef : undefined}
      onLayout={ledgerCard ? measureCard : undefined}
    >
      {/* Header. Embedded: no divider and no horizontal padding, so the scope
          toggle and filters line up with the host's own header text. */}
      <View ref={personalHeader} tabIndex={-1} style={/* nw-keep(platform-css): Web focus scrolling clears the fixed header. */ Platform.OS === 'web' ? { scrollMarginTop: 88 } as ViewStyle : undefined}
        className={`z-[99999] ${ledgerCard ? CARD_TOOLBAR_GAP : myPoolsLayout ? '' : 'gap-[16px]'} overflow-visible ${
          embedded
            ? (myPoolsLayout ? 'pb-0' : 'pb-[12px]')
            : ledgerCard ? 'pb-0' : `border-b p-[16px] ${collapsed ? 'border-b-transparent' : 'border-b-border-light'}`
        }`}
      >
        {/* Skipped entirely when it would be empty (embedded host, toggle
            hidden): an empty row still costs the header's 16px gap above the
            filters. */}
        {(!embedded || (ledgerCard && compactFilters && showFilterControls) || showScopeToggle) && (
        <View className={`${ledgerCard ? CARD_TOOLBAR_ROW : 'flex-row flex-wrap items-center'} gap-[8px]`}>
          {!embedded && (
            <View className="flex-row items-center gap-[6px]">
              <CardTitle>{fixedScope === 'all' ? 'All transactions' : 'Transactions'}</CardTitle>
              {countBadge}
            </View>
          )}
          <View className="ml-auto max-w-full flex-row flex-wrap items-center justify-end gap-[8px]">
          {ledgerCard && filterButton}
          {ledgerCard && filtersActive &&
            <View><ClearFiltersButton testID="my-pools-clear-filters" onPress={clearFilters} /></View>}
          {showScopeToggle && (
            <SegmentedTabGroup accessibilityLabel="Transaction scope" className="gap-[4px]">
              {(['mine', 'all'] as const).map(scope => <ActionTabButton key={scope} staticThumb dense compact={compactScope} narrow={compactScope} roomy={!compactScope} selected={scopeTab === scope}
                onPress={() => setChoice({ key: scopeKey, scope })} accessibilityLabel={scope === 'mine' ? 'My transactions' : 'All transactions'}>
                {scope === 'mine' ? 'Mine' : 'All'}
              </ActionTabButton>)}
            </SegmentedTabGroup>
          )}
          {(!embedded || ledgerCard) && signInAction}
          </View>
        </View>
        )}
        {myPoolsLayout && !ledgerCard && <LedgerHeadingRow>
          {heading && <View className="flex-row items-center gap-[8px]">{heading}{countBadge}</View>}
          <View className="ml-auto flex-row items-center gap-[6px]">
          {filterButton}
          {filtersActive &&
            <ClearFiltersButton testID="my-pools-clear-filters" onPress={clearFilters} />}
          {embedded && signInAction}
          </View>
        </LedgerHeadingRow>}
        {emptyPersonalHeader && <EmptyTransactionHeader width={width} outset={outsetEmptyHeader} />}
        {showFilterControls && !emptyPersonalHeader && myPoolsLayout && !lockedEmpty && (!compactFilters || filtersExpanded) && <MyPoolsColumnFilters width={width} search={detailsSearch} onSearch={setDetailsSearch}
          groups={phoneFilters ? phoneFilterColumns(ledgerFilters) : ledgerFilters} />}
        {!myPoolsLayout && showFilters && !collapsed && (
          /* The filter GROUP owns the row's slack and wraps inside itself, so a
              fifth filter (Chain) or a long selected label ("Chain: Ethereum,
              Optimism") pushes a filter onto a second line instead of pushing
              Reset filters out of the card. RN flex children are flexShrink:0
              (react-native-web's View base style), so without `flex-1` the group
              keeps its one-line max-content width (472px at "All", 750px with real
              selections) and overflow-visible lets the excess spill: 71px past the
              split panel at the width where showFilters (>=550) first turns the row
              on — showFilters gates on the PANEL width, but the row only gets that
              minus 42-68px of chrome, so there is a band (window ~1058-1128 on the
              split panel) where the row renders at a width it cannot fit.
              Wrapping must live on the GROUP, not the row — moving only Reset to a
              second line still overflows once the five filters alone outgrow the
              744px the split panel can ever give them.
              Reset stays shrink-0 at its natural width; h-[20px] + justify-center
              (20px = the chevron box, i.e. the first filter line's height) holds it
              on line one, so the wrapped case doesn't drag it down and the
              unwrapped case is pixel-identical to before. */
          <View className="flex-row items-start justify-between gap-[12px] overflow-visible">
            <View className="flex-1 flex-row flex-wrap items-center gap-x-[20px] gap-y-[10px] overflow-visible">
              {/* Date Filter */}
              {/* Only the OPEN filter takes the high z-index (DROPDOWN_ZINDEX_PATTERN.md
                  §3/§5, same conditional the pool-page table uses on its rows). With the
                  group wrapping, equal-z siblings resolve by DOM order, so a filter that
                  lands on the second line would paint over — and swallow the taps meant
                  for — an open first-line menu. */}
              <View className={`relative overflow-visible ${openFilter === 'date' ? 'z-[99999]' : 'z-[1]'}`}>
                <Pressable className="interaction-feedback -mx-[6px] flex-row items-center gap-[4px] rounded-control px-[6px]" onPress={() => setOpenFilter(openFilter === 'date' ? null : 'date')}>
                  <Text className="font-pp-regular text-[12px] text-text-secondary">Date: {dateFilter}</Text>
                  {/* nw-keep(data-color): chevron glyph color is a theme token into the SVG-icon color prop (no className path) */}
                  <FilterIndicator expanded={openFilter === 'date'} color={colors.textSecondary} />
                </Pressable>
                {openFilter === 'date' && (
                  <>
                    {/* nw-keep(platform-css): web-only position:fixed full-viewport tap-catcher (RN-Web only) */}
                    <Pressable className="bottom-0 left-0 right-0 top-0 z-[9998]" style={WEB_FIXED_POSITION} onPress={closeFilter} />
                    <MenuSurface
                      className="absolute left-0 top-[28px] z-[99999] min-w-[160px]  p-[6px]"
                      // nw-keep(platform-css): the shared dropdown shadow (web box-shadow, native elevation)

                    >
                      {['All', 'Today', 'Last 7 days', 'This Month', 'This Year'].map((opt) => (
                        <Pressable key={opt} className="flex-row items-center rounded-control px-[12px] py-[10px] interaction-surface" onPress={() => { setDateFilter(opt); closeFilter(); }}>
                          <Text className="font-pp-regular text-[14px] text-text">{opt}</Text>
                        </Pressable>
                      ))}
                    </MenuSurface>
                  </>
                )}
              </View>
              {/* Type Filter */}
              <View className={`relative overflow-visible ${openFilter === 'type' ? 'z-[99999]' : 'z-[1]'}`}>
                <Pressable className="interaction-feedback -mx-[6px] flex-row items-center gap-[4px] rounded-control px-[6px]" onPress={() => setOpenFilter(openFilter === 'type' ? null : 'type')}>
                  <Text className="font-pp-regular text-[12px] text-text-secondary">Type: {typeFilter}</Text>
                  {/* nw-keep(data-color): chevron glyph color is a theme token into the SVG-icon color prop (no className path) */}
                  <FilterIndicator expanded={openFilter === 'type'} color={colors.textSecondary} />
                </Pressable>
                {openFilter === 'type' && (
                  <>
                    {/* nw-keep(platform-css): web-only position:fixed full-viewport tap-catcher (RN-Web only) */}
                    <Pressable className="bottom-0 left-0 right-0 top-0 z-[9998]" style={WEB_FIXED_POSITION} onPress={closeFilter} />
                    <MenuSurface
                      className="absolute left-0 top-[28px] z-[99999] min-w-[160px]  p-[6px]"
                      // nw-keep(platform-css): the shared dropdown shadow (web box-shadow, native elevation)

                    >
                      {['All', 'Deposit', 'Withdrawal', 'Transfer', 'Swap', 'Exit'].map((opt) => (
                        <Pressable key={opt} className="flex-row items-center rounded-control px-[12px] py-[10px] interaction-surface" onPress={() => { setTypeFilter(opt); closeFilter(); }}>
                          <Text className="font-pp-regular text-[14px] text-text">{opt}</Text>
                        </Pressable>
                      ))}
                    </MenuSurface>
                  </>
                )}
              </View>
              {/* Amount Filter */}
              <View className={`relative overflow-visible ${openFilter === 'amount' ? 'z-[99999]' : 'z-[1]'}`}>
                <Pressable className="interaction-feedback -mx-[6px] flex-row items-center gap-[4px] rounded-control px-[6px]" onPress={() => setOpenFilter(openFilter === 'amount' ? null : 'amount')}>
                  <Text className="font-pp-regular text-[12px] text-text-secondary">Amount: {amountFilter}</Text>
                  {/* nw-keep(data-color): chevron glyph color is a theme token into the SVG-icon color prop (no className path) */}
                  <FilterIndicator expanded={openFilter === 'amount'} color={colors.textSecondary} />
                </Pressable>
                {openFilter === 'amount' && (
                  <>
                    {/* nw-keep(platform-css): web-only position:fixed full-viewport tap-catcher (RN-Web only) */}
                    <Pressable className="bottom-0 left-0 right-0 top-0 z-[9998]" style={WEB_FIXED_POSITION} onPress={closeFilter} />
                    <MenuSurface
                      className="absolute left-0 top-[28px] z-[99999] min-w-[160px]  p-[6px]"
                      // nw-keep(platform-css): the shared dropdown shadow (web box-shadow, native elevation)

                    >
                      {['All', '< $100', '$100 - $1K', '$1K - $10K', '> $10K'].map((opt) => (
                        <Pressable key={opt} className="flex-row items-center rounded-control px-[12px] py-[10px] interaction-surface" onPress={() => { setAmountFilter(opt); closeFilter(); }}>
                          <Text className="font-pp-regular text-[14px] text-text">{opt}</Text>
                        </Pressable>
                      ))}
                    </MenuSurface>
                  </>
                )}
              </View>
              {/* Status Filter */}
              <View className={`relative overflow-visible ${openFilter === 'status' ? 'z-[99999]' : 'z-[1]'}`}>
                <Pressable className="interaction-feedback -mx-[6px] flex-row items-center gap-[4px] rounded-control px-[6px]" onPress={() => setOpenFilter(openFilter === 'status' ? null : 'status')}>
                  <Text className="font-pp-regular text-[12px] text-text-secondary">Status: {statusFilter}</Text>
                  {/* nw-keep(data-color): chevron glyph color is a theme token into the SVG-icon color prop (no className path) */}
                  <FilterIndicator expanded={openFilter === 'status'} color={colors.textSecondary} />
                </Pressable>
                {openFilter === 'status' && (
                  <>
                    {/* nw-keep(platform-css): web-only position:fixed full-viewport tap-catcher (RN-Web only) */}
                    <Pressable className="bottom-0 left-0 right-0 top-0 z-[9998]" style={WEB_FIXED_POSITION} onPress={closeFilter} />
                    <MenuSurface
                      className="absolute left-0 top-[28px] z-[99999] min-w-[160px]  p-[6px]"
                      // nw-keep(platform-css): the shared dropdown shadow (web box-shadow, native elevation)

                    >
                      {/* The (i) is a SIBLING of the option, not a child of
                          it: nested inside, reading the hint on a touch device
                          would also apply the filter and close the menu. */}
                      {statusOptions.map((opt) => (
                        <View key={opt} className="flex-row items-center justify-between gap-[8px] rounded-control px-[12px] interaction-surface">
                          <Pressable className="flex-1 flex-row items-center py-[10px]" onPress={() => { setStatusFilter(opt); closeFilter(); }}>
                            <Text className="font-pp-regular text-[14px] text-text">{opt}</Text>
                          </Pressable>
                          {STATUS_FILTER_HINTS[opt] ? (
                            <HoverHint hint={STATUS_FILTER_HINTS[opt]} testID={`status-filter-hint-${opt}`}>
                              {/* nw-keep(data-color): glyph colour is a runtime theme token (vector-icon sink) */}
                              <AppIcon name="info-circle" size={13} color={colors.textMuted} />
                            </HoverHint>
                          ) : null}
                        </View>
                      ))}
                    </MenuSurface>
                  </>
                )}
              </View>
              {/* Chain Filter — only when the feed actually spans 2+ chains */}
              {chainFilterOptions.length >= 2 && (
                <BlockchainFilter
                  open={openFilter === 'chain'}
                  onToggle={() => setOpenFilter(openFilter === 'chain' ? null : 'chain')}
                  onClose={closeFilter}
                  options={chainFilterOptions}
                  selected={chainFilter}
                  onChange={setChainFilter}
                />
              )}
            </View>
            <Pressable className="h-[20px] shrink-0 justify-center" onPress={clearFilters}>
              <Text className="font-pp-regular text-[14px] text-text-muted underline">
                Reset filters
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* Table */}
      {collapsed ? null : mineBody || (
      <View className={`z-[1] overflow-visible ${myPoolsLayout ? (width < MY_POOLS_SUMMARY_WIDTH ? 'py-0' : 'pt-[6px] pb-0') : 'py-[8px]'} ${myPoolsLayout ? 'px-0' : 'px-[16px]'}`}>
        {/* No column headers: the activity feed is a LIST, not a table — each
            row is self-describing (type + direction glyph, asset mark, amount),
            which is what removes the wrapping problem a dense grid created. */}

        {/* Activity feeds down (DEV-808): exit still works from chain data. */}
        {scopeTab === 'mine' && activityUnavailable && hasExitableNote && !evmViewOnly && (
          <View className="flex-row items-center gap-[8px] border-b border-b-border-light px-[8px] py-[10px]">
            <Text className="flex-1 font-pp-regular text-[12px] text-text-secondary">
              Activity is unavailable right now. You can still exit your notes to this wallet.
            </Text>
            <Pressable
              className={COMPACT_INK_BUTTON}
              accessibilityRole="button"
              accessibilityLabel="Exit a note"
              onPress={openExitWithoutActivity}
            >
              <Text className="font-pp-medium text-[12px] text-button-primary-text">
                Exit a note
              </Text>
            </Pressable>
          </View>
        )}

        {/* Honest empty state (no fall-back to the global feed in the personal
            scope). Filter-empty is distinguished from scope-empty: filters
            apply AFTER scoping, so "no transactions for this wallet" would be
            wrong when the wallet has history the filters exclude. */}
        {transactions.length === 0 && !(scopeTab === 'mine' && sessionLocked) && (
          <View className={emptyState && !emptyFeedLoading && !publicFeedUnavailable && scopedTransactions.length === 0 ? 'w-full' : 'min-h-[88px] items-center justify-center gap-[8px] py-[28px]'}>
            {emptyFeedLoading ? (
              <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading transaction history" className="w-full">
                <View aria-hidden importantForAccessibility="no-hide-descendants" className="flex-row items-center gap-[12px]">
                  <View aria-hidden className="h-[32px] w-[32px] shrink-0" />
                  <View className="flex-1 gap-[8px]"><Skeleton width={80} height={12} /><Skeleton width={56} height={8} /></View>
                  <View className="items-end gap-[8px]"><Skeleton width={72} height={12} /><Skeleton width={48} height={8} /></View>
                </View>
              </View>
            ) : publicFeedUnavailable ? (
              <Text className="font-pp-sans text-[13px] text-text-secondary">Transaction history is temporarily unavailable.</Text>
            ) : scopedTransactions.length === 0 ? (
              emptyState ?? <Text className="font-pp-regular text-[13px] text-text-muted">
                {EMPTY_STATE_COPY.transactions}
              </Text>
            ) : (
              <>
                <Text className="font-pp-regular text-[13px] text-text-muted">
                  {EMPTY_STATE_COPY.filteredTransactions}
                </Text>
                <Pressable onPress={clearFilters}>
                  <Text className="font-pp-medium text-[13px] text-text underline">
                    Reset filters
                  </Text>
                </Pressable>
              </>
            )}
          </View>
        )}

        {/* Stable keys preserve each row when another transaction arrives. */}
        {transactions.map((tx, index) => {
          const rowKey = rowKeys[index];
          const baseNormalizedType = tx.type.charAt(0).toUpperCase() + tx.type.slice(1);
          const feeAmountRow = isFeeAmountRow(tx);
          const transfer = baseNormalizedType === 'Transfer' ? decodeTransfer(tx) : null;
          const direction = transfer?.direction ?? null;
          // A deposit this wallet made FOR SOMEONE ELSE must not read as an
          // ordinary Deposit. It is in the My list so the payer can find their
          // own payment and re-copy the recipient's claim link, but the money
          // is not theirs any more, and a row saying plain "Deposit" in their
          // own list says the opposite (Pat, 2026-09-16). Same shape as the
          // Transfer In / Transfer Out split directly above.
          const authoredDeposit = isDepositAuthoredByMe(tx);
          const normalizedType = rowTypeLabel({ ...tx, type: baseNormalizedType, direction: direction ?? undefined, authored: authoredDeposit, scope: scopeTab });
          // A Swap row's output is a deposit of this account: ownership, the
          // fund actions and fully-spent read it, on its own chain and lineage.
          const swapRow = isSwapRow(tx) ? tx : null;
          const depositTx = swapRow ? swapOutputDepositView(swapRow) : tx;
          const isFullySpent = isDepositFullySpent(depositTx);
          // Once a deposit lineage is fully spent (withdrawn or
          // ragequit), drop the original status hue on the type pill
          // and use the neutral Exit grey to match the status icon.
          // Without this the pending-orange pill lingers next to the
          // exit icon and reads as "still in flight".


          // A stranger's transfer reads "Private", with the shield on its
          // counterparty line — we have no decryptable data for it, by design.
          const transferTokenAmount = transfer?.tokenAmount ?? null;
          const transferUsd = transfer?.usd ?? null;
          const ledgerStatus = transactionLedgerStatus(tx, isFullySpent);
          const statusDescription = !swapRow && !isFullySpent && tx.fundsState && tx.fundsReason && tx.fundsState !== 'ready'
            ? `${ledgerStatus?.label}. ${FUNDS_REASON_COPY[tx.fundsReason]}`
            : ledgerStatus?.label;
          // A transfer WE sent has its payee written down locally, in one of two
          // places: the Send flow stamps sent-transfers, and paying a payment
          // request stamps paid-requests. Reading only the first showed "?" on
          // every payment-request payment, and a tester read his own payment as
          // someone else's transaction and reported the money missing (Mike,
          // 2026-08-26). tx.address is the last resort: the row builder fills it
          // from the same stores, and a stranger's transfer legitimately has no
          // recipient we can know.
          const shortAddr = (a: string) => (a.length >= 10 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);
          // A self-transfer paid this account: its address, as a Deposit shows.
          const transferPayee = scopeTab === 'all' || tx.type !== 'Transfer'
            ? null
            : direction === 'self'
              ? (ownAddress ?? null)
              : (rowPayee(tx.txHash) ?? (tx.fullAddress || null));
          // Someone else's transfer has a counterparty nobody can know: it is
          // PRIVATE, not unknown, so it wears the shield the rest of the app
          // uses for privacy rather than a bare "?" that reads like missing
          // data (Pat, 2026-08-26). My own transfer is not private to me; with
          // no record of the other side on this device the line shows only
          // the date.
          // Until my spends on the row's chain are classified, a Transfer with
          // no direction may still be mine: it is not known to be private yet.
          const transferResolving = tx.type === 'Transfer' && !direction
            && data.ownTransfersPendingChainIds.includes(tx.chainId);
          const counterpartyPrivate = tx.type === 'Transfer' && (scopeTab === 'all' || (!transferPayee && !direction && !transferResolving));
          const counterparty = tx.type === 'Transfer'
            ? (transferPayee ? shortAddr(transferPayee) : '')
            : tx.fullAddress ? shortAddr(tx.fullAddress) : tx.address;
          const rowDate = tx.timestamp > 0 ? formatShortDate(tx.timestamp) : '';
          const rowTime = formatShortTime(tx.timestamp);
          const dateTime = [rowDate, rowTime].filter(Boolean).join(' ');
          const metaLine = [counterparty, dateTime].filter(Boolean).join(' \u00B7 ');

          // Token amount leads, fiat sits underneath it.
          //
          // A stranger's transfer has no decryptable value, and that is the
          // privacy guarantee working — not missing data. It says so once, in
          // words, where the figure would be: the shield already carries the
          // point in the counterparty slot, and an icon where a number belongs
          // reads as a glitch (Pat's call, 2026-08-26). The fiat line stays
          // empty rather than repeating it. Matches the detail panel, which has
          // always said "Address: Private" for this row.
          // A fee-amount row is fee-scale by definition, and formatTokenBalance
          // rounds to 4 decimals for ETH. Pat's anchor fee (0.000539379930021)
          // and the balance it left behind (0.00046) BOTH printed as "0.0005",
          // so one screen showed the same number twice for two different
          // quantities. formatFeeUnits exists for exactly this and says so in
          // its own comment; it is scoped to this row rather than widening the
          // shared balance formatter, which would make ordinary balances long.
          // A share amount prints as the underlying it is worth at the live rate
          // ("30.00 USDC", hint "held as ppUSDC"); the share count is the
          // fallback until the rate has been read. Fee-amount rows keep their asset.
          const shareRate = isShareSymbol(tx.asset) ? rateFor(tx.chainId, tx.tokenAddress) : undefined;
          // Always the UNDERLYING's name, converted when the rate is in and
          // marked approximate while it is not. The old fallback printed the
          // share count under the SHARE's name, so a 49.913840 USDC deposit
          // read "49.87911 ppUSDC" on the public feed and looked like a fee had
          // been taken (Pat, 2026-09-12).
          const amountText = (n: number) => balanceDisplay(n, tx.asset, tx.chainId, tx.tokenAddress).text;
          // A consolidation leads with its note counts, as the consolidation
          // panel does, and keeps the fee on the line underneath.
          const exactFeeText = feeAmountRow
            ? balanceDisplay(formatUnits(feeRowWei(tx), getTokenMetadata(tx.tokenAddress, tx.chainId).decimals ?? 18), tx.asset, tx.chainId, tx.tokenAddress).text
            : '';
          const consolidationText = consolidationHeadline(tx);
          // A two-leg row reads as the action widget does: what left, then what
          // arrived, each in the units its own row would use. A phone row puts
          // the arrival on the second line, so the type keeps its width.
          const legText = (leg: SwapLeg) => {
            return balanceDisplay(leg.tokenAmount, leg.asset, leg.chainId, leg.tokenAddress).text;
          };
          const legs = myPoolsLayout ? null : swapLegTexts(tx, legText);
          const legsText = legs && (compactRows ? legs.from : `${legs.from} \u2192 ${legs.to}`);
          const stackedLegs = !!legs && compactRows;
          const rowTokenText = feeAmountRow
            ? consolidationText ?? exactFeeText
            : legsText
              ? legsText
            : tx.type === 'Transfer'
              ? (transferTokenAmount !== null ? amountText(transferTokenAmount) : transferResolving ? TRANSFER_RESOLVING_COPY : 'Private')
              : amountText(tx.tokenAmount);
          // The dollar line follows the same converted quantity as the amount above it.
          const shareUsd = (n: number): string | null => {
            if (!shareRate) return null;
            const price = underlyingPriceFor(shareRate, data.priceMap);
            return price > 0 ? formatUsd(shareNumberAsUnderlying(n, shareRate) * price) : null;
          };
          const rowUsdText = stackedLegs
            ? legs.to
            : consolidationText
            ? `Fee ${exactFeeText}`
            : feeAmountRow
              ? tx.value
            // A share's dollar line waits for its rate, like the amount above it (DEV-621).
            : isShareSymbol(tx.asset) && !shareRate && (tx.type !== 'Transfer' || transferTokenAmount !== null)
              ? LOADING_FIGURE
            : tx.type === 'Transfer'
            ? (transferTokenAmount !== null && shareRate
                ? (shareUsd(transferTokenAmount) ?? '')
                : transferUsd !== null
                  ? formatUsd(transferUsd)
                  : '')
            // A real amount priced at $0 means no price feed (testnet XLM), not a worthless deposit.
            : (shareRate ? (shareUsd(tx.tokenAmount) ?? '') : (tx.usdValue === 0 && tx.tokenAmount > 0 ? '' : tx.value));

          const rowMenuItems = () => {
            // A cross-chain output still delivering is only a prepared note: not
            // in the destination pool yet, so nothing can act on it.
            const ownsOutput = isDepositMine(depositTx);
            // A pool page pins the selection to its pool's chain, so it cannot
            // switch to act on a swap output that lives on another chain.
            const isMine = ownsOutput && !swapRow?.swapOut.delivering
              && (chainScope === undefined || depositTx.chainId === chainScope);
            // At risk disables Withdraw (the ASP set will not prove it) but keeps
            // Exit: ragequit is the escape hatch for exactly these deposits.
            const incoming = stellarIncomingActions(tx, notesByChain.get(tx.chainId) ?? [], stellarWalletAddress);
            const incomingInScope = chainScope === undefined || tx.chainId === chainScope;
            const canWithdraw = (incomingInScope && incoming.canWithdraw) || depositTx.status === 'completed' && depositTx.fundsState !== 'at_risk' && !isFullySpent && isMine;
            const canExit = (incomingInScope && incoming.canExit) || (depositTx.status === 'completed' || depositTx.status === 'pending' || depositTx.fundsState === 'at_risk') && !isFullySpent && isMine;
            // The note backup is the EVM account export; a Stellar note is not in it.
            const canExportNote = isMine && depositTx.type === 'Deposit' && depositTx.chainId !== STELLAR_TESTNET_ID;
            return buildMenuItems(tx, { canWithdraw: canWithdraw && !evmViewOnly, canExit: canExit && !evmViewOnly, canExportNote }, depositTx, rowKey);
          };
          if (phoneRows) {
            const detailActions = () => rowMenuItems().filter((item) => item.key !== 'view' && item.key !== 'explorer' && !(myPoolsLayout && item.key === 'origin'));
            rowActions.set(`row:${rowKey}`, detailActions);
            if (tx.txHash && !rowActions.has(`tx:${tx.txHash.toLowerCase()}`)) rowActions.set(`tx:${tx.txHash.toLowerCase()}`, detailActions);
          }
          if (myPoolsLayout) {
            const pair = rowLegs(tx);
            const leg = (value: SwapLeg, walletLeg: boolean) => {
              const view = balanceDisplay(value.tokenAmount, value.asset, value.chainId, value.tokenAddress);
              const usd = isShareSymbol(value.asset) ? view.usd : value.usdValue;
              return {
                walletTokenAddress: walletLeg ? value.tokenAddress : undefined,
                asset: value.asset, chainId: value.chainId,
                amount: cardAmount(view.text),
                usd: cardAmount(view.loading ? LOADING_FIGURE : usd > 0 || value.tokenAmount === 0 ? formatUsd(usd) : ''),
              };
            };
            const legs = pair && { from: leg(pair.from, pair.fromApprox), to: leg(pair.to, !!tx.receivedAs) };
            const summary = width < MY_POOLS_SUMMARY_WIDTH;
            const amount = legs ? <MyPoolsSwapAmounts width={width} {...legs} /> : <LedgerAmount summaryColumn={summary} intrinsic={summary} compact={phone} icon={summary
              ? <TokenNetworkIcon symbol={tx.asset} chainId={tx.chainId} size={phone ? 24 : undefined} />
              : <PoolAssetLink asset={tx.asset} chainId={tx.chainId} />} amount={cardAmount(rowTokenText)} usd={cardAmount(rowUsdText)} />;
            const route = transactionPrivacyRoute(tx);
            const localPayee = scopeTab === 'mine' && tx.type === 'Transfer' ? rowPayee(tx.txHash) ?? (keysReady && direction === 'out' ? provisionalPayee(tx.chainId, tx.tokenAddress, data.transactOutputsByTx?.get(tx.txHash.toLowerCase())) : null)
              : tx.type === 'Withdrawal' ? findWithdrawRecipientIn(payouts, tx.txHash, tx.chainId) : null;
            const party = transactionParty(tx, direction, localPayee, scopeTab, ownAddress, data.ownTransfersPendingChainIds.includes(tx.chainId), networkDisplayName);
            const detailsLabel = swapRow ? 'Route' : party?.label ?? (tx.type === 'Deposit' ? 'From' : 'Address');
            const detailsAddress = swapRow ? undefined : party ? party.address : (counterparty ? transferPayee || tx.fullAddress || undefined : undefined);
            const details = swapRow ? swapRouteLabel(swapRow, data.swapRouteKinds)
              : detailsAddress ? shortAddr(detailsAddress)
              : party?.value || counterparty || (tx.type === 'Transfer' ? transferResolving ? LOADING_FIGURE : 'Private transfer' : 'Address unknown');
            return <MyPoolsTransactionRow key={rowKey} width={width} date={rowDate} time={rowTime} onOpen={() => openDetail(tx, rowKey)}
              title={myPoolsTransactionTitle(normalizedType)} route={route} status={ledgerStatus} amount={amount} pair={!!legs}
              network={pair && pair.from.chainId !== pair.to.chainId
                ? [pair.from, pair.to].map(leg => getChainConfig(leg.chainId)?.displayName ?? String(leg.chainId)).join(' → ')
                : getChainConfig(tx.chainId)?.displayName ?? tx.chain}
              detailsLabel={detailsLabel} details={details} detailsAddress={detailsAddress}
              menu={<TransactionRowMenu getItems={rowMenuItems} />} />;
          }
          const rowContent = (
            <>
                {/* Left: asset mark, then type over the counterparty/date line.
                    min-w-0 on both this and the inner column is what lets the
                    meta line ellipsize instead of pushing the amount off. */}
                <View className="min-w-0 flex-1 flex-row items-center gap-[12px]">
                  <PoolAssetLink asset={tx.asset} chainId={tx.chainId}><AssetChainMark asset={tx.asset} chain={tx.chain} chainId={tx.chainId} size={28} /></PoolAssetLink>
                  <TransactionStatusMark status={ledgerStatus} description={statusDescription} inline={phoneRows} />
                  <View className="min-w-0 flex-1 gap-[3px]">
                    <View className="flex-row items-start gap-[5px]">
                      {/* A phone row wraps a long type rather than cut it. */}
                      <Text numberOfLines={compactRows ? 2 : 1} className="shrink font-pp-semi-bold text-[14px] leading-[19px] text-text">
                        {normalizedType}
                      </Text>
                    </View>
                    {phoneRows ? null : (
                    <View className="flex-row items-center gap-[4px]">
                    <Text numberOfLines={1} className="min-w-0 shrink font-pp-regular text-[12px] leading-[17px] text-text-muted">
                      {(() => {
                        // Copy control right after the counterparty address —
                        // the copied value is always the FULL address.
                        // Private counterparty: the shield stands in for the
                        // address, followed by the date/time as usual.
                        if (counterpartyPrivate) {
                          return (
                            <>
                              <AppIcon name="shield-check" size={11} color={colors.textMuted} />
                              {dateTime ? ` · ${dateTime}` : ''}
                            </>
                          );
                        }
                        const counterpartyFull = tx.type === 'Transfer'
                          ? (transferPayee ?? null)
                          : (tx.fullAddress || null);
                        if (!counterpartyFull || !counterparty) return metaLine;
                        return (
                          <>
                            <AddressWithExplorer
                              display={counterparty}
                              full={counterpartyFull}
                              href={getExplorerAddressUrl(tx.chainId, counterpartyFull)}
                            />
                            {dateTime ? ` · ${dateTime}` : ''}
                          </>
                        );
                      })()}
                    </Text>
                    </View>
                    )}
                  </View>
                </View>

                {/* Right: token amount over its fiat value, then status + menu. */}
                <View className={`shrink-0 flex-row items-center gap-[4px] overflow-visible ${legs && !feeAmountRow ? 'w-1/2 max-w-[300px]' : ''}`}>
                  <View className={`gap-[2px] ${legs && !feeAmountRow ? 'min-w-0 flex-1 items-start' : 'min-w-[76px] items-end'}`}>
                    {legs && !feeAmountRow ? (
                      <LedgerSwapPair aligned stacked={stackedLegs} compact
                        from={<Text numberOfLines={1} className="font-pp-semi-bold text-[13.5px] leading-[18px] text-text"><FigureText text={legs.from} /></Text>}
                        to={<Text numberOfLines={1} className="font-pp-semi-bold text-[13.5px] leading-[18px] text-text"><FigureText text={legs.to} /></Text>} />
                    ) : (
                      <Text numberOfLines={1} className="font-pp-semi-bold text-[13.5px] leading-[18px] text-text"><FigureText text={rowTokenText} /></Text>
                    )}

                    {(!stackedLegs || feeAmountRow) && (
                      <Text numberOfLines={1} className="font-pp-regular text-[11.5px] leading-[16px] text-text-muted"><FigureText text={rowUsdText} /></Text>
                    )}
                  </View>
                  {phoneRows ? null : (
                  <View className={`relative z-[99999] ${compactRows ? 'w-[32px]' : 'w-[40px]'} items-center justify-center overflow-visible`}>
                    <TransactionRowMenu getItems={rowMenuItems} />
                  </View>
                  )}
                </View>
            </>
          );

          return (
            <View key={rowKey} className="relative z-[1] overflow-visible"
              onLayout={index === 0 ? (e) => { const w = Math.round(e.nativeEvent.layout.width); setRowWidth((prev) => (prev === w ? prev : w)); } : undefined}
            >
              {phoneRows ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${normalizedType} details${ledgerStatus ? `, ${ledgerStatus.label}` : ''}`}
                  testID="transaction-row"
                  onPress={() => openDetail(tx, rowKey)}
                  className="interaction-control flex-row items-center gap-[8px] overflow-visible py-[12px]"
                >
                  {rowContent}
                </Pressable>
              ) : (
                <View testID="transaction-row" className="flex-row items-center gap-[8px] overflow-visible py-[12px]">
                  {rowContent}
                </View>
              )}
              {index < transactions.length - 1 && (
                <View className="relative z-[-1] h-[1px] self-stretch bg-border-light" />
              )}
            </View>
          );
        })}
        {myPoolsLayout && paged && !previewing && totalPages > 1 && <View className="flex-row items-center justify-end">
          <PageControls page={currentPage} pages={totalPages} label="transactions" indicatorTestID="my-pools-page-indicator"
            onPrevious={() => changePersonalPage(currentPage - 1)} onNext={() => changePersonalPage(currentPage + 1)} />
        </View>}
        {hasMore && !previewing && (
          <View className="items-end px-[24px] py-[8px]">
            <NavigationAction alignEnd expanded={initialRows === undefined ? undefined : false}
              label={initialRows === undefined ? 'View all' : showMoreLabel(Math.min(remainingRows, EMBEDDED_LOAD_STEP), remainingRows)}
              onPress={
                initialRows === undefined
                  ? () => router.push('/transactions')
                  // Grow by the fixed step, capped at the paged threshold — the
                  // cap is what flips the table into page-at-a-time mode.
                  : () => setPager({ viewKey, count: Math.min(visibleCount + EMBEDDED_LOAD_STEP, EMBEDDED_PAGED_THRESHOLD), page: 1 })
              }
              testID="transactions-load-more" />
          </View>
        )}
        {!myPoolsLayout && paged && !previewing && totalPages > 1 && (
          <View className="flex-row justify-end px-[16px] py-[8px]">
            <PageControls page={currentPage} pages={totalPages} label="transactions"
              onPrevious={() => setPager({ viewKey, count: visibleCount, page: Math.max(1, currentPage - 1) })}
              onNext={() => setPager({ viewKey, count: visibleCount, page: Math.min(totalPages, currentPage + 1) })} />
          </View>
        )}
      </View>
      )}
    </Frame>
    <TransactionDetailsHost scope={scopeTab} ref={detailHost} data={data} phoneRows={phoneRows} rowActions={rowActions} />
  </>
  );

  function buildMenuItems(
    tx: Transaction,
    flags: { canWithdraw: boolean; canExit: boolean; canExportNote: boolean },
    /** The deposit the fund actions act on: the row itself, or a swap's output. */
    depositTx: Transaction,
    rowKey: string,
  ): TransactionRowMenuItem[] {
    // nw-keep(data-color): every menu-item `icon` below feeds a theme token (or the fixed exit-red
    // literal) into an AppIcon / SVG color prop — non-class sinks, no className path.
    const items: TransactionRowMenuItem[] = [
      {
        key: 'view',
        label: 'View Details',
        icon: <AppIcon name="eye" size={16} color={colors.text} />,
        onPress: () => openDetail(tx, rowKey),
      },
      {
        key: 'explorer',
        label: `View on ${getExplorerName(tx.chainId)}`,
        // DEV-573: red triangle + what opening the explorer gives away.
        icon: <AppIcon name="alert-triangle-filled" size={16} color="#E11D48" />,
        warning: explorerPrivacyText(getExplorerName(tx.chainId)),
        onPress: () => {
          if (tx.txHash) Linking.openURL(getExplorerTxUrl(tx.chainId, tx.txHash));
        },
      },
    ];
    if (flags.canWithdraw) {
      items.push({
        key: 'withdraw',
        label: 'Withdraw',
        icon: <AppIcon name="arrow-up" size={16} color={colors.text} />,
        onPress: () => runOnRowChain('withdraw', depositTx),
      });
    }
    if (flags.canExit) {
      items.push({
        key: 'exit',
        label: 'Exit',
        icon: <RagequitIcon color="#BA6B5D" />,
        onPress: () => runOnRowChain('exit', depositTx),
        color: '#BA6B5D',
      });
    }
    if (flags.canExportNote) {
      items.push({
        key: 'export',
        label: 'Export Note',
        icon: <AppIcon name="download" size={16} color={colors.text} />,
        onPress: () => runOnRowChain('export', depositTx),
      });
    }
    // Audit receipt — a per-transaction partial viewing key. Prefer the
    // sent-payment proof (recipient note captured at send time) over the
    // owned-note proof: for an outgoing transfer the user's NoteManager
    // only holds the change note, which would prove the wrong thing.
    // Falls back to the record a transfer with an unknown relay outcome left
    // before broadcast (DEV-413): under this row's own change note, or, for a
    // send with no change, under its recipient note, which only the public
    // snapshot's outputs for this tx can name.
    // The row's own chain's notes, whichever chain is selected; a swap's
    // output is on the output's chain.
    const rowNotes = notesByChain.get(tx.chainId) ?? [];
    const depositNotes = notesByChain.get(depositTx.chainId) ?? [];
    const rowNoteCommitments = tx.txHash
      ? [
        ...rowNotes
          .filter((n) => String(n.txHash || '').toLowerCase() === tx.txHash.toLowerCase())
          .map((n) => String(n.commitment)),
        ...(data.transactOutputsByTx?.get(tx.txHash.toLowerCase()) ?? []),
      ]
      : [];
    // A Stellar row's hash may be spelled without the 0x its send recorded.
    const sentAudits = tx.chainId === STELLAR_TESTNET_ID && tx.txHash
      ? findBySpelling(tx.txHash, (h) => findSentAuditsForRow(h, rowNoteCommitments), (list) => list.length === 0) ?? []
      : findSentAuditsForRow(tx.txHash, rowNoteCommitments);
    // A swap's own tx also holds the source side's change: its key is the output's.
    const swapLabels = isSwapRow(tx) ? tx.swapOut.labels : null;
    const ownedNote = tx.txHash
      ? depositNotes.find((n) => String(n.txHash || '').toLowerCase() === tx.txHash.toLowerCase()
        && (!swapLabels || swapLabels.includes(hexKey(String(n.label ?? '')))))
      : undefined;
    // For an OUTGOING transfer the only owned note is the change, which would
    // prove the wrong thing. So offer the owned-note key only for non-outgoing
    // rows; an outgoing row needs the send-time recipient disclosure (sentAudit)
    // and otherwise offers no key (covers reconstructed #215 'Sent' rows, which
    // set tx.direction === 'out').
    const isOutgoingTransfer = tx.direction === 'out' || !!findSentTransfer(tx.txHash);
    // A Stellar send to an unregistered account: its one-time link is
    // rebuilt from this device's saved copy (services/stellar/stellar-sent-claims.ts).
    const stellarClaim = tx.chainId === STELLAR_TESTNET_ID && tx.direction === 'out' && stellarWalletAddress
      ? findStellarSentClaim(stellarWalletAddress, tx.txHash)
      : null;
    if (stellarClaim) {
      items.push({
        key: 'stellar-claim-link',
        label: tx.type === 'Deposit' ? 'Recover claim link' : 'Copy payment link',
        icon: <AppIcon name="link" size={16} color={colors.text} />,
        onPress: () => {
          void (async () => {
            const { buildStellarClaimUrl } = await import('@/services/stellar/stellar-claim-url');
            const url = buildStellarClaimUrl(stellarClaim.notes.map((n) => ({ ...n, txHash: stellarClaim.txHash ?? n.txHash })));
            const { copyText } = await import('@/services/copy-text');
            toast(url && (await copyText(url))
              ? { title: 'Payment link copied to your clipboard.' }
              : { title: 'Clipboard is unavailable. Try again with the page focused.', variant: 'destructive' });
          })();
        },
      });
    }
    // DEV-511: a private swap-send to an unregistered recipient. The claim was
    // sealed to this account's viewing key before the relay and keyed by the
    // relayed hash on broadcast; opening it is local, no request. Without a
    // local record (another browser: the row is "Withdrawal via swap", viaSwap)
    // a same-chain send is read from Note ciphertexts already loaded; nothing
    // is fetched on the click.
    const sealedSwapClaims = tx.txHash ? findSealedClaimsForTx(tx.txHash) : [];
    if (sealedSwapClaims.length > 0 || ((tx.sentToOther || (tx.viaSwap && !tx.receivedAs && !tx.delivery)) && tx.txHash && !isDepositRecoverable(tx))) {
      items.push({
        key: 'recover-swap-claim-link',
        label: 'Recover claim link',
        icon: <AppIcon name="cloud-download" size={16} color={colors.text} />,
        onPress: () => {
          void (async () => {
            const km = getCommittedManagers().keystoreManager;
            if (!km) {
              toast({ title: 'Sign in first: the claim link is recovered with your viewing key.', variant: 'destructive' });
              return;
            }
            try {
              const viewingPrivateKey = String(km.getViewingKeyPair().privateKey);
              let url: string | null = null;
              if (sealedSwapClaims.length > 0) {
                const { createCryptoService } = await import('@/services/sdk-runtime');
                const crypto = createCryptoService() as unknown as BackupCryptoLike;
                const claims = sealedSwapClaims
                  .map((sealed) => openSwapSendClaim({ sealed, viewingPrivateKey, crypto }))
                  .filter((c): c is NonNullable<typeof c> => !!c);
                url = buildSentReceiptUrl(claims.map((c) => ({ ...c, txHash: String(tx.txHash) as `0x${string}` })) as never);
              } else {
                // No request: only Note ciphertexts the app already loaded on
                // its own schedule (services/note-ciphertexts.ts). A click must
                // not cause a fetch, or the fetch's timing names this row.
                const { createCryptoService } = await import('@/services/sdk-runtime');
                const crypto = createCryptoService() as unknown as BackupCryptoLike;
                const loaded = noteCiphertextsFor(tx.chainId, String(tx.txHash));
                const claims = claimsFromLoadedCiphertexts({
                  chainId: tx.chainId,
                  txHash: String(tx.txHash),
                  ciphertexts: loaded,
                  open: (c) => decryptBlindDepositBackup({ ...c, viewingPrivateKey, crypto }),
                });
                const outcome = claimRecoveryOutcome({ loadedCiphertexts: loaded.length, claims: claims.length });
                if (outcome !== 'found') {
                  toast(outcome === 'none-needed'
                    ? { title: SWAP_SEND_NO_CLAIM_IN_TX }
                    : { title: 'Still syncing, try again shortly.', variant: 'destructive' });
                  return;
                }
                url = buildRecoveredClaimUrl(claims);
              }
              if (!url) {
                toast({ title: 'Could not rebuild the claim link on this device.', variant: 'destructive' });
                return;
              }
              const { copyText } = await import('@/services/copy-text');
              toast((await copyText(url))
                ? { title: 'Claim link recovered and copied to your clipboard.' }
                : { title: 'Recovered the link but could not copy. Try again with the page focused.', variant: 'destructive' });
            } catch (e) {
              toast({ title: 'Could not recover the claim link right now. Try again in a moment.', variant: 'destructive' });
              console.warn('[transactions] recover swap claim link failed', e instanceof Error ? e.message : String(e));
            }
          })();
        },
      });
    }
    // A Stellar send keeps no EVM receipt: a registered one records its
    // disclosures at send time, a one-time one keeps them in its claim.
    const stellarRow = tx.chainId === STELLAR_TESTNET_ID;
    const proofAudits = sentAudits.length > 0 ? sentAudits : stellarClaimDisclosures(STELLAR_TESTNET_ID, stellarClaim);
    if (proofAudits.length > 0) {
      // Disclosures exist exactly for out-of-band sends (unregistered
      // recipient), so the one-time receipt link is rebuildable here. Valid
      // even after the recipient claimed: importing is idempotent and the
      // import reconcile re-derives the real note status.
      // Not on Stellar: an EVM receipt link does not import there, and a
      // one-time send's own link is the claim link above.
      if (!stellarRow) items.push({
        key: 'receipt-link',
        label: 'Copy payment link',
        icon: <AppIcon name="link" size={16} color={colors.text} />,
        onPress: () => {
          void (async () => {
            // Deliberately keep the rebuilt link's createdAtBlock as the 0x0
            // stub. The import path heals it from the bulk snapshot. A previous
            // version queried getTransactionReceipt/getBlock for sentAudits[0]'s
            // relayed tx hash here, which links this browser to the relayed
            // transfer hash for a convenience optimization only.
            const url = buildSentReceiptUrl(sentAudits);
            if (!url) {
              toast({ title: 'Could not rebuild the payment link on this device.', variant: 'destructive' });
              return;
            }
            // Shared copy helper rather than navigator.clipboard directly:
            // this action is the durable route to an out-of-band payment, and
            // it used to be silently web-only, so a phone could not hand over
            // a link the recipient needed (codex, 2026-09-16).
            const { copyText } = await import('@/services/copy-text');
            if (await copyText(url)) {
              toast({ title: 'Payment link copied to your clipboard.' });
              return;
            }
            toast({ title: 'Clipboard is unavailable. Try again with the page focused.', variant: 'destructive' });
          })();
        },
      });
      items.push({
        key: 'audit-key',
        label: 'Export transaction proof',
        icon: <AppIcon name="shield-check" size={16} color={colors.text} />,
        // One key per recipient note — a multi-lineage send disclosed several.
        onPress: () => launchFromDrawer(drawerHost, () => openAuditExport(proofAudits.map((d) => buildSentPaymentKey(d)))),
      });
    } else if (!stellarRow && isDepositRecoverable(tx) && tx.txHash) {
      // A deposit this wallet made for someone else, with NO local disclosure
      // for it - this browser never saw the send, or its storage is gone. The
      // sender's own on-chain backup (services/blind-deposit-backup.ts) is the
      // durable copy: scan for it with the signed-in viewing key and rebuild
      // the recipient's claim link from what comes back. Eligibility is public
      // authorship (isDepositRecoverable), not this device's stamp, so a new
      // browser gets the item too. No secret recovered is written to storage;
      // the chain is the store and this is a read.
      items.push({
        key: 'recover-claim-link',
        label: 'Recover claim link',
        icon: <AppIcon name="cloud-download" size={16} color={colors.text} />,
        onPress: () => {
          void (async () => {
            const km = getCommittedManagers().keystoreManager;
            if (!km) {
              toast({ title: 'Sign in first: the claim link is recovered with your viewing key.', variant: 'destructive' });
              return;
            }
            try {
              // Committing this keystore already loaded the same session runtime.
              const { createCryptoService } = await import('@/services/sdk-runtime');
              const claims = await recoverBlindDepositClaims({
                chainId: tx.chainId,
                viewingPrivateKey: String(km.getViewingKeyPair().privateKey),
                txHash: tx.txHash,
              }, createCryptoService() as unknown as BackupCryptoLike);
              const url = buildRecoveredClaimUrl(claims);
              if (!url) {
                toast({ title: 'No claim backup found on chain for this deposit.', variant: 'destructive' });
                return;
              }
              // A backup decrypted with my key IS the proof this row paid
              // someone else. Re-stamp it as outgoing (tx hash only, never a
              // secret): that is the record the original browser held, so the
              // row reads Deposit to recipient again and stays out of the payer's
              // balances and counts, instead of an ordinary Deposit whose
              // Withdraw cannot work.
              if (ownAddress) {
                recordOutgoingDeposit({
                  payer: ownAddress.toLowerCase(),
                  chainId: tx.chainId,
                  txHash: String(tx.txHash).toLowerCase(),
                  kind: 'deposit-for',
                  timestamp: Date.now(),
                });
              }
              const { copyText } = await import('@/services/copy-text');
              toast(
                (await copyText(url))
                  ? { title: 'Claim link recovered and copied to your clipboard.' }
                  : { title: 'Recovered the link but could not copy. Try again with the page focused.', variant: 'destructive' },
              );
            } catch (e) {
              toast({ title: 'Could not scan for the claim backup right now. Try again in a moment.', variant: 'destructive' });
              console.warn('[transactions] recover claim link failed', e instanceof Error ? e.message : String(e));
            }
          })();
        },
      });
    } else if (ownedNote && !isOutgoingTransfer) {
      // A Stellar proof is checked against the Stellar pool (services/stellar/stellar-audit-verify.ts).
      items.push({
        key: 'audit-key',
        label: 'Export transaction proof',
        icon: <AppIcon name="shield-check" size={16} color={colors.text} />,
        // The note's own chain: a swap's output is the deposit row's.
        onPress: () => launchFromDrawer(drawerHost, () => openAuditExport(buildOwnedNoteKey(ownedNote as never, depositTx.chainId))),
      });
    }
    // A paid PAYMENT REQUEST (legacy v1): its one-time receipt is rebuildable
    // from the persisted record, so the payer can re-copy it any time - the
    // in-modal copy used to be the only one and died with the first modal
    // reset (Mike, QA 2026-08-25). SDK-native and v2 payments auto-discover
    // and have no receipt, so their rows deliberately offer nothing here.
    const paidRecord = findPaidRequest(tx.txHash);
    if (paidRecord?.requestKind === 'v1' && paidRecord.commitment && paidRecord.label && paidRecord.noteAddressHash) {
      items.push({
        key: 'paid-receipt-link',
        label: 'Copy receipt link',
        icon: <AppIcon name="link" size={16} color={colors.text} />,
        onPress: () => {
          const receipt: PaymentReceiptPayload = {
            kind: 'ppv2-payment-receipt',
            version: 1,
            requestId: paidRecord.requestId,
            chainId: paidRecord.chainId,
            recipientAddress: paidRecord.recipient as `0x${string}`,
            tokenId: paidRecord.tokenAddress as `0x${string}`,
            amount: paidRecord.rawAmount as `0x${string}`,
            noteAddressHash: paidRecord.noteAddressHash as `0x${string}`,
            commitment: paidRecord.commitment as `0x${string}`,
            label: paidRecord.label as `0x${string}`,
            txHash: paidRecord.txHash as `0x${string}`,
            createdAt: new Date(paidRecord.timestamp).toISOString(),
          };
          const url = `${receiptLinkBase()}/receive#${encodePaymentReceiptPayloadForUrl(receipt)}`;
          if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.clipboard) {
            toast({ title: 'Could not copy the receipt link on this device.', variant: 'destructive' });
            return;
          }
          navigator.clipboard.writeText(url)
            .then(() => toast({ title: 'Receipt link copied to your clipboard.' }))
            .catch(() => toast({ title: 'Clipboard is unavailable. Try again with the page focused.', variant: 'destructive' }));
        },
      });
    }
    // Proof of origin — for public withdrawals/exits, prove they're yours and
    // the funds come from a clean (ASP-approved) lineage you control. Only
    // provable when you hold a note in that lineage on this device — make that
    // state obvious rather than failing silently.
    // A Stellar proof is checked against the Stellar pool, like the proof export above.
    if (tx.type === 'Withdrawal' || tx.type === 'Exit') {
      const oType: 'withdraw' | 'exit' = tx.type === 'Exit' ? 'exit' : 'withdraw';
      const provable = canProveOrigin(rowNotes as never, {
        type: oType, txHash: tx.txHash as `0x${string}`, label: (tx.label ?? null) as `0x${string}` | null,
      });
      items.push({
        key: 'origin',
        label: provable ? 'Prove origin' : 'Prove origin. Unavailable',
        icon: <AppIcon name="award" size={16} color={provable ? colors.text : colors.textMuted} />,
        color: provable ? undefined : colors.textMuted,
        onPress: () => {
          if (!provable) {
            // Type-specific: a withdrawal creates a change note the prover
            // needs; an exit consumes a note and creates none, so the proof
            // needs the exact exited note's preimage (usually from imported
            // historical state).
            Alert.alert(
              'Origin can’t be proven here',
              oType === 'exit'
                ? 'Proving an exit needs the exact note it consumed. Sign in with, or import, the account that held that note.'
                : 'You don’t hold this withdrawal’s change note on this device. Connect or import the wallet that does to prove its origin.',
            );
            return;
          }
          const proof = buildOriginProofForTarget({
            chainId: tx.chainId,
            notes: rowNotes as never,
            target: {
              type: oType,
              txHash: tx.txHash as `0x${string}`,
              label: (tx.label ?? null) as `0x${string}` | null,
              // A Stellar withdrawal row names no recipient.
              recipient: (tx.fullAddress || undefined) as `0x${string}` | undefined,
              value: tx.rawAmount,
              tokenId: tx.tokenAddress as `0x${string}`,
            },
          });
          if (proof) launchFromDrawer(drawerHost, () => openOriginProof(proof));
        },
      });
    }
    return items;
  }
}
