import { TextField } from '@/components/ui/form-controls';
import { SelectionMark } from '@/components/ui/selection-mark';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogButton } from '@/components/ui/dialog-button';

import React, { useLayoutEffect, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Share, View } from 'react-native';
import { useAccount } from 'wagmi';
import { useSessionChainId } from '@/hooks/use-session-chain-id';

import { useToast } from '@/components/toast-provider';
import { CopyIconButton } from '@/components/ui/copy-address';
import { loadStoredAccountExport, saveStoredAccountExport } from '@/components/sdk-provider';

import type { AccountExport } from '@/services/sdk-types';
import { usePoolSession } from '@/hooks/use-pool-session';
import { parseAccountBackup, prepareAccountBackup, type AddressBookImportResult } from '@/services/wallet-backup-encryption';
import { withBackupDeadline } from '@/services/backup-preparation';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useStellarSession } from '@/hooks/use-stellar-session';
import { STELLAR_TESTNET_ID } from '@/config/chains';
import { isStellarBackupPayload, isStellarRequestBackupPayload } from '@/services/stellar/stellar-backup';
import { stellarErrorMessage } from '@/services/stellar/stellar-copy';
import { backupTextNeedsPassword } from '@/services/account-backup-core';

type RecoveryMode = 'export' | 'import';

type AccountRecoveryModalContextType = {
  openExportNotesModal: () => void;
  openImportNotesModal: () => void;
  closeAccountRecoveryModal: () => void;
};

const missingProvider = () => {
  throw new Error('useAccountRecoveryModal must be used within an AccountRecoveryModalProvider');
};

const AccountRecoveryModalContext = createContext<AccountRecoveryModalContextType>({
  openExportNotesModal: missingProvider,
  openImportNotesModal: missingProvider,
  closeAccountRecoveryModal: missingProvider,
});

export function useAccountRecoveryModal() {
  return useContext(AccountRecoveryModalContext);
}

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function canUseBrowserApis(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined';
}

export function AccountRecoveryModalProvider({ children }: { children: React.ReactNode }) {
  const { address: walletAddress } = useAccount();
  // Session chain, not the wagmi store: exports/imports address the stored
  // account bucket the SESSION writes — the store value diverges on staging.
  const sessionChainId = useSessionChainId();
  // Stellar: the Varial account's own backup (services/stellar/stellar-backup.ts),
  // always password-sealed by the SDK.
  const { isStellar } = useChainRouter();
  const stellar = useStellarSession();
  const { exportBackup: stellarExportBackup, importBackup: stellarImportBackup, importRequestBackup: stellarImportRequestBackup } = stellar;
  const stellarAddress = isStellar && stellar.wallet.isConnected ? stellar.wallet.address ?? null : null;
  const chainId = isStellar ? STELLAR_TESTNET_ID : sessionChainId;
  const { exportAccount, importAccount, poolSession, refreshNotes, sessionAddress, isInitializing } = usePoolSession();
  const { toast } = useToast();
  // Live mirror for post-await re-reads (the closure's poolSession can be a
  // stale null while the session commits mid-parse — codex).
  const poolSessionRef = useRef(poolSession);
  useLayoutEffect(() => { poolSessionRef.current = poolSession; });
  // Effective identity: backups belong to the SESSION owner. An account-key
  // session has no wagmi address but absolutely has notes to back up (codex:
  // the backup surface didn't recognize key sessions).
  const address: string | undefined = isStellar
    ? stellarAddress ?? undefined
    : (sessionAddress ?? walletAddress ?? undefined);

  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<RecoveryMode>('export');
  const [exportPayload, setExportPayload] = useState('');
  // The (address, chainId) the CURRENT exportPayload was prepared for. Plain
  // backups carry no chain metadata, so an A-chain payload downloaded after a
  // manual switch to B would get a B filename — and importing that file on B
  // merges A's notes into B's bucket. Copy/download/share use THIS capture,
  // and the payload is invalidated whenever the live context moves off it.
  const [exportTarget, setExportTarget] = useState<{ address: string; chainId: number } | null>(null);
  const [importPayload, setImportPayload] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [statusTone, setStatusTone] = useState<'neutral' | 'success'>('neutral');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [warningMessage, setWarningMessage] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isPreparingExport, setIsPreparingExport] = useState(false);
  const [isEncryptedBackup, setIsEncryptedBackup] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [useEncryption, setUseEncryption] = useState(true);
  const [needsPassword, setNeedsPassword] = useState(false);
  const exportAttemptRef = useRef(0);
  const exportBusyRef = useRef(false);
  // Re-read after every await; an old unlock must never populate a new modal.
  const exportContextRef = useRef({ address, chainId, poolSession });
  useLayoutEffect(() => { exportContextRef.current = { address, chainId, poolSession }; });

  useEffect(() => {
    exportAttemptRef.current += 1;
    exportBusyRef.current = false;
  }, [address, chainId, poolSession]);

  const [exportScope, setExportScope] = useState({ address, chainId, poolSession });
  if (exportScope.address !== address || exportScope.chainId !== chainId || exportScope.poolSession !== poolSession) {
    setExportScope({ address, chainId, poolSession });
    setIsPreparingExport(false);
    setExportPayload('');
    setExportTarget(null);
    setIsEncryptedBackup(false);
    setPassword('');
    setConfirmPassword('');
    setStatusMessage(null);
    setStatusTone('neutral');
    setErrorMessage(null);
    setWarningMessage(null);
  }

  useEffect(() => () => { exportAttemptRef.current += 1; }, []);

  const resetMessages = useCallback(() => {
    setStatusMessage(null);
    setStatusTone('neutral');
    setErrorMessage(null);
    setWarningMessage(null);
  }, []);

  const closeAccountRecoveryModal = useCallback(() => {
    exportAttemptRef.current += 1;
    exportBusyRef.current = false;
    setIsPreparingExport(false);
    setExportPayload('');
    setExportTarget(null);
    setIsOpen(false);
    setIsImporting(false);
    setPassword('');
    setConfirmPassword('');
    setNeedsPassword(false);
    resetMessages();
  }, [resetMessages]);

  const resolveCurrentExport = useCallback(async (): Promise<AccountExport | null> => {
    const liveExport = await exportAccount();
    if (liveExport) return liveExport;
    if (!address) return null;
    return loadStoredAccountExport(address, chainId);
  }, [address, chainId, exportAccount]);

  const openExportNotesModal = useCallback(() => {
    exportAttemptRef.current += 1;
    exportBusyRef.current = false;
    setIsPreparingExport(false);
    resetMessages();
    setMode('export');
    setExportPayload('');
    setExportTarget(null);
    setIsEncryptedBackup(false);
    setPassword('');
    setConfirmPassword('');
    setUseEncryption(true);
    setStatusMessage('Choose Generate Backup, then save it privately. Never send it to support.');
    setIsOpen(true);
  }, [resetMessages]);

  const handlePrepareExport = useCallback(async () => {
    if (exportBusyRef.current) return;
    setValidationAttempt(attempt => attempt + 1);
    resetMessages();
    if (!address) { setErrorMessage('Connect your wallet first.'); return; }
    if (useEncryption || isStellar) {
      if (!password) { setErrorMessage('Enter a password.'); return; }
      if (password.length < 8) { setErrorMessage('Password must be at least 8 characters.'); return; }
      if (password !== confirmPassword) { setErrorMessage('Passwords do not match.'); return; }
    }

    const attempt = ++exportAttemptRef.current;
    const target = { address, chainId, poolSession };
    const current = () => exportAttemptRef.current === attempt
      && exportContextRef.current.address === target.address
      && exportContextRef.current.chainId === target.chainId
      && exportContextRef.current.poolSession === target.poolSession;
    exportBusyRef.current = true;
    setIsPreparingExport(true);
    try {
      const prepared = await withBackupDeadline((async () => {
        if (isStellar) {
          const backup = await stellarExportBackup(password);
          return { serialized: backup.payload, encrypted: true, warning: null, noteCount: backup.noteCount };
        }
        const data = await resolveCurrentExport();
        if (!current()) return null;
        if (!data) throw new Error('No local backup for this unlock. Try your original wallet or passkey.');
        const backup = await prepareAccountBackup(address, chainId, data, useEncryption ? password : undefined);
        return { ...backup, noteCount: data.notes.length };
      })(), isStellar ? 90_000 : undefined);
      if (!current() || !prepared) return;
      setExportPayload(prepared.serialized);
      setExportTarget({ address: target.address, chainId: target.chainId });
      setIsEncryptedBackup(prepared.encrypted);
      setStatusTone('success');
      setStatusMessage(`${prepared.encrypted ? 'Encrypted' : 'Plain'} backup ready: ${prepared.noteCount} note(s). Save it privately.`);
      setWarningMessage(prepared.warning ?? (prepared.noteCount === 0
        ? 'No notes in this backup. If funds are missing, try your original unlock.'
        : null));
    } catch (error) {
      if (!current()) return;
      const raw = error instanceof Error ? error.message : String(error);
      setErrorMessage(isStellar && /reject|denied|cancel|declined/i.test(raw) ? 'Cancelled in your wallet.'
        : isStellar ? stellarErrorMessage(raw) : raw);
    } finally {
      if (current()) {
        exportAttemptRef.current += 1;
        exportBusyRef.current = false;
        setIsPreparingExport(false);
      }
    }
  }, [address, chainId, poolSession, confirmPassword, password, resetMessages, resolveCurrentExport, useEncryption, isStellar, stellarExportBackup]);

  const openImportNotesModal = useCallback(() => {
    exportAttemptRef.current += 1;
    exportBusyRef.current = false;
    setIsPreparingExport(false);
    resetMessages();
    setMode('import');
    setExportPayload('');
    setExportTarget(null);
    setImportPayload('');
    setPassword('');
    setNeedsPassword(false);
    setIsEncryptedBackup(false);
    setIsOpen(true);
    setStatusMessage('Paste a backup to restore your notes. If it\'s password-protected, you\'ll be asked for the password.');
  }, [resetMessages]);

  // A prepared payload must not outlive the context it was prepared for: a
  // plain backup carries no chain metadata, so an A-chain payload copied or
  // downloaded after a switch to B is indistinguishable from a B backup and
  // imports A's notes into B's bucket. Clear it the moment the live
  // (address, chainId) moves off the captured target.
  if (exportTarget && (exportTarget.address !== address || exportTarget.chainId !== chainId)) {
    setExportPayload('');
    setExportTarget(null);
    setIsEncryptedBackup(false);
    if (isOpen && mode === 'export') {
      setStatusTone('neutral');
      setStatusMessage('Network or account changed. Prepare a fresh backup for the current context.');
    }
  }

  const handleCopy = useCallback(async () => {
    if (!canUseBrowserApis() || !exportPayload) return;
    try {
      await navigator.clipboard.writeText(exportPayload);
      setStatusTone('success');
      setStatusMessage('Backup copied to clipboard.');
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to copy backup.');
    }
  }, [exportPayload]);

  const handleDownload = useCallback(() => {
    if (!canUseBrowserApis() || !exportPayload || !exportTarget) return;
    try {
      const blob = new Blob([exportPayload], { type: 'application/json' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      // Name the file for the context the payload was PREPARED under — the
      // live chainId may have moved since (see exportTarget above).
      link.download = `privacy-pools-notes-${exportTarget.address.toLowerCase()}-${exportTarget.chainId}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setStatusTone('success');
      setStatusMessage('Backup downloaded.');
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to download backup.');
    }
  }, [exportTarget, exportPayload]);

  const handleShare = useCallback(async () => {
    if (!exportPayload) return;
    try {
      await Share.share({
        title: 'Privacy Pools Notes Backup',
        message: exportPayload,
      });
      setStatusTone('success');
      setStatusMessage('Backup shared.');
      setErrorMessage(null);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to share backup.');
    }
  }, [exportPayload]);

  // Every way a backup reaches the form (typed, pasted, loaded from a file)
  // goes through here, so an encrypted one always shows the password field.
  const handleImportPayloadChange = useCallback((text: string) => {
    setImportPayload(text);
    // A Stellar backup is always password-sealed.
    const encrypted = backupTextNeedsPassword(text) || isStellarBackupPayload(text);
    setNeedsPassword(encrypted);
    if (encrypted) setErrorMessage(null);
  }, []);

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
        const result = typeof reader.result === 'string' ? reader.result : '';
        // Same path as a paste, so an encrypted file shows the password field (DEV-460).
        handleImportPayloadChange(result);
        setStatusTone('neutral');
        setStatusMessage(`Loaded ${file.name}. Review it, then press Import Notes.`);
        setErrorMessage(null);
      };
      reader.onerror = () => {
        setErrorMessage('Failed to read backup file.');
      };
      reader.readAsText(file);
    };
    input.click();
  }, [handleImportPayloadChange]);

  const handleImport = useCallback(async () => {
    setValidationAttempt(attempt => attempt + 1);
    if (!importPayload.trim()) {
      setErrorMessage('Paste a backup JSON first.');
      setStatusMessage(null);
      setStatusTone('neutral');
      return;
    }

    if (!address) {
      setErrorMessage('Connect the wallet you want to recover before importing notes.');
      setStatusMessage(null);
      setStatusTone('neutral');
      return;
    }

    if (needsPassword && !password) {
      setErrorMessage('This backup is password-protected. Enter your password.');
      return;
    }

    if (isStellar && isStellarRequestBackupPayload(importPayload)) {
      // The request backup a new Stellar request downloads: no password.
      setIsImporting(true);
      resetMessages();
      try {
        const { requests } = await stellarImportRequestBackup(importPayload);
        toast({ title: `Restored ${requests} request(s).` });
        setImportPayload('');
        closeAccountRecoveryModal();
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error);
        setErrorMessage(/reject|denied|cancel|declined/i.test(raw) ? 'Cancelled in your wallet.' : stellarErrorMessage(raw));
      } finally {
        setIsImporting(false);
      }
      return;
    }

    if (isStellar) {
      if (!isStellarBackupPayload(importPayload)) {
        setErrorMessage('This is not a Stellar backup.');
        return;
      }
      setIsImporting(true);
      resetMessages();
      try {
        const { added, requests } = await stellarImportBackup(importPayload, password);
        toast({ title: `Restored ${added} note(s)${requests ? ` and ${requests} request(s)` : ''}.` });
        setPassword('');
        setNeedsPassword(false);
        setImportPayload('');
        closeAccountRecoveryModal();
      } catch (error) {
        const raw = error instanceof Error ? error.message : String(error);
        setErrorMessage(/reject|denied|cancel|declined/i.test(raw) ? 'Cancelled in your wallet.' : stellarErrorMessage(raw));
      } finally {
        setIsImporting(false);
      }
      return;
    }

    // A session initializer in flight will overwrite the storage bucket with
    // whatever snapshot it loaded BEFORE a raw save here — the import would
    // report success and then silently lose the notes (codex). Wait it out.
    if (isInitializing) {
      setErrorMessage('Your session is still initializing. Retry the import in a moment.');
      return;
    }
    setIsImporting(true);
    resetMessages();

    try {
      let book: AddressBookImportResult = { status: 'absent' };
      const accountExport = await parseAccountBackup(address, chainId, importPayload, needsPassword ? password : undefined, (r) => { book = r; });
      // Re-read the LIVE session after the await: it can commit while parsing,
      // and the render-captured null would raw-save under a live session.
      const liveSession = poolSessionRef.current;
      if (liveSession) {
        // The live session import reconciles against the chain and persists
        // only the reconciled export — pre-saving the raw backup here could
        // resurrect an already-spent note. Await it so a failure lands in
        // this catch instead of behind a premature success message.
        await importAccount(accountExport);
      } else {
        // No session to reconcile with: store the raw backup so the next
        // unlock imports it.
        saveStoredAccountExport(accountExport, address, chainId);
        refreshNotes();
      }
      // The "temporary until discovery lands" disclaimer is gone — discovery
      // shipped; this modal stays as a manual fallback.
      const bookResult = book as AddressBookImportResult;
      toast({
        title: `Imported ${accountExport.notes.length} note(s).`,
        ...(bookResult.status === 'restored' && bookResult.added > 0
          ? { description: `${bookResult.added} saved address${bookResult.added === 1 ? '' : 'es'} restored.` }
          : {}),
      });
      // A bad address-book field never blocks the notes: say so, plainly.
      if (bookResult.status === 'skipped') setWarningMessage(bookResult.message);
      setErrorMessage(null);
      setPassword('');
      setNeedsPassword(false);
      setMode('export');
      setExportPayload('');
      setIsEncryptedBackup(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Failed to import notes.');
    } finally {
      setIsImporting(false);
    }
  }, [address, chainId, importAccount, importPayload, needsPassword, password, isInitializing, refreshNotes, resetMessages, toast, isStellar, stellarImportBackup, stellarImportRequestBackup, closeAccountRecoveryModal]);

  const subtitle = useMemo(() => {
    if (!address) {
      return 'Connect your wallet to export or import the local note backup for this chain.';
    }
    return `Account ${truncateAddress(address)} on chain ${chainId}`;
  }, [address, chainId]);

  return (
    <AccountRecoveryModalContext.Provider
      value={{ openExportNotesModal, openImportNotesModal, closeAccountRecoveryModal }}
    >
      {children}
      <AccountRecoveryDialog isOpen={isOpen} closeAccountRecoveryModal={closeAccountRecoveryModal} errorMessage={errorMessage} validationAttempt={validationAttempt} mode={mode} subtitle={subtitle} address={address} statusMessage={statusMessage} statusTone={statusTone} warningMessage={warningMessage} exportPayload={exportPayload} isStellar={isStellar} isPreparingExport={isPreparingExport} useEncryption={useEncryption} setUseEncryption={setUseEncryption} password={password} setPassword={setPassword} confirmPassword={confirmPassword} setConfirmPassword={setConfirmPassword} handlePrepareExport={handlePrepareExport} isEncryptedBackup={isEncryptedBackup} importPayload={importPayload} handleImportPayloadChange={handleImportPayloadChange} needsPassword={needsPassword} handleCopy={handleCopy} handleDownload={handleDownload} handleShare={handleShare} handlePickFile={handlePickFile} handleImport={handleImport} isImporting={isImporting} />
    </AccountRecoveryModalContext.Provider>
  );
}


export function AccountRecoveryDialog({ isOpen, closeAccountRecoveryModal, errorMessage, validationAttempt, mode, subtitle, address, statusMessage, statusTone, warningMessage, exportPayload, isStellar, isPreparingExport, useEncryption, setUseEncryption, password, setPassword, confirmPassword, setConfirmPassword, handlePrepareExport, isEncryptedBackup, importPayload, handleImportPayloadChange, needsPassword, handleCopy, handleDownload, handleShare, handlePickFile, handleImport, isImporting }: {
  isOpen: boolean; closeAccountRecoveryModal: () => void; errorMessage: string | null; validationAttempt: number;
  mode: 'export' | 'import'; subtitle: string; address?: string;
  statusMessage: string | null; statusTone: 'neutral' | 'success'; warningMessage: string | null;
  exportPayload: string; isStellar: boolean; isPreparingExport: boolean;
  useEncryption: boolean; setUseEncryption: React.Dispatch<React.SetStateAction<boolean>>;
  password: string; setPassword: (value: string) => void;
  confirmPassword: string; setConfirmPassword: (value: string) => void;
  handlePrepareExport: () => void; isEncryptedBackup: boolean; importPayload: string;
  handleImportPayloadChange: (value: string) => void; needsPassword: boolean;
  handleCopy: () => void; handleDownload: () => void; handleShare: () => void;
  handlePickFile: () => void; handleImport: () => void; isImporting: boolean;
}) {
  const busy = isPreparingExport || isImporting;
  const restored = mode === 'import' && statusTone === 'success';
  const initialMessage = statusMessage?.startsWith('Choose Generate Backup') || statusMessage?.startsWith('Paste a backup to restore');
  return <UtilityDialog visible={isOpen} onClose={closeAccountRecoveryModal} closeDisabled={busy} size="standard"
    resetScrollKey={errorMessage ? `${validationAttempt}:${errorMessage}` : null}
    title={mode === 'export' ? 'Export notes' : 'Import notes'}
    description={mode === 'export' ? 'Save a backup of your private notes.' : 'Restore your notes from a saved backup.'}
    footer={restored ? <DialogButton onPress={closeAccountRecoveryModal}>Done</DialogButton> : <>
      {!exportPayload && <DialogButton onPress={closeAccountRecoveryModal} disabled={busy}>Cancel</DialogButton>}
      {restored ? null : mode === 'export' ? exportPayload ? <>
        {Platform.OS === 'web' ? <>
          <DialogButton onPress={handleCopy} disabled={busy}>Copy</DialogButton>
          <DialogButton variant="primary" onPress={handleDownload} disabled={busy}>Download backup</DialogButton>
        </> : <DialogButton variant="primary" onPress={handleShare} disabled={busy}>Share backup</DialogButton>}
      </> : <DialogButton variant="primary" onPress={handlePrepareExport} disabled={busy}>{isPreparingExport ? 'Preparing…' : 'Generate backup'}</DialogButton>
      : <DialogButton variant="primary" onPress={handleImport} disabled={busy || !importPayload.trim()}>{isImporting ? 'Importing…' : 'Import notes'}</DialogButton>}
    </>}>
    <View className="flex-row flex-wrap items-center gap-[8px]"><DialogText tone="muted">{subtitle}</DialogText>{address ? <CopyIconButton value={address} /> : null}</View>
    {errorMessage ? <DialogText tone="danger" accessibilityRole="alert">{errorMessage}</DialogText> : null}
    {warningMessage ? <DialogNotice tone="warning"><DialogText>{warningMessage}</DialogText></DialogNotice>
      : mode === 'export' ? <DialogNotice tone="warning"><DialogText>Keep this backup private. Never send it to support.</DialogText></DialogNotice> : null}
    {statusMessage && !initialMessage ? <DialogText>{statusMessage}</DialogText> : null}
    {restored ? null : mode === 'export' ? exportPayload ? <View className="gap-[8px]">
      <DialogText weight="medium">{isEncryptedBackup ? 'Encrypted backup' : 'Unencrypted backup'}</DialogText>
      <TextField comfortable multiline editable={false} selectTextOnFocus value={exportPayload} accessibilityLabel="Backup" className="h-[144px] font-pp-mono" />
    </View> : <View className="gap-[16px]">
      {!isStellar && <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: useEncryption }} className="min-h-[44px] flex-row items-center gap-[10px]" onPress={() => setUseEncryption(v => !v)} disabled={busy}>
        <SelectionMark selected={useEncryption} /><DialogText tone="default">Encrypt with password</DialogText>
      </Pressable>}
      {!isStellar && !useEncryption && <DialogText testID="backup-recipients-encrypted-only">Recipients are only saved in password-protected backups.</DialogText>}
      {(useEncryption || isStellar) && <>
        <View className="gap-[8px]"><DialogText weight="medium">Password</DialogText><TextField comfortable secureTextEntry autoCapitalize="none" autoCorrect={false} value={password} editable={!busy} onChangeText={setPassword} placeholder="At least 8 characters" accessibilityLabel="Backup password" /></View>
        <View className="gap-[8px]"><DialogText weight="medium">Confirm password</DialogText><TextField comfortable secureTextEntry autoCapitalize="none" autoCorrect={false} value={confirmPassword} editable={!busy} onChangeText={setConfirmPassword} accessibilityLabel="Confirm backup password" /></View>
      </>}
    </View> : <View className="gap-[12px]">
      <View className="flex-row items-center justify-between"><DialogText weight="medium">Backup</DialogText>{Platform.OS === 'web' && <DialogButton onPress={handlePickFile} disabled={busy}>Load file</DialogButton>}</View>
      <TextField comfortable multiline autoCapitalize="none" autoCorrect={false} value={importPayload} editable={!busy} onChangeText={handleImportPayloadChange} placeholder="Paste backup JSON" accessibilityLabel="Backup JSON" className="h-[144px] font-pp-mono" />
      {needsPassword && <View className="gap-[8px]"><DialogText weight="medium">Backup password</DialogText><TextField comfortable secureTextEntry autoCapitalize="none" autoCorrect={false} value={password} editable={!busy} onChangeText={setPassword} accessibilityLabel="Backup password" /></View>}
    </View>}
  </UtilityDialog>;
}
