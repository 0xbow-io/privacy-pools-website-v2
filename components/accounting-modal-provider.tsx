import { InlineFigureSkeleton } from '@/components/ui/share-figure';
import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { TextField } from '@/components/ui/form-controls';
import { SelectionMark } from '@/components/ui/selection-mark';
import { InlineAction } from '@/components/ui/inline-action';
import { DialogNotice } from '@/components/ui/dialog-notice';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { useAccount } from 'wagmi';

import { getChainConfig, supportedChainIds } from '@/config/chains';
import { loadStoredAccountExport } from '@/components/sdk-provider';
import type { Note } from '@/services/sdk-types';
import { mergeNotesByCommitment } from '@/services/note-sets';
import { joinChainNames } from '@/services/receive-setup';

import { usePools } from '@/components/pools-provider';
import { useNotes } from '@/hooks/use-notes';
import { useLiveNotesChainId } from '@/hooks/use-live-notes-chain-id';
import { usePoolSession } from '@/hooks/use-pool-session';
import { findSentAudits } from '@/services/audit-store';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useStellarSession } from '@/hooks/use-stellar-session';
import { findStellarSentClaim } from '@/services/stellar/stellar-account';
import { findBySpelling, stellarClaimDisclosures, withStellarHistoryPending } from '@/services/stellar/stellar-audit';
import { STELLAR_TESTNET_ID } from '@/config/stellar-deployment';
import { stellarUnlockErrorTitle } from '@/services/stellar/stellar-copy';
import { useToast } from '@/components/toast-provider';
import { buildSentTxHashSet, findSentTransfer } from '@/services/sent-transfers-store';
import { buildWithdrawFeeTxHashSet, findWithdrawFee } from '@/services/withdraw-fees-store';
import { isInternalSpendRow, mergeMyTransactions } from '@/services/transfer-direction';
import { EXPORT_TYPES, buildAccountingItems, isAccountingTxMine, type OwnershipEvidence, buildKoinlyCsv, parseDay, type AcctItem, type AcctType } from '@/services/accounting-export';
import { useShareRateBook } from '@/hooks/use-share-rates';
import { shareRateKey } from '@/services/share-rates';
import { shareConversionAt } from '@/services/share-rate-history';

// Withdrawals and Exits are public on-chain (no private viewing key) —
// they're CSV-only (csvOnly). Types and the CSV builder live in
// services/accounting-export.

const TYPE_LABELS: Record<AcctType, string> = {
  deposit: 'Deposits', 'transfer-out': 'Transfers out', 'transfer-in': 'Transfers in',
  trade: 'Swaps', withdraw: 'Withdrawals', fee: 'Fees', exit: 'Exits',
};
const TYPES = EXPORT_TYPES.map(key => ({ key, label: TYPE_LABELS[key] }));

type AccountingContextType = {
  openAccounting: () => void;
  closeAccounting: () => void;
};
const AccountingContext = createContext<AccountingContextType>({ openAccounting: () => {}, closeAccounting: () => {} });
export function useAccounting() { return useContext(AccountingContext); }

export function AccountingModalProvider({ children }: { children: React.ReactNode }) {
  const { data } = usePools();
  const { notes } = useNotes();
  const book = useShareRateBook();
  const { address } = useAccount();
  // Identity mode gates payer-address ownership: with an imported account key
  // the connected wallet is only the payer, never the ledger's identity.
  const { identityMode, sessionAddress } = usePoolSession();
  // Stellar: its activity rows come from the account's own notes and the
  // pool's history (services/stellar-activity.ts), already in data.lineageRows
  // while Stellar is selected. What the modal adds is the history gate and the
  // one-time sends' disclosures, kept by the sender as claim links.
  const { isStellar } = useChainRouter();
  const stellar = useStellarSession();
  const stellarAddress = isStellar && stellar.wallet.isConnected ? stellar.wallet.address ?? null : null;
  // A Stellar row's hash may be spelled without the 0x its send recorded.
  const findSentAuditsAnyChain = useCallback((txHash: string) => {
    const kept = findSentAudits(txHash);
    if (kept.length > 0 || !stellarAddress) return kept;
    return findBySpelling(txHash, findSentAudits, (list) => list.length === 0)
      ?? stellarClaimDisclosures(STELLAR_TESTNET_ID, findStellarSentClaim(stellarAddress, txHash));
  }, [stellarAddress]);
  const findFeeAnyChain = useCallback((txHash: string) => (
    findWithdrawFee(txHash) ?? (stellarAddress ? findBySpelling(txHash, findWithdrawFee) : null)
  ), [stellarAddress]);
  const [isOpen, setIsOpen] = useState(false);
  // Multi-select: defaults to ALL types, deselectable.
  const [selectedTypes, setSelectedTypes] = useState<Set<AcctType>>(() => new Set(TYPES.map((t) => t.key)));
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [party, setParty] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const toggleType = useCallback((k: AcctType) => {
    setSelectedTypes((prev) => {
      const n = new Set(prev);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });
  }, []);

  const openAccounting = useCallback(() => {
    setExportError(null);
    setIsOpen(true);
  }, []);

  const closeAccounting = useCallback(() => setIsOpen(false), []);

  // The account's OWN transactions, gated by EXACT ownership evidence
  // (isAccountingTxMine): owned-note creation txs, stamped sends, recorded
  // withdrawals, commitment-proven exits, and — in wallet identity mode only —
  // the depositing address. A shared LABEL is deliberately not evidence
  // (labels survive transfers across parties: Bob's exit of a note Alice sent
  // him must not enter Alice's ledger). No fall-back-to-all: an export must
  // never widen to other people's transactions the way the empty "My
  // Transactions" table once fell back to the global feed for display.
  const mineRows = useMemo(() => {
    if (!isOpen) return [];
    const noteTxHashes = new Set<string>();
    for (const n of notes) {
      if (n.txHash) noteTxHashes.add(String(n.txHash).toLowerCase());
    }
    const evidence: OwnershipEvidence = {
      noteTxHashes,
      sentTxHashes: buildSentTxHashSet(),
      withdrawTxHashes: buildWithdrawFeeTxHashSet(),
      // Exits proven identity-scoped in pools-provider (ragequitter address in
      // wallet mode, exact exited commitment otherwise).
      exitTxHashes: new Set(data.myExits.map((r) => String(r.txHash || '').toLowerCase())),
      // Payer-address equality is ownership ONLY in wallet identity mode; with
      // an imported account key the wallet is just the payer.
      walletAddressLc: identityMode === 'wallet' ? (address?.toLowerCase() ?? null) : null,
    };
    // Internal spends (self merge/split) get no lineage row, so nothing
    // replaces their ASP row — suppress them before classification or a
    // later-spent internal output would export as income.
    const mineEvents = data.transactions.filter(
      (tx) => isAccountingTxMine(tx, evidence)
        && !isInternalSpendRow(tx, data.internalTxHashes),
    );
    return mergeMyTransactions(mineEvents, data.lineageRows, data.anchorTxHashes);
  }, [isOpen, data.transactions, data.lineageRows, data.anchorTxHashes, data.internalTxHashes, data.myExits, notes, address, identityMode]);

  // Owned notes on every chain: a swap's output note lives on its own chain.
  // Read from this device's stored exports, as the balances do; no request.
  const liveChainId = useLiveNotesChainId();
  const notesByChain = useMemo(() => {
    const map = new Map<number, Note[]>();
    if (!isOpen) return map;
    const identity = sessionAddress ?? address;
    if (identity) {
      for (const cid of supportedChainIds) {
        if (getChainConfig(cid)?.chainType !== 'evm') continue;
        const stored = (loadStoredAccountExport(identity, cid)?.notes ?? []) as unknown as Note[];
        if (stored.length > 0) map.set(cid, stored);
      }
    }
    // The live session's notes are the freshest copy of their chain's.
    if (liveChainId !== null) map.set(liveChainId, mergeNotesByCommitment(notes as unknown as Note[], [map.get(liveChainId) ?? []]));
    return map;
  }, [isOpen, notes, sessionAddress, address, liveChainId]);

  // All exportable accounting items: the mine-scoped feed mapped per-type
  // (viewing keys where provable), augmented with full-history snapshot
  // deposits/exits and batch-collapsed — see buildAccountingItems.
  const allItems = useMemo<AcctItem[]>(() => !isOpen ? [] : buildAccountingItems({
    mineRows,
    notes: notes as never[],
    notesByChain,
    sentTxHashes: buildSentTxHashSet(),
    transferTxHashes: data.transferTxHashes,
    transferClassificationReady: data.transferClassificationReady,
    myDeposits: data.myDeposits,
    myExits: data.myExits,
    evmChainId: data.defaultChainId,
    findSentAudits: findSentAuditsAnyChain,
    findSentTransfer,
  }), [isOpen, mineRows, notes, notesByChain, data.transferTxHashes, data.transferClassificationReady, data.myDeposits, data.myExits, data.defaultChainId, findSentAuditsAnyChain]);

  const fromTs = parseDay(from, false);
  const toTs = parseDay(to, true);
  const partyLc = party.trim().toLowerCase();

  const matches = useMemo(() => allItems.filter((it) => {
    if (!selectedTypes.has(it.type)) return false;
    if (fromTs != null && it.timestamp < fromTs) return false;
    if (toTs != null && it.timestamp > toTs) return false;
    if (partyLc) {
      if (!it.counterparty || !it.counterparty.toLowerCase().includes(partyLc)) return false;
    }
    return true;
  }), [allItems, selectedTypes, fromTs, toTs, partyLc]);

  // A chain whose history has not loaded hides its deposits and spends, and
  // its notes would export as income. Nothing leaves the modal until it has.
  // Stellar's equivalent is a complete read of the pool history by the unlocked
  // account. A connected wallet that has not unlocked since a reload shows
  // cached notes only, so its export waits too, and asks it to sign in.
  const stellarConnected = isStellar && stellar.wallet.isConnected;
  const stellarLocked = stellarConnected && !stellar.unlocked && stellar.status !== 'unlocking';
  const pendingChainIds = useMemo(
    () => withStellarHistoryPending(data.historyPendingChainIds, { selected: isStellar, connected: stellarConnected, noteOrigins: stellar.noteOrigins }),
    [data.historyPendingChainIds, isStellar, stellarConnected, stellar.noteOrigins],
  );
  const historyReady = pendingChainIds.length === 0;
  const syncingCopy = historyReady
    ? null
    : `Syncing ${joinChainNames(pendingChainIds.map((cid) => getChainConfig(cid)?.displayName || `chain ${cid}`))} history…`;
  const { toast: errorToast } = useToast();
  const unlockStellar = useCallback(() => {
    stellar.unlock().catch((caught: unknown) => { errorToast({ title: stellarUnlockErrorTitle(caught), variant: 'destructive' }); });
  }, [stellar, errorToast]);
  const historyReadyRef = useRef(historyReady);
  useEffect(() => { historyReadyRef.current = historyReady; }, [historyReady]);

  const invalidDates = (from.trim() !== '' && fromTs === null) || (to.trim() !== '' && toTs === null);
  const reversedDates = fromTs !== null && toTs !== null && fromTs > toTs;
  const dateError = invalidDates ? 'Use YYYY-MM-DD for dates.' : reversedDates ? 'The end date must be on or after the start date.' : null;
  const downloadCsv = useCallback(async () => {
    if (!matches.length || !historyReadyRef.current || dateError || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const csv = await buildKoinlyCsv([...matches].sort((a, b) => a.timestamp - b.timestamp), {
        notes, findFee: findFeeAnyChain,
        shareConversion: (it) => {
          const series = book?.get(shareRateKey(it.chainId, it.tokenId));
          return series ? shareConversionAt(series, { timestampSec: it.timestamp / 1000 }) : null;
        },
      });
      if (!historyReadyRef.current) return;
      if (Platform.OS !== 'web') {
        await Share.share({ title: 'Privacy Pools activity.csv', message: csv });
      } else {
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `koinly-privacy-pools-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Could not export activity. Try again.');
    } finally {
      setExporting(false);
    }
  }, [matches, dateError, exporting, notes, book, findFeeAnyChain]);

  const value = useMemo(() => ({ openAccounting, closeAccounting }), [openAccounting, closeAccounting]);
  return <AccountingContext.Provider value={value}>
    {children}
    <UtilityDialog visible={isOpen} onClose={closeAccounting} size="standard" closeDisabled={exporting}
      title="Export for accounting" description="Download your private activity as a CSV for your accountant or tax software."
      footer={<>
        <DialogButton onPress={closeAccounting} disabled={exporting}>Cancel</DialogButton>
        <DialogButton variant="primary" onPress={() => { void downloadCsv(); }} disabled={!matches.length || !historyReady || !!dateError || exporting}>
          {exporting ? 'Preparing CSV…' : Platform.OS === 'web' ? 'Download CSV' : 'Share CSV'}
        </DialogButton>
      </>}>
      <View className="gap-[12px]">
        <View className="flex-row items-center justify-between gap-[8px]">
          <DialogText tone="default" weight="semibold">Date range</DialogText>
          <InlineAction onPress={() => { setFrom(''); setTo(''); }} disabled={!from && !to}>All time</InlineAction>
        </View>
        <View className="flex-row flex-wrap gap-[12px]">
          <View className="min-w-[130px] flex-1 gap-[8px]">
            <DialogText>From</DialogText>
            <TextField comfortable accessibilityLabel="From date" value={from} onChangeText={setFrom} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} invalid={!!dateError} />
          </View>
          <View className="min-w-[130px] flex-1 gap-[8px]">
            <DialogText>To</DialogText>
            <TextField comfortable accessibilityLabel="To date" value={to} onChangeText={setTo} placeholder="YYYY-MM-DD" autoCapitalize="none" autoCorrect={false} invalid={!!dateError} />
          </View>
        </View>
        {dateError && <DialogText tone="danger" accessibilityRole="alert">{dateError}</DialogText>}
      </View>
      <View className="gap-[8px]">
        <View className="flex-row items-center justify-between gap-[8px]">
          <DialogText tone="default" weight="semibold">Activity to include</DialogText>
          <InlineAction onPress={() => setSelectedTypes(new Set(selectedTypes.size === TYPES.length ? [] : EXPORT_TYPES))}>
            {selectedTypes.size === TYPES.length ? 'Clear' : 'Select all'}
          </InlineAction>
        </View>
        <View className="flex-row flex-wrap rounded-inner border border-border-light px-[8px] py-[4px]">
          {TYPES.map(t => <Pressable key={t.key} testID={`accounting-type-${t.key}`} accessibilityRole="checkbox" accessibilityLabel={t.label}
            accessibilityState={{ checked: selectedTypes.has(t.key), disabled: exporting }} disabled={exporting} onPress={() => toggleType(t.key)}
            className="min-h-[44px] w-1/2 flex-row items-center gap-[8px] rounded-control px-[6px] py-[8px] interaction-surface">
            <SelectionMark selected={selectedTypes.has(t.key)} />
            <DialogText tone="default" className="min-w-0 flex-1">{t.label}</DialogText>
          </Pressable>)}
        </View>
      </View>
      <View className="gap-[8px]">
        <DialogText>Counterparty (optional)</DialogText>
        <TextField comfortable accessibilityLabel="Counterparty" value={party} onChangeText={setParty} placeholder="Address" autoCapitalize="none" autoCorrect={false} />
      </View>
      {stellarLocked ? <DialogButton testID="accounting-stellar-sign-in" onPress={unlockStellar}>Sign in to export your Stellar activity</DialogButton> : <View className="flex-row items-center justify-between gap-[12px]">
        <DialogText tone="default" weight="semibold">{!historyReady ? <InlineFigureSkeleton width={96} label={syncingCopy ?? 'Loading transactions'} /> : dateError ? 'Check the date range' : `${matches.length} ${matches.length === 1 ? 'transaction' : 'transactions'} selected`}</DialogText>
        <DialogText>CSV</DialogText>
      </View>}
      {historyReady && !matches.length && !dateError && <DialogText>{selectedTypes.size === 0 ? 'Select at least one activity type.' : allItems.length === 0 ? EMPTY_STATE_COPY.transactions : EMPTY_STATE_COPY.filteredTransactions}</DialogText>}
      <DialogNotice title="Sharing and fee coverage">
        <DialogText>The CSV includes private transaction details. Share it only with someone you trust.</DialogText>
        <DialogText>Withdrawal fees are itemized for withdrawals sent from this device. Other withdrawals show the gross amount. Review before filing.</DialogText>
      </DialogNotice>
      {exportError && <DialogText tone="danger" accessibilityRole="alert">{exportError}</DialogText>}
    </UtilityDialog>
  </AccountingContext.Provider>;
}
