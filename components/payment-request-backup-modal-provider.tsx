import { ActionNotice, ActionNoticeText } from '@/components/ui/dialog-notice';
import { InlineFigureSkeleton } from '@/components/ui/share-figure';
import { TextField } from '@/components/ui/form-controls';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { AppIcon } from '@/components/ui/app-icon';
import React, { createContext, useCallback, useContext, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';

import { useTheme } from '@/components/theme-provider';
import { useToast } from '@/components/toast-provider';
import { Colors } from '@/constants/theme';

import { usePoolSession } from '@/hooks/use-pool-session';
import { useRequestOwner } from '@/hooks/use-request-owner';
import { exportAllPaymentRequests, importAllPaymentRequests, reloadPaymentRequestsInSession, serializePaymentRequestBackup } from '@/services/payment-request-recovery';
import { PAY_URL_BASE } from '@/config/env';
import { isStellarRequestBackupPayload } from '@/services/stellar/stellar-backup';
import { useStellarSession } from '@/hooks/use-stellar-session';
import { useChainRouter } from '@/hooks/use-chain-router';
import { canProveBackupSave, notePaymentRequestBackupDelivered, saveBackupWithProof } from '@/services/payment-request-signout';

type BackupMode = 'export' | 'import';

type PaymentRequestBackupModalContextType = {
  openExportPaymentRequestsModal: () => void;
  openImportPaymentRequestsModal: () => void;
  closePaymentRequestBackupModal: () => void;
};

const missingProvider = () => {
  throw new Error('usePaymentRequestBackupModal must be used within PaymentRequestBackupModalProvider');
};

const PaymentRequestBackupModalContext = createContext<PaymentRequestBackupModalContextType>({
  openExportPaymentRequestsModal: missingProvider,
  openImportPaymentRequestsModal: missingProvider,
  closePaymentRequestBackupModal: missingProvider,
});

export function usePaymentRequestBackupModal() {
  return useContext(PaymentRequestBackupModalContext);
}

function canUseBrowserApis(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined';
}

export function PaymentRequestBackupModalProvider({ children }: { children: React.ReactNode }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  // The canonical settled request OWNER — the same identity the list card
  // shows. For an account-key session that's the KEY address, never the
  // connected payer wallet: exporting/importing the payer's (empty) request
  // namespace while displaying the key account was exactly the P1 bug.
  const { owner } = useRequestOwner();
  const { poolSession } = usePoolSession();
  const { importRequestBackup: stellarImportRequestBackup } = useStellarSession();
  const { isStellar } = useChainRouter();
  const { toast } = useToast();

  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<BackupMode>('export');
  const [payload, setPayload] = useState('');
  const [exportCount, setExportCount] = useState<number | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  // The export this modal produced, with the owner it was exported FOR. Only
  // that exact text may be ledgered as a backup, and only to that owner: the
  // session can switch while the modal is open, and a pasted payload is not
  // an export.
  const [exported, setExported] = useState<{ owner: string; text: string } | null>(null);
  // URL-first import: the pay-link field is the primary input; the JSON
  // textarea below it is a collapsible alternative for backup blobs.
  const [urlInput, setUrlInput] = useState('');
  const [jsonOpen, setJsonOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const reset = useCallback(() => {
    setPayload('');
    setExportCount(null);
    setExportError(null);
    setExported(null);
    setUrlInput('');
    setJsonOpen(false);
    setStatusMessage(null);
    setIsBusy(false);
  }, []);

  // The contents stay as they are while the modal animates out; onDismiss
  // clears them afterwards. Android never fires onDismiss, and an export holds
  // recovery keys, so it clears on close there rather than waiting for the
  // next open.
  const closePaymentRequestBackupModal = useCallback(() => {
    setIsOpen(false);
    if (Platform.OS === 'android') reset();
  }, [reset]);

  const openExportPaymentRequestsModal = useCallback(() => {
    reset();
    setMode('export');
    setIsOpen(true);
    if (!owner) {
      setIsBusy(false);
      setExportError('Connect your wallet or sign in to export payment requests.');
      toast({ title: 'Connect your wallet or sign in to export payment requests.', variant: 'destructive' });
      return;
    }
    setIsBusy(true);
    void exportAllPaymentRequests(owner)
      .then((backup) => {
        const requestCount = Object.values(backup.chains).reduce(
          (count, state) => count + state.requests.length,
          backup.sessionRequests?.length ?? 0,
        );
        setExportCount(requestCount);
        const text = serializePaymentRequestBackup(backup);
        setPayload(text);
        setExported({ owner, text });
        setStatusMessage(
          requestCount > 0
            ? `Backup ready with ${requestCount} ${requestCount === 1 ? 'request' : 'requests'}.`
            : 'No payment requests saved on this device yet.',
        );
      })
      .catch((error) => {
        setExportError(error instanceof Error ? error.message : 'Could not read payment requests.');
        toast({ title: error instanceof Error ? error.message : 'Failed to export payment requests.', variant: 'destructive' });
      })
      .finally(() => setIsBusy(false));
  }, [reset, owner, toast]);

  const openImportPaymentRequestsModal = useCallback(() => {
    reset();
    setMode('import');
    setIsOpen(true);
  }, [reset]);

  const handleCopy = useCallback(async () => {
    if (!canUseBrowserApis() || !payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      toast({ title: 'Payment request backup copied.' });
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : 'Failed to copy backup.', variant: 'destructive' });
    }
  }, [payload, toast]);

  const plainDownload = useCallback((text: string, filename: string) => {
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast({ title: 'Payment request backup downloaded.' });
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : 'Failed to download backup.', variant: 'destructive' });
    }
  }, [toast]);

  const handleDownload = useCallback(() => {
    if (!canUseBrowserApis() || !payload) return;
    // Named for the account the export was made FOR, not whoever is signed in now.
    const fileOwner = exported && exported.text === payload ? exported.owner : owner;
    const filename = `privacy-pools-payment-requests-${fileOwner ? fileOwner.toLowerCase() : 'wallet'}.json`;
    // No way to confirm a save here: the plain download, synchronously, while
    // the press still counts.
    if (!canProveBackupSave()) { plainDownload(payload, filename); return; }
    // A confirmed save is the only proof that lets sign-out purge the records
    // this file holds.
    const text = payload;
    void (async () => {
      const saved = await saveBackupWithProof(text, filename);
      if (saved === 'cancelled') return;
      if (saved === 'saved') {
        if (exported && exported.text === text) void notePaymentRequestBackupDelivered(exported.owner, text);
        toast({ title: 'Payment request backup saved.' });
        return;
      }
      plainDownload(text, filename);
    })();
  }, [owner, payload, exported, plainDownload, toast]);

  const handleShare = useCallback(async () => {
    if (!payload) return;
    try {
      const shared = await Share.share({
        title: 'Privacy Pools Payment Requests Backup',
        message: payload,
      });
      // iOS reports a dismissed sheet; Android resolves sharedAction either
      // way, so only an iOS share counts as a delivered backup.
      if (Platform.OS === 'ios' && shared.action === Share.sharedAction && exported && exported.text === payload) {
        void notePaymentRequestBackupDelivered(exported.owner, payload);
      }
      toast({ title: 'Payment request backup shared.' });
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : 'Failed to share backup.', variant: 'destructive' });
    }
  }, [payload, exported, toast]);

  const handlePickFile = useCallback(() => {
    if (!canUseBrowserApis()) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        setPayload(typeof reader.result === 'string' ? reader.result : '');
        setStatusMessage(`Loaded ${file.name}. Review it, then press Import.`);
      };
      reader.onerror = () => toast({ title: 'Failed to read backup file.', variant: 'destructive' });
      reader.readAsText(file);
    };
    input.click();
  }, [toast]);

  const handleImport = useCallback(async () => {
    // URL-first: the pay-link field wins when filled; the collapsible JSON
    // textarea is the backup-blob alternative. Both go through the same
    // importer (it classifies links, single exports and full backups).
    const candidate = urlInput.trim() || payload.trim();
    if (!candidate) {
      toast({ title: 'Paste a pay link (or a backup JSON) first.', variant: 'destructive' });
      return;
    }
    // A Stellar request backup restores into the connected Stellar account,
    // only while Stellar is the selected chain.
    if (isStellarRequestBackupPayload(candidate)) {
      if (!isStellar) {
        toast({ title: 'This is a Stellar request backup. Switch to Stellar to import it.', variant: 'destructive' });
        return;
      }
      setIsBusy(true);
      setStatusMessage(null);
      try {
        const { requests } = await stellarImportRequestBackup(candidate);
        toast({ title: `Restored ${requests} request(s).` });
        closePaymentRequestBackupModal();
      } catch (error) {
        toast({ title: error instanceof Error ? error.message : 'Failed to import payment requests.', variant: 'destructive' });
      } finally {
        setIsBusy(false);
      }
      return;
    }
    if (!owner) {
      toast({ title: 'Connect your wallet or sign in to import payment requests.', variant: 'destructive' });
      return;
    }
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const base = PAY_URL_BASE || (canUseBrowserApis() ? window.location.origin : '');
      const result = await importAllPaymentRequests(candidate, owner, base);
      await reloadPaymentRequestsInSession(poolSession);
      toast({ title: `Imported ${result.restored} new payment request(s). ${result.skipped} already existed.` });
      // Success ends the task — the toast confirms it, the modal goes away.
      // Busy stays set so the button does not flip back while it fades out.
      closePaymentRequestBackupModal();
    } catch (error) {
      toast({ title: error instanceof Error ? error.message : 'Failed to import payment requests.', variant: 'destructive' });
      setIsBusy(false);
    }
  }, [payload, urlInput, poolSession, owner, toast, closePaymentRequestBackupModal, stellarImportRequestBackup, isStellar]);

  return (
    <PaymentRequestBackupModalContext.Provider
      value={{
        openExportPaymentRequestsModal,
        openImportPaymentRequestsModal,
        closePaymentRequestBackupModal,
      }}
    >
      {children}
      <UtilityDialog footer={<>
              {mode === 'export' ? (
                exportError ? <><DialogButton onPress={closePaymentRequestBackupModal}>Close</DialogButton><DialogButton variant="primary" onPress={openExportPaymentRequestsModal}>Retry</DialogButton></> : exportCount === 0 ? <DialogButton onPress={closePaymentRequestBackupModal}>Close</DialogButton> : <>
                  {Platform.OS === 'web' ? (
                    <>
                      <DialogButton variant="secondary" onPress={handleCopy}
disabled={!payload || isBusy}>Copy</DialogButton>
                      <DialogButton variant="primary" onPress={handleDownload}
disabled={!payload || isBusy}>Download</DialogButton>
                    </>
                  ) : (
                    <DialogButton variant="primary" onPress={handleShare}
disabled={!payload || isBusy}>Share</DialogButton>
                  )}

                </>
              ) : (
                <>
                  {Platform.OS === 'web' && jsonOpen ? (
                    <DialogButton variant="secondary" onPress={handlePickFile}
disabled={isBusy}>Load file</DialogButton>
                  ) : null}
                  <DialogButton variant="secondary" onPress={closePaymentRequestBackupModal}
disabled={isBusy}>Cancel</DialogButton>
                  <DialogButton variant="primary" onPress={handleImport}
disabled={isBusy || !(urlInput.trim() || payload.trim())}>
                      {isBusy ? 'Importing…' : 'Import requests'}
                    </DialogButton>
                </>
              )}
             </>} visible={isOpen} onClose={closePaymentRequestBackupModal} onDismiss={reset} size="standard" closeDisabled={isBusy}
        title={mode === 'export' ? 'Export payment requests' : 'Import payment requests'}
        description={mode === 'export' ? 'Save your payment requests so you can restore them on another device.' : 'Restore requests from a pay link or backup.'}>
            {mode === 'export' && exportCount !== null && exportCount > 0 && !exportError && (
              <ActionNotice tone="warning">
                <ActionNoticeText>
                  This backup contains payment-request recovery keys. Keep it private.
                </ActionNoticeText>
              </ActionNotice>
            )}

            {exportError ? <DialogText tone="danger" accessibilityRole="alert">{exportError}</DialogText> : null}
            {statusMessage || (mode === 'export' && isBusy) ? (
              <DialogText>{statusMessage ?? <InlineFigureSkeleton width={152} label="Preparing backup" />}</DialogText>
            ) : null}

            {mode === 'import' && (
              <View className="gap-[8px]">
                <DialogText weight="semibold">Pay link</DialogText>
                <TextField comfortable
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={urlInput}
                  onChangeText={setUrlInput}
                  placeholder="https://…/pay/…"
                  // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
                  placeholderTextColor={colors.textMuted}
                  className={` `}
                />
                {/* JSON backup — the alternative, collapsed by default. */}
                <Pressable
                  className="mt-[6px] flex-row items-center gap-[6px] self-start"
                  onPress={() => setJsonOpen((v) => !v)}
                >
                  {/* nw-keep(data-color): chevron color is the secondary text token into the vector-icon sink */}
                  <AppIcon name={jsonOpen ? 'chevron-down' : "chevron-right"} size={14} color={colors.textSecondary} />
                  <DialogText weight="medium">Use a backup file instead</DialogText>
                </Pressable>
                {jsonOpen && (
                  <View className="gap-[8px]">
                    <ActionNotice tone="warning">
                      <ActionNoticeText>
                        Backups contain payment-request recovery keys. Keep them private.
                      </ActionNoticeText>
                    </ActionNotice>
                  </View>
                )}
              </View>
            )}
            {((mode === 'export' && exportCount !== null && exportCount > 0 && !isBusy) || jsonOpen) && (
              <View className="gap-[12px]">
                <TextField comfortable
                  multiline
                  editable={mode === 'import'}
                  selectTextOnFocus={false}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={payload}
                  onChangeText={setPayload}
                  placeholder={mode === 'export' ? 'Preparing backup...' : 'Paste payment-request backup JSON here'}
                  // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
                  placeholderTextColor={colors.textMuted}
                  className={`${mode === 'export' ? 'h-[144px] font-pp-mono' : 'h-[144px] font-pp-mono'} `}
                  // nw-keep(platform-css): textAlignVertical is not css-interop-compatible — the [textAlignVertical:top] arbitrary class compiles to nothing on native, dropping the multiline top-align
                  style={{ textAlignVertical: 'top' }}
                />
              </View>
            )}



      </UtilityDialog>
    </PaymentRequestBackupModalContext.Provider>
  );
}
