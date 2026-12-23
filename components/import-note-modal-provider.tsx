import { TextField } from '@/components/ui/form-controls';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogButton } from '@/components/ui/dialog-button';

import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { ReceiptWrongNetworkCopy } from '@/components/receipt-wrong-network';
import { receiptChain } from '@/services/receipt-chain-registry';
import { View } from 'react-native';
import { formatUnits } from 'viem';
import { useAccount } from 'wagmi';
import { useCurrentAccount, useSuiClient } from '@mysten/dapp-kit';

import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { defaultChainId, getChainConfig, SUI_TESTNET_ID } from '@/config/chains';
import { RegisterWalletOffer, registerOfferGasText } from '@/components/register-wallet-offer';
import { ClaimRegistrationNotice } from '@/components/claim-registration-notice';
import { linkToken } from '@/services/link-token-registry';
import { linkAmountText } from '@/services/link-token';
import { useShareRates } from '@/hooks/use-share-rates';
import { FigureText } from '@/components/ui/share-figure';
import { decodeNoteReceiptFromUrl, extractNoteReceiptEncoded } from '@/services/note-receipt';
import { useSessionChainId } from '@/hooks/use-session-chain-id';
import { useReceiptChainSwitch } from '@/hooks/use-receipt-chain-switch';
import { claimProgressSurface } from '@/services/claim-setup-steps';
import {
  parseSuiNoteReceipt,
  suiReceiptToStoredNote,
  verifySuiNoteOnChain,
  verifySuiNoteReceipt,
  type SuiNoteReceiptNote,
} from '@/services/sui-witness/note-receipt';
import { addressToU256 } from '@/services/sui-witness';
import { SuiChainReader } from '@/services/sui-witness/chain-reader';
import { upsertSuiNote } from '@/services/sui-witness/note-store';
import { useSuiNotes } from '@/hooks/use-sui-notes';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useNoteImport } from '@/hooks/use-note-import';
import { FlowProgress } from '@/components/ui/flow-progress';
import { useTabCloseGuard } from '@/hooks/use-tab-close-guard';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';
import { useSupportedWalletConnection } from '@/hooks/use-supported-wallet-connection';

type ImportNoteModalContextType = {
  openImportNoteModal: () => void;
  closeImportNoteModal: () => void;
};

const missingProvider = () => {
  throw new Error('useImportNoteModal must be used within ImportNoteModalProvider');
};

const ImportNoteModalContext = createContext<ImportNoteModalContextType>({
  openImportNoteModal: missingProvider,
  closeImportNoteModal: missingProvider,
});

export function useImportNoteModal() {
  return useContext(ImportNoteModalContext);
}

export function ImportNoteModalProvider({ children }: { children: React.ReactNode }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { address } = useAccount();
  const { keysReady, sessionAddress, identityMode } = usePoolSession();
  const { openSeedDerivationModal } = useSeedDerivationModal();
  const { connectWallet } = useSupportedWalletConnection();
  const {
    status,
    statusMessage,
    claimPhase,
    errMessage,
    busy,
    done,
    importToDevice,
    importOnChain,
    hasUnanchoredLocalNote,
    approvalBlock,
    claimFunding,
    relayCanRegister,
    relayTopsUpGas,
    reset,
    registerOffer,
    registerState,
    registerWalletOnly,
    dismissRegisterOffer,
  } = useNoteImport();

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  // Device-only import lives behind this toggle for wallet sessions.
  // Sui receipt import lifecycle (independent of the EVM useNoteImport hook).
  const [suiStatus, setSuiStatus] = useState<'idle' | 'importing' | 'done' | 'error'>('idle');
  const [suiError, setSuiError] = useState<string | null>(null);
  // Sui import generation (codex): close/reopen/re-paste supersedes an
  // in-flight Sui import, so receipt A's late completion can't stamp
  // done/error onto receipt B.
  const suiRunGenRef = useRef(0);

  // Same protection as the /import-note receipt page: warn while an import
  // is in flight (EVM or Sui) or while a locally imported note is still
  // unanchored — durable across errors and modal close.
  useTabCloseGuard(
    busy || hasUnanchoredLocalNote || suiStatus === 'importing',
    'These funds exist only in this browser until you add them to your shielded balance on-chain. Keep the link safe until then.',
  );
  const suiAccount = useCurrentAccount();
  const suiClient = useSuiClient();
  const suiNotesStore = useSuiNotes();

  const openImportNoteModal = useCallback(() => {
    suiRunGenRef.current += 1;
    reset();
    setInput('');
    setSuiStatus('idle');
    setSuiError(null);
    setIsOpen(true);
  }, [reset]);

  const closeImportNoteModal = useCallback(() => {
    if (busy) return;
    suiRunGenRef.current += 1;
    setIsOpen(false);
    setInput('');
    setSuiStatus('idle');
    setSuiError(null);
    reset();
  }, [busy, reset]);

  // Live-decode whatever is pasted. `note` is null while empty or
  // unparseable; we only show the import controls once a real note
  // is recovered from the receipt.
  const receipt = useMemo(() => {
    const encoded = extractNoteReceiptEncoded(input);
    if (!encoded) return null;
    return decodeNoteReceiptFromUrl(encoded);
  }, [input]);

  // Sui one-time receipts (kind "ppv2-sui-note", raw or base64 JSON) — tried
  // only when the input isn't an EVM receipt. A payload that IS a Sui receipt
  // but malformed surfaces its parse error instead of the generic decode hint.
  const suiParse = useMemo((): { note: SuiNoteReceiptNote | null; error: string | null } => {
    if (receipt) return { note: null, error: null };
    try {
      return { note: parseSuiNoteReceipt(input), error: null };
    } catch (e) {
      return { note: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [input, receipt]);
  const suiNote = suiParse.note;

  // A new paste invalidates any previous Sui import outcome — INCLUDING an
  // in-flight one (codex): receipt A's late completion must not stamp
  // done/error onto receipt B.
  const changeInput = useCallback((value: string) => {
    suiRunGenRef.current += 1;
    setInput(value);
    setSuiStatus('idle');
    setSuiError(null);
  }, []);

  // Sui ownership pre-check (sync): the receipt's owner is a field element
  // (addressToU256 of the recipient address), so we can flag a wrong-account
  // paste before the import button is pressed.
  const suiAccountAddress = suiAccount?.address;
  const suiOwnerMatches = useMemo(() => {
    if (!suiNote || !suiAccountAddress) return false;
    try {
      return addressToU256(suiAccountAddress) === BigInt(suiNote.ownerAddress);
    } catch {
      return false;
    }
  }, [suiNote, suiAccountAddress]);

  const handleImportSuiNote = useCallback(async () => {
    if (!suiNote) return;
    const owner = suiAccount?.address;
    if (!owner) {
      setSuiError('Connect your Sui wallet first.');
      setSuiStatus('error');
      return;
    }
    const runGen = suiRunGenRef.current;
    const live = () => suiRunGenRef.current === runGen;
    setSuiStatus('importing');
    setSuiError(null);
    try {
      // Owner + commitment reconstruction check — refuses tampered receipts.
      await verifySuiNoteReceipt(suiNote, owner);
      // Existence check — a self-consistent receipt can still be a forgery
      // that no pool transaction ever inserted; refuse (or, on a transient
      // RPC failure, ask to retry) rather than store a phantom balance.
      const contracts = getChainConfig(SUI_TESTNET_ID)?.suiContracts;
      if (!contracts) throw new Error('Sui deployment not configured.');
      const reader = new SuiChainReader({
        client: suiClient,
        packageId: contracts.packageId,
        poolId: contracts.poolObjectId,
      });
      await verifySuiNoteOnChain(reader, suiNote);
      // Superseded (close/reopen/new paste): don't store under a stale run —
      // the user may be importing a different receipt now (codex).
      if (!live()) return;
      upsertSuiNote(owner, suiReceiptToStoredNote(suiNote));
      suiNotesStore.refetch();
      setSuiStatus('done');
    } catch (e) {
      if (!live()) return;
      setSuiError(e instanceof Error ? e.message : String(e));
      setSuiStatus('error');
    }
  }, [suiNote, suiAccount?.address, suiNotesStore, suiClient]);

  // Import ALL notes: a two-lineage transfer packs one per lineage, and the
  // paste flow used to drop everything after the first — losing that value.
  const notes = receipt?.notes ?? [];
  const note = notes[0] ?? null;
  // The receipt's OWN chain when the envelope carries one (chainless native
  // sentinels are ambiguous across chains); legacy receipts fall back to the
  // default chain.
  const receiptChainId = receipt?.chainId ?? defaultChainId;
  // Chain-SCOPED lookup when the envelope names the chain (codex: the
  // any-chain helper's registry scan labeled Citrea native receipts as ETH).
  // Any environment's registry, and never a guessed 18 decimals (DEV-484):
  // an OP USDC claim opened on Prod read "0.000000000003 0X0B2C".
  const token = note ? linkToken(note.tokenId, receipt?.chainId) : null;
  // Exact share counts read as their underlying at the feed-grid rate (display only).
  const { rateFor: shareRateFor } = useShareRates();
  const shareRate = note ? shareRateFor(receipt?.chainId ?? 0, note.tokenId) : undefined;
  const amountLabel = notes.length > 0 && token
    ? linkAmountText(notes.reduce((sum, n) => sum + BigInt(n.value), 0n), token, shareRate)
    : null;

  const effectiveAddress = sessionAddress ?? address ?? null;
  // A send-time receipt names its recipient. A claim RECOVERED from the
  // sender's on-chain backup does not (it carries only what the SDK itself
  // announces), and is claimed by whoever is signed in: the import path
  // recomputes the commitment from the claimant's address, and only the true
  // recipient's reproduces the committed one. Same rule as the /import-note page.
  const expectedRecipient = note?.ownerAddress ?? effectiveAddress ?? null;
  const recipientMatches = expectedRecipient && effectiveAddress
    ? expectedRecipient.toLowerCase() === effectiveAddress.toLowerCase()
    : false;
  const shortRecipient = expectedRecipient
    ? `${expectedRecipient.slice(0, 6)}…${expectedRecipient.slice(-4)}`
    : 'this address';

  const canAnchorOnChain = identityMode === 'wallet';
  const locked = recipientMatches && !keysReady;
  // Gate against the SESSION chain — the import mutates the SDK session's
  // NoteManager, which follows the connector-first chain, not the display
  // selection (codex). Legacy receipts without a chainId keep the old behavior.
  const sessionChainId = useSessionChainId();
  const chainMismatch = receipt?.chainId !== undefined && receipt.chainId !== sessionChainId;
  const receiptChainInfo = receiptChain(receiptChainId);
  // Switch the app to the pasted receipt's chain instead of telling the user to.
  const chainSwitch = useReceiptChainSwitch({ linkChainId: receipt?.chainId, sessionChainId, chain: receiptChainInfo, paused: busy || !isOpen });
  const importsDisabled = !recipientMatches || !keysReady || busy || done || chainMismatch;
  const showDecodeError = input.trim().length > 0 && !note && !suiNote && !suiParse.error;

  return (
    <ImportNoteModalContext.Provider value={{ openImportNoteModal, closeImportNoteModal }}>
      {children}
      <UtilityDialog footer={<>
              <DialogButton variant="secondary" onPress={closeImportNoteModal}
disabled={busy}>
                  {done || suiStatus === 'done' ? 'Done' : 'Cancel'}
                </DialogButton>

              {!note && !suiNote && <DialogButton variant="primary" disabled>Import note</DialogButton>}
              {suiNote && suiStatus !== 'done' && (
                <DialogButton variant="primary" onPress={handleImportSuiNote}
disabled={suiStatus === 'importing' || !suiOwnerMatches}>
                    {suiStatus === 'importing' ? 'Importing…' : 'Import Sui note'}
                  </DialogButton>
              )}

              {note && !done && locked && (
                <DialogButton variant="primary" onPress={() => openSeedDerivationModal()}>Sign in</DialogButton>
              )}

              {note && !done && !locked && (
                <>
                  {!canAnchorOnChain && (
                    <DialogButton variant="secondary" onPress={() => importToDevice(notes, { expectedChainId: receipt?.chainId })}
disabled={importsDisabled}>
                        {status === 'importing' ? 'Adding…' : 'Keep on this device'}
                      </DialogButton>
                  )}
                  {canAnchorOnChain && (
                    <DialogButton variant="primary" onPress={() => importOnChain(notes, { expectedChainId: receipt?.chainId })}
disabled={importsDisabled}>
                        {status === 'anchoring' ? (claimPhase === 'setup' ? 'One-time setup…' : 'Adding…') : 'Add to shielded balance'}
                      </DialogButton>
                  )}
                </>
              )}
             </>} visible={isOpen} onClose={closeImportNoteModal} closeDisabled={busy} size="standard"
        title="Import note" description="Receive a private transfer using the receipt from its sender.">
            <View className="gap-[12px]">
              <TextField comfortable
                multiline
                autoCapitalize="none"
                autoCorrect={false}
                value={input}
                onChangeText={changeInput}
                editable={!busy}
                placeholder="Receipt link or code"
                // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
                placeholderTextColor={colors.textMuted}
                className={`min-h-[96px] `}
                // nw-keep(platform-css): textAlignVertical is not css-interop-compatible — the [textAlignVertical:top] arbitrary class compiles to nothing on native, dropping the multiline top-align
                style={{ textAlignVertical: 'top' }}
              />

              {showDecodeError && (
                <DialogNotice tone="danger" title="Couldn’t read that receipt">
                  <DialogText>
                    Paste the full link the sender shared, or just the code after /import-note/.
                  </DialogText>
                </DialogNotice>
              )}

              {/* Sui receipt: parse error / summary / status */}
              {suiParse.error && (
                <DialogNotice tone="danger">
                  <DialogText>
                    Couldn&apos;t read this Sui receipt: {suiParse.error}
                  </DialogText>
                </DialogNotice>
              )}

              {suiNote && (
                <View className="gap-[8px] rounded-control border border-border-light px-[14px] py-[12px]">
                  <View className="flex-row items-center justify-between gap-[12px]">
                    <DialogText tone="default" weight="semibold">Amount</DialogText>
                    <DialogText tone="default" weight="semibold">
                      {formatUnits(BigInt(suiNote.value), 9)} SUI
                    </DialogText>
                  </View>
                  <View className="flex-row items-center justify-between gap-[12px]">
                    <DialogText tone="muted" weight="medium">Chain</DialogText>
                    <DialogText weight="medium" className="text-right">Sui Testnet</DialogText>
                  </View>
                  <View className="flex-row items-center justify-between gap-[12px]">
                    <DialogText tone="muted" weight="medium">Commitment</DialogText>
                    <DialogText weight="medium" className="text-right">
                      {`${suiNote.commitment.slice(0, 8)}…${suiNote.commitment.slice(-6)}`}
                    </DialogText>
                  </View>
                </View>
              )}

              {suiNote && !suiAccount?.address ? (
                <DialogText>Connect the Sui wallet this receipt was sent to, then import.</DialogText>
              ) : suiNote && !suiOwnerMatches ? (
                <DialogNotice tone="warning">
                  <DialogText>
                    This receipt is addressed to a different Sui account. Switch accounts to import.
                  </DialogText>
                </DialogNotice>
              ) : suiNote && suiStatus === 'error' && suiError ? (
                <DialogNotice tone="danger">
                  <DialogText>Import failed: {suiError}</DialogText>
                </DialogNotice>
              ) : suiNote && suiStatus === 'done' ? (
                <DialogNotice tone="success">
                  <DialogText>
                    Imported. It now shows in your Sui balance on this device.
                  </DialogText>
                </DialogNotice>
              ) : suiNote ? (
                <DialogText tone="muted">
                  Sui one-time receipt. Importing verifies it and saves the note to this device.
                </DialogText>
              ) : null}

              {note && amountLabel && (
                <View className="gap-[8px] rounded-control border border-border-light px-[14px] py-[12px]">
                  <View className="flex-row items-center justify-between gap-[12px]">
                    <DialogText tone="default" weight="semibold">Amount</DialogText>
                    <DialogText tone="default" weight="semibold"><FigureText text={amountLabel} /></DialogText>
                  </View>
                  <View className="flex-row items-center justify-between gap-[12px]">
                    <DialogText tone="muted" weight="medium">Owner</DialogText>
                    <DialogText weight="medium" className="text-right">{shortRecipient}</DialogText>
                  </View>
                  <View className="flex-row items-center justify-between gap-[12px]">
                    <DialogText tone="muted" weight="medium">Commitment</DialogText>
                    <DialogText weight="medium" className="text-right">
                      {notes.length > 1
                        ? `${notes.length} notes`
                        : note.commitment
                          ? `${note.commitment.slice(0, 8)}…${note.commitment.slice(-6)}`
                          // A recovered claim has no commitment until the
                          // import derives it from the signed-in address.
                          : 'Derived on claim'}
                    </DialogText>
                  </View>
                </View>
              )}

              {note && chainMismatch ? (
                <DialogNotice tone="warning">
                  <ReceiptWrongNetworkCopy pasted chain={receiptChainInfo} chainSwitch={chainSwitch} textClassName="font-pp-sans text-[14px] leading-[20px] text-text" />
                </DialogNotice>
              ) : note && !effectiveAddress ? (
                <View className="gap-[12px]">
                  <DialogText>
                    Connect the wallet that owns {shortRecipient} to claim this transfer.
                  </DialogText>
                  {/* In-modal connect (codex): the overlay blocks the header
                      connector and closing clears the pasted receipt, so
                      without this the user had to discard and re-paste. */}
                  <DialogButton variant="primary" onPress={() => connectWallet()}>Connect wallet</DialogButton>
                </View>
              ) : note && !recipientMatches ? (
                <DialogNotice tone="warning">
                  <DialogText>
                    The current account doesn&apos;t match the recipient on this receipt. Switch to {shortRecipient} to import.
                  </DialogText>
                </DialogNotice>
              ) : locked ? (
                <DialogNotice tone="warning">
                  <DialogText>
                    You&apos;re not signed in. Sign in to decrypt your balances and import this transfer. Signing in only unlocks this session.
                  </DialogText>
                </DialogNotice>
              ) : note ? (
                <View className="gap-[8px]">
                  <DialogText tone="muted">
                    Add it to your shielded balance to use it from any device with your wallet.
                  </DialogText>
                  {canAnchorOnChain && !done && status !== 'anchoring' && !approvalBlock && (
                    <ClaimRegistrationNotice chainId={receiptChainId} ownerLabel={shortRecipient}
                      claimFunding={claimFunding} relayCanRegister={relayCanRegister} relayTopsUpGas={relayTopsUpGas} />
                  )}
                  {/* DEV-569: no device-only import for wallet sessions. Key
                      sessions cannot anchor, so for them it IS the path. */}
                  {!canAnchorOnChain && (
                    <DialogText tone="muted">
                      Keep on this device only: faster, but the funds are lost if you clear the browser or switch devices.
                    </DialogText>
                  )}
                </View>
              ) : null}

              {/* Ungated on `status` (code review 2026-08-27): the hook's
                  re-entrancy refusal sets errMessage WITHOUT moving status off
                  'anchoring', because moving it dropped `busy` and re-enabled
                  the button mid-proof. Gating the render on status === 'error'
                  made that refusal invisible here, which is the silent dead
                  click the hook comment says it is fixing. */}
              {errMessage && (
                <DialogNotice tone="danger">
                  <DialogText>{approvalBlock ? errMessage : `Import failed: ${errMessage}`}</DialogText>
                </DialogNotice>
              )}
              <RegisterWalletOffer
                offered={!!registerOffer}
                state={registerState}
                gasText={registerOfferGasText(registerOffer)}
                onRegister={() => { void registerWalletOnly(); }}
                onDismiss={dismissRegisterOffer}
              />

              {/* Same staged horizontal progress as the shield/send flows for
                  the on-chain add; the quick device merge keeps a status line. */}
              {claimProgressSurface({ anchoring: status === 'anchoring', claimPhase }) === 'progress' ? (
                <FlowProgress message={statusMessage} />
              ) : busy && statusMessage ? (
                <DialogNotice tone="success">
                  <DialogText>{statusMessage}</DialogText>
                </DialogNotice>
              ) : null}

              {done && (
                <DialogNotice tone="success">
                  <DialogText>
                    {status === 'anchored'
                      ? 'Added to your shielded balance. Available from any device you sign in on.'
                      : 'Kept on this device only. Add it to your shielded balance to keep it across reloads and devices.'}
                  </DialogText>
                </DialogNotice>
              )}
            </View>



      </UtilityDialog>
    </ImportNoteModalContext.Provider>
  );
}
