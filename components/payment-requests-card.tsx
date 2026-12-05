import { DisclosureBody } from '@/components/ui/disclosure-body';
import { LedgerAmount, LedgerTimestamp } from '@/components/ui/asset-ledger';
import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { PageControls } from '@/components/ui/page-controls';
import { DialogText } from '@/components/ui/dialog-typography';
import { ActionTabButton, SegmentedTabGroup, SecondaryButton } from '@/components/ui/action-controls';
import { InlineAction } from '@/components/ui/inline-action';
import { FigureText } from '@/components/ui/share-figure';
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
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, Share, View } from 'react-native';

import { TokenNetworkIcon } from '@/components/ui/token-network-icon';

import { Card, CardDisclosureHeader } from '@/components/ui/card';
import { useCollapsed } from '@/hooks/use-collapsed';
import { useNotes } from '@/hooks/use-notes';
import { useSessionChainId } from '@/hooks/use-session-chain-id';
import { findOwnAction } from '@/services/own-actions-store';
import { paidSessionRequestIds, type ReceivedNoteLike } from '@/services/session-request-fulfillment';
import { usePaymentRequestBackupModal } from '@/components/payment-request-backup-modal-provider';
import { useAccountRecoveryModal } from '@/components/account-recovery-modal-provider';
import { isStellarAccountAddress, stellarBlindRequestId } from '@/services/stellar/stellar-request';
import { usePaymentRequestModal } from '@/components/payment-request-modal-provider';
import { useRequestOwner } from '@/hooks/use-request-owner';
import { paginate } from '@/services/paginate';
import { exportAllPaymentRequests } from '@/services/payment-request-recovery';
import {
  buildPaymentRequestRows,
  type PaymentRequestListRow,
} from '@/services/payment-request-list';
import { listStoredPaymentRequests } from '@/services/payment-requests';
import { listSessionPaymentRequests, type SessionPaymentRequest } from '@/services/session-payment-requests';
import { formatUnits } from 'viem';
import {
  getPaymentRequestRevision,
  subscribePaymentRequestRevision,
} from '@/services/payment-request-revision';
import { getKnownTokenMetadata, getTokenMetadata, isStablecoin } from '@/config/tokens';
import { getChainConfig, STELLAR_TESTNET_ID } from '@/config/chains';
import { STELLAR_XLM } from '@/config/stellar-deployment';
import { PAY_URL_BASE } from '@/config/env';
import { isShareSymbol } from '@/services/share-display';
import { formatUsd } from '@/services/format-fiat';
import { priceFromMap } from '@/services/price-map-merge';
import { shareNumberAsUnderlying, underlyingPriceFor } from '@/services/share-rates';
import { usePools } from '@/components/pools-provider';
import { useShareRates } from '@/hooks/use-share-rates';
import { formatShortDate, formatShortTime } from '@/services/display-date';
import { useStellarSession } from '@/hooks/use-stellar-session';
import { stellarReceivedNotes } from '@/services/stellar-activity';
import { Pill, type PillTone } from '@/components/ui/pill';

type Filter = 'all' | 'open' | 'fulfilled';

/** Rows per page. Past ~a dozen the card stops being scannable. */
const REQUESTS_PER_PAGE = 10;

// Same base the create flow uses for share links (see
// payment-request-modal-provider shareLinkBase): production pins the brand
// domain; dev/preview stays on the rendering host.
/** One spelling per commitment (hex case and padding vary between the SDK and the activity rows). */
function commitmentKey(c: string): string {
  try { return BigInt(c).toString(16); } catch { return c.toLowerCase(); }
}

function linkBase(): string {
  if (PAY_URL_BASE) return PAY_URL_BASE;
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  return '';
}

export function PaymentRequestsCard({
  surface = 'modal',
  embedded = false,
  onNavigateAway,
  hideWhenEmpty = false,
}: {
  /** 'page' renders nothing while signed out (quiet home placement);
   *  'modal' keeps the connect hint (the user explicitly opened it). */
  surface?: 'modal' | 'page' | 'home';
  /** UtilityDialog owns the heading and outer card in the tracker overlay. */
  embedded?: boolean;
  /** Called before an action that opens another modal (Re-issue) so a
   *  hosting modal can close itself first. */
  onNavigateAway?: () => void;
  /** Render nothing at all when this owner has no requests, instead of an
   *  empty card. For unprompted placements (the classic home) where an
   *  empty-state card is just noise. Deliberately NOT set for the manage modal
   *  or the activity drawer: the user opened those, so "none yet" is the
   *  answer they asked for. */
  hideWhenEmpty?: boolean;
} = {}) {
  // One canonical SETTLED owner (key session wins; wallet only once wagmi is
  // 'connected') — the same identity the backup modal exports/imports.
  const [contentWidth, setContentWidth] = useState(0);
  const wideRows = contentWidth >= 370;
  const { owner } = useRequestOwner();
  const ownerKey = owner?.toLowerCase() ?? null;
  // DEV-227: surface backup actions in the manage modal itself (not just the
  // header Actions menu) since the subtitle tells users to "use Export".
  const requestBackup = usePaymentRequestBackupModal();
  // A Stellar account's requests are in its request and account backups (the
  // EVM request backup reads SDK records Stellar does not have); the account
  // modal restores either file.
  const accountBackup = useAccountRecoveryModal();
  const stellarOwnerShown = !!owner && isStellarAccountAddress(owner);
  const openExportPaymentRequestsModal = stellarOwnerShown ? accountBackup.openExportNotesModal : requestBackup.openExportPaymentRequestsModal;
  const openImportPaymentRequestsModal = stellarOwnerShown ? accountBackup.openImportNotesModal : requestBackup.openImportPaymentRequestsModal;
  const { openRequestPaymentModal } = usePaymentRequestModal();

  // Reload whenever any store writer bumps the revision (discovery marking a
  // request FULFILLED, creation, import, migration) — without this a
  // fulfilled request would stay OPEN-with-copyable-link until remount.
  const revision = useSyncExternalStore(
    subscribePaymentRequestRevision,
    getPaymentRequestRevision,
    getPaymentRequestRevision,
  );

  // Rows are BOUND to the owner that produced them: on an owner switch the
  // stale rows are never rendered (loaded.owner no longer matches) even
  // before the new load resolves — wallet B must not see or act on wallet
  // A's rows during the async gap.
  const [loaded, setLoaded] = useState<{ owner: string; rows: PaymentRequestListRow[]; sessionRequests: SessionPaymentRequest[] } | null>(null);
  // Registered-wallet requests carry no request tag, so the SDK never marks
  // them paid. Read it off the notes this session already holds instead
  // (services/session-request-fulfillment.ts): local data, no request.
  const { notes } = useNotes();
  // Prices and share rates both come from the fixed public-feed grid, so
  // opening the card puts no request on the wire.
  const { data: poolsData } = usePools();
  const priceMap = poolsData?.priceMap;
  const { rateFor, loading: ratesLoading } = useShareRates();
  const balanceDisplay = useBalanceDisplay();
  // The dollar line under each amount, priced like Activity rows: the row's
  // own chain's price, and a share at its underlying through the live rate.
  const usdLabel = useCallback((r: PaymentRequestListRow): string => {
    const amount = Number(r.amountFormatted);
    if (!r.amountFormatted.trim() || !Number.isFinite(amount)) return '';
    if (amount === 0) return formatUsd(0);
    if (isShareSymbol(r.assetSymbol)) {
      const rate = rateFor(r.chainId, r.tokenAddress);
      const price = rate ? underlyingPriceFor(rate, priceMap ?? {}) : 0;
      if (!rate) return ratesLoading ? '…' : '';
      if (price > 0) return formatUsd(shareNumberAsUnderlying(amount, rate) * price);
      return poolsData.pricesLoading ? '…' : '';
    }
    const price = priceFromMap(priceMap ?? {}, { chainId: r.chainId, address: r.tokenAddress, symbol: r.assetSymbol })
      ?? (isStablecoin(r.assetSymbol) ? 1 : 0);
    return price > 0 ? formatUsd(amount * price) : poolsData.pricesLoading ? '…' : '';
  }, [priceMap, rateFor, ratesLoading, poolsData.pricesLoading]);
  const sessionChainId = useSessionChainId();
  // Stellar: the account's received notes, timed from the pool's own events.
  const stellarSession = useStellarSession();
  const stellarReceived = useMemo(
    () => (stellarOwnerShown && owner
      ? stellarReceivedNotes(stellarSession.notes as never, stellarSession.noteOrigins, owner)
      : null),
    [stellarOwnerShown, owner, stellarSession.notes, stellarSession.noteOrigins],
  );
  // A blind Stellar request is paid exactly when the SDK marked its record
  // FULFILLED (a note found through the request itself), never by an amount
  // that happens to match. The amount match still covers the address-based
  // requests made before blind links.
  const stellarRequests = stellarSession.paymentRequests;
  const rows = useMemo(() => {
    if (!loaded || loaded.owner !== ownerKey) return [];
    let paidChainId = sessionChainId;
    let paidSessionIds: Set<string>;
    if (stellarReceived) {
      const blind = new Set(stellarRequests.map((r) => stellarBlindRequestId(r.paymentId)));
      // A note that arrived through a blind request pays only that request.
      const viaRequest = new Set(stellarRequests.flatMap((r) => r.commitments.map(commitmentKey)));
      paidChainId = STELLAR_TESTNET_ID;
      paidSessionIds = new Set([
        ...paidSessionRequestIds(
          loaded.sessionRequests.filter((r) => !blind.has(r.requestId)),
          stellarReceived.filter((n) => !viaRequest.has(commitmentKey(String(n.commitment)))),
          STELLAR_TESTNET_ID,
          () => false,
        ),
        ...stellarRequests.filter((r) => r.fulfilled).map((r) => stellarBlindRequestId(r.paymentId)),
      ]);
    } else {
      paidSessionIds = paidSessionRequestIds(
        loaded.sessionRequests.filter(record => !record.requestId.startsWith('0x')),
        notes as unknown as ReceivedNoteLike[],
        sessionChainId,
        (tx) => findOwnAction(tx, sessionChainId) !== null,
      );
    }
    return loaded.rows.map((r) => (
      r.status === 'OPEN' && r.chainId === paidChainId && paidSessionIds.has(r.id)
        ? { ...r, status: 'FULFILLED' as const }
        : r
    ));
  }, [loaded, ownerKey, notes, sessionChainId, stellarReceived, stellarRequests]);

  const [filter, setFilter] = useState<Filter>('all');
  // Raw page index; `page` below clamps it to the current list length.
  const [pagination, setPagination] = useState({ owner: ownerKey, filter, page: 0 });
  const samePageScope = pagination.owner === ownerKey && pagination.filter === filter;
  const pageRaw = samePageScope ? pagination.page : 0;
  if (!samePageScope) setPagination({ owner: ownerKey, filter, page: 0 });
  const setPageRaw = (page: number) => setPagination({ owner: ownerKey, filter, page });
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!ownerKey) {
        if (active) setLoaded(null);
        return;
      }
      // A Stellar owner has no EVM request records; its requests are the rows
      // below (this tab's list, refilled from localStorage at bind).
      const stellarOwner = isStellarAccountAddress(ownerKey.toUpperCase());
      let backup = null;
      if (!stellarOwner) {
        try {
          backup = await exportAllPaymentRequests(ownerKey);
        } catch {
          backup = null;
        }
      }
      if (!active) return;
      const builtRows = stellarOwner ? [] : buildPaymentRequestRows(
        {
          backup,
          legacy: listStoredPaymentRequests(),
          linkBase: linkBase(),
          owner: ownerKey,
        },
        {
          resolveToken: getTokenMetadata,
          // STRICT for Re-issue: a token unknown on the row's chain gets no
          // prefill (a guessed fallback would request the wrong asset).
          resolveKnownToken: getKnownTokenMetadata,
          resolveChainName: (chainId) => getChainConfig(chainId)?.displayName,
        },
      );
      // Registered-v2 requests created THIS SESSION (stateless by design —
      // see services/session-payment-requests.ts): listed so a just-created
      // request is findable, without any durable per-device state. Their
      // status is OPEN here. v2 payments carry no request tag, so the `rows`
      // memo marks them paid from the notes (paidSessionRequestIds).
      const sessionRequests = listSessionPaymentRequests(ownerKey);
      const sessionRows: PaymentRequestListRow[] = sessionRequests
        .filter((record) => !builtRows.some((row) => row.chainId === record.chainId && row.id === record.requestId))
        .map((record) => {
          const token = record.chainId === STELLAR_TESTNET_ID
            ? { symbol: STELLAR_XLM.symbol, decimals: STELLAR_XLM.decimals }
            : getTokenMetadata(record.tokenAddress, record.chainId);
          let amountText = '';
          try {
            amountText = token ? formatUnits(BigInt(record.amount), token.decimals) : '';
          } catch { /* malformed hex → no amount */ }
          return {
            id: record.requestId,
            kind: 'sdk' as const,
            chainId: record.chainId,
            chainName: getChainConfig(record.chainId)?.displayName ?? `Chain ${record.chainId}`,
            createdAtMs: record.createdAtMs,
            // The figure only, like buildPaymentRequestRows: the renders add the
            // symbol (and ≈ for a share count) themselves.
            amountFormatted: amountText && token ? amountText : '—',
            assetSymbol: token?.symbol ?? '?',
            tokenAddress: record.tokenAddress,
            // A Stellar account is case-sensitive: shown and copied as is.
            recipient: stellarOwner && owner ? owner : ownerKey,
            status: 'OPEN' as PaymentRequestListRow['status'],
            payLink: record.payLink,
            reissue: token && amountText && record.chainId !== STELLAR_TESTNET_ID
              ? { chainId: record.chainId, amount: amountText, tokenAddress: record.tokenAddress as `0x${string}` }
              : null,
          };
        });
      // Bind the result to the owner that produced it.
      const originalLinks = new Map(sessionRequests.map(record => [`${record.chainId}:${record.requestId}`, record.payLink]));
      const storedRows = builtRows.map(row => {
        const originalLink = originalLinks.get(`${row.chainId}:${row.id}`);
        return row.status === 'OPEN' && originalLink ? { ...row, payLink: originalLink } : row;
      });
      setLoaded({ owner: ownerKey, rows: [...sessionRows, ...storedRows], sessionRequests });
    })();
    return () => { active = false; };
  }, [ownerKey, owner, revision]);

  const loading = !!owner && loaded?.owner !== ownerKey;
  const counts = useMemo(() => ({
    open: rows.filter(r => r.status === 'OPEN').length,
    fulfilled: rows.filter(r => r.status === 'FULFILLED').length,
  }), [rows]);
  const filtered = useMemo(() => {
    if (filter === 'all') return rows;
    if (filter === 'open') return rows.filter(r => r.status === 'OPEN');
    return rows.filter(r => r.status === 'FULFILLED');
  }, [rows, filter]);

  // Client-side paging: the whole list is already in memory (session rows plus
  // the SDK's own records), so this is purely about not rendering a hundred
  // rows into one card. paginate() clamps the index on READ — see its own note
  // on why resetting on change is not enough.
  const { page, pageCount, start: pageStart, end: pageEnd } = paginate(
    filtered.length, surface === 'home' ? 5 : REQUESTS_PER_PAGE, pageRaw,
  );
  const paged = useMemo(() => filtered.slice(pageStart, pageEnd), [filtered, pageStart, pageEnd]);

  const handleCopyLink = useCallback(async (row: PaymentRequestListRow) => {
    // Owner re-check: a stale press must never share another identity's link.
    if (!row.payLink || !ownerKey || row.recipient.toLowerCase() !== ownerKey) return;
    try {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(row.payLink);
      } else {
        await Share.share({ message: row.payLink, title: 'Privacy Pools Payment Request' });
      }
      const copyKey = `${row.chainId}:${row.id}`;
      setCopiedId(copyKey);
      setTimeout(() => setCopiedId((prev) => (prev === copyKey ? null : prev)), 2000);
    } catch {
      // Clipboard unavailable — nothing to surface beyond the missing flash.
    }
  }, [ownerKey]);

  const handleReissue = useCallback((row: PaymentRequestListRow) => {
    // Owner re-check mirrors handleCopyLink.
    if (!row.reissue || !ownerKey || row.recipient.toLowerCase() !== ownerKey) return;
    onNavigateAway?.();
    openRequestPaymentModal(row.reissue);
  }, [onNavigateAway, openRequestPaymentModal, ownerKey]);

  if (surface !== 'modal' && !owner) return null;

  // Unprompted placements hide the whole widget rather than show an empty card.
  // Gated on the OWNER-BOUND load having resolved, because `rows` is [] both
  // while loading and when genuinely empty: keying off length alone would render
  // the card during the async gap and then yank it away. So it appears only once
  // this owner affirmatively has at least one request.
  // The FILTER is deliberately ignored here — a user who filtered their requests
  // down to nothing still needs the filter UI to get back.
  if (hideWhenEmpty && (loaded?.owner !== ownerKey || rows.length === 0)) return null;

  const backupActions = <View className="ml-auto flex-row items-center gap-[6px]">
    <SecondaryButton onPress={openExportPaymentRequestsModal}>Export</SecondaryButton>
    <SecondaryButton onPress={openImportPaymentRequestsModal}>Import</SecondaryButton>
  </View>;

  const body = (
    <>
      {!owner ? (
        <DialogText className={embedded ? undefined : "p-[16px]"}>Connect your wallet to see payment requests you have created.</DialogText>
      ) : null}
      {owner ? (
        <View className={embedded ? undefined : "px-[16px] pb-[12px]"}>
          <View className="w-full gap-[12px]" onLayout={event => event.nativeEvent.layout.width > 0 && setContentWidth(Math.round(event.nativeEvent.layout.width))}>
            <View className="flex-row flex-wrap items-center justify-between gap-[4px]">
              <SegmentedTabGroup accessibilityLabel="Payment request status">
                {(['open', 'fulfilled', 'all'] as Filter[]).map((f) => {
                  const active = f === filter;
                  return (
                    <ActionTabButton key={f} onPress={() => setFilter(f)} selected={active} compact={false} narrow={false} dense staticThumb>
                      <FigureText text={f === 'all' ? 'All' : f === 'open' ? `Open (${loading ? '…' : counts.open})` : `Fulfilled (${loading ? '…' : counts.fulfilled})`} />
                    </ActionTabButton>
                  );
                })}
              </SegmentedTabGroup>
              {backupActions}
            </View>

            {loading ? null : filtered.length === 0 ? (
              <View className="items-center px-[16px] py-[28px]">
                <DialogText className="text-center">
                  {rows.length === 0
                    ? EMPTY_STATE_COPY.paymentRequests
                    : EMPTY_STATE_COPY.filteredPaymentRequests}
                </DialogText>
              </View>
            ) : (
              <View className="gap-0">
                {paged.map(r => {
                  const amount = r.amountFormatted === '—' ? 'Unavailable' : balanceDisplay(r.amountFormatted, r.assetSymbol, r.chainId, r.tokenAddress).text;
                  // ARCHIVED is a real v2.0 status, not an unrecognised one: without
                  // its own arm it fell through to the LEGACY label, which says
                  // something different and untrue about the record.
                  const pill: { tone: PillTone; label: string } = r.status === 'OPEN'
                    ? { tone: 'info', label: 'Open' }
                    : r.status === 'FULFILLED'
                      ? { tone: 'success', label: 'Fulfilled' }
                      : r.status === 'ARCHIVED'
                        ? { tone: 'neutral', label: 'Archived' }
                        : { tone: 'neutral', label: 'Legacy' };
                  const action = r.payLink ? (
                    <InlineAction compact={!wideRows} onPress={() => handleCopyLink(r)}>
                      {copiedId === `${r.chainId}:${r.id}` ? 'Copied' : 'Copy link'}
                    </InlineAction>
                  ) : r.reissue ? (
                    <InlineAction compact={!wideRows} onPress={() => handleReissue(r)}>Re-issue</InlineAction>
                  ) : null;

                  return (
                    <View
                      key={`${r.kind}-${r.chainId}-${r.id}`}
                      className={`flex-row items-center py-[12px] ${contentWidth < 275 ? 'gap-[4px]' : 'gap-[8px]'}`}
                    >
                      <View className={wideRows ? 'w-[54px]' : 'w-[44px]'}>
                        <LedgerTimestamp date={formatShortDate(r.createdAtMs)} time={formatShortTime(r.createdAtMs)} />
                      </View>
                      <LedgerAmount amount={amount} usd={usdLabel(r)}
                        icon={<View accessible accessibilityLabel={r.chainName}>
                          <TokenNetworkIcon symbol={r.assetSymbol} chainId={r.chainId} size={wideRows ? 32 : 28} />
                        </View>} />
                      <View className={wideRows ? 'flex-row items-center gap-[8px]' : 'items-end gap-[4px]'}>
                        <Pill tone={pill.tone} label={pill.label} />
                        {action}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {pageCount > 1 ? (
              <View className="flex-row justify-end">
                <PageControls page={page + 1} pages={pageCount} label="payment requests"
                  onPrevious={() => setPageRaw(Math.max(0, page - 1))}
                  onNext={() => setPageRaw(Math.min(pageCount - 1, page + 1))}
                  previousTestID="payment-requests-prev" nextTestID="payment-requests-next" />
              </View>
            ) : null}

          </View>
        </View>
      ) : null}
    </>
  );
  if (embedded) return <View>{body}</View>;
  return <RequestDisclosure home={surface === 'home'} count={owner && rows.length ? rows.length : undefined}>{body}</RequestDisclosure>;
}

/** Toggling the shell leaves the already rendered request rows in place on web. */
function RequestDisclosure({ home, count, children }: { home: boolean; count?: number; children: ReactNode }) {
  const [collapsed, toggleCollapsed] = useCollapsed(home ? 'home-payment-requests' : 'payment-requests', home);
  return <Card noPadding>
    <CardDisclosureHeader title="Payment requests" count={count}
      onPress={toggleCollapsed} expanded={!collapsed} testID="payment-requests-collapse" />
    <DisclosureBody expanded={!collapsed}>{children}</DisclosureBody>
  </Card>;
}
