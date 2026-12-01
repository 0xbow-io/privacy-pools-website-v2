import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { DialogActions } from '@/components/ui/dialog-actions';
import { AccountKeyReadState } from '@/components/account-key-read-state';
import { AccountKeyScannerView } from '@/components/account-key-scanner-view';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { TextField } from '@/components/ui/form-controls';
import { UtilityIconButton } from '@/components/ui/menu-controls';
import { AppIcon } from '@/components/ui/app-icon';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Linking, Pressable, Text, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useBackHandler } from '@/hooks/use-back-handler';
import { MobileAccountKeysContext, type MobileAccountKeysView } from '@/components/mobile-account-keys-context';
import {
  formatTransferCode,
  generateTransferCode,
  isTransferPayload,
  openAccountKeyTransfer,
} from '@/services/account-key-transfer';
import { transferKdf } from '@/services/account-key-transfer-kdf';
import {
  MAX_ACCOUNT_KEY_NAME,
  createAccountKeyStore,
  keyInUse,
  reconcileActiveId,
  retryTransientOnce,
  type AccountKeyList,
  type ListedAccountKey,
  type SecureKV,
  type StoredAccountKey,
} from '@/services/mobile-account-key-store';

// This device only, never in a backup, readable once the phone is unlocked.
const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

const secureKV: SecureKV = {
  get: (key) => SecureStore.getItemAsync(key, SECURE_OPTIONS),
  set: (key, value) => SecureStore.setItemAsync(key, value, SECURE_OPTIONS),
  remove: (key) => SecureStore.deleteItemAsync(key, SECURE_OPTIONS),
};

const shortAddress = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

// 'failed': a decrypt failed. The camera stays off until the user taps
// Try again, so the same QR is not re-scanned into another 64 MiB Argon2id.
type SheetView = 'list' | 'code' | 'scan' | 'opening' | 'failed';

const BOOT_RETRY_MS = [500, 1500, 4000, 10000];

/**
 * Native: account keys imported from the web, kept in SecureStore. The
 * active one drives the session exactly like a pasted account key
 * (signInWithAccountKey), and signs back in on the next launch.
 *
 * Import: the phone makes the transfer code (memory only, gone when the
 * sheet closes), the user types it on the web, the phone scans the QR and
 * decrypts. Nothing here makes a network request.
 */
export function MobileAccountKeysProvider({ children }: { children: ReactNode }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { signInWithAccountKey, signOutAccountKey, identityMode, keyFingerprint } = usePoolSession();
  const store = useMemo(() => createAccountKeyStore(secureKV), []);
  // The session's full identity (address + signatures) when it is an account
  // key. This, not the stored active id nor the address, says which saved key
  // is in use: a key pasted in the wallet modal becomes the session without
  // passing through this store, and one address can have several keys.
  const liveKeyFingerprint = identityMode === 'key' ? keyFingerprint : null;

  const [list, setList] = useState<AccountKeyList>({ keys: [], activeId: null });
  // False until the store has been read once; nothing reconciles against an unread list.
  const [loaded, setLoaded] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  // Sign-ins this provider started and has not seen finish.
  const [signingIn, setSigningIn] = useState(0);
  const [visible, setVisible] = useState(false);
  const [view, setView] = useState<SheetView>('list');
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const scanLockRef = useRef(false);
  // Bumped whenever the import is abandoned, so a late decrypt is dropped.
  const importEpochRef = useRef(0);

  /** The store's contents, or null when it could not be read (never "empty"). */
  const refresh = useCallback(async () => {
    setReadFailed(false);
    try {
      const next = await store.list();
      setList(next);
      setLoaded(true);
      return next;
    } catch {
      setReadFailed(true);
      return null;
    }
  }, [store]);

  // After a write we know succeeded, a failed re-read must not leave the
  // screen on the old state: fold the row and active id in locally.
  const refreshAfterWrite = useCallback(async (entry: ListedAccountKey) => {
    if (await refresh()) return;
    setList((prev) => ({
      keys: prev.keys.some((k) => k.id === entry.id) ? prev.keys : [...prev.keys, entry],
      activeId: entry.id,
    }));
  }, [refresh]);

  // A switch from here (write the new active id, then sign in) is counted
  // from its first write to the end of the sign-in, so the reconcile below
  // never sees "active = new, session = old" and flips it back.
  const switching = useCallback(async <T,>(run: () => Promise<T>): Promise<T> => {
    setSigningIn((n) => n + 1);
    try {
      return await run();
    } finally {
      setSigningIn((n) => n - 1);
    }
  }, []);

  // Once more on a transient key-source switch (KeySourceChangedError).
  const signIn = useCallback(
    (secret: string) => retryTransientOnce(() => signInWithAccountKey(secret)),
    [signInWithAccountKey],
  );

  const activate = useCallback((id: string) => switching(async () => {
    const secret = await store.secret(id);
    if (!secret) throw new Error('This key could not be read. Remove it and import it again.');
    await store.setActive(id);
    const row = list.keys.find((k) => k.id === id);
    if (row) await refreshAfterWrite(row);
    else await refresh();
    await signIn(secret);
  }), [switching, store, list.keys, refreshAfterWrite, refresh, signIn]);

  // Launch: sign back in with the active key, once the store is readable.
  // A failed read (keystore locked, transient error) is retried with backoff
  // and on return to the foreground, never taken as "no keys".
  const bootRef = useRef<'pending' | 'running' | 'done'>('pending');
  const boot = useCallback(async (): Promise<boolean> => {
    if (bootRef.current !== 'pending') return true;
    bootRef.current = 'running';
    const current = await refresh();
    if (!current) {
      bootRef.current = 'pending';
      return false;
    }
    bootRef.current = 'done';
    if (current.activeId) {
      try {
        await activate(current.activeId);
      } catch {
        // The session surfaces its own error; the key stays saved.
      }
    }
    return true;
  }, [refresh, activate]);
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempt = 0;
    const tick = async () => {
      if (cancelled) return;
      const ok = await boot();
      if (!ok && !cancelled && attempt < BOOT_RETRY_MS.length) {
        timer = setTimeout(() => { void tick(); }, BOOT_RETRY_MS[attempt++]);
      }
    };
    void tick();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void boot();
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [boot]);

  // Keep the stored active id on the key actually in use, so launch resumes
  // the key the user last used: a saved key pasted in the wallet modal
  // becomes active, an unsaved one clears it. Skipped while a sign-in from
  // here is in flight (the session still shows the previous key).
  // The rendered list can be stale (a re-read failed), so the decision is
  // made again on a fresh read, and a failed read changes nothing.
  useEffect(() => {
    if (!loaded || signingIn > 0) return;
    if (reconcileActiveId(list, liveKeyFingerprint) === undefined) return;
    let cancelled = false;
    void (async () => {
      const fresh = await refresh();
      if (cancelled || !fresh) return;
      const next = reconcileActiveId(fresh, liveKeyFingerprint);
      if (next === undefined) return;
      await store.setActive(next);
      await refresh();
    })().catch(() => undefined);
    return () => { cancelled = true; };
  }, [loaded, signingIn, list, liveKeyFingerprint, store, refresh]);

  const inUseId = keyInUse(list, liveKeyFingerprint);

  const resetImport = useCallback(() => {
    importEpochRef.current++;
    setCode(null);
    scanLockRef.current = false;
  }, []);

  const open = useCallback((next: MobileAccountKeysView = 'list') => {
    setError(null);
    setRenaming(null);
    resetImport();
    if (next === 'import') {
      setCode(generateTransferCode());
      setView('code');
    } else {
      setView('list');
    }
    setVisible(true);
    void refresh();
  }, [refresh, resetImport]);

  const close = useCallback(() => {
    setVisible(false);
    setView('list');
    setError(null);
    setRenaming(null);
    resetImport();
  }, [resetImport]);
  useBackHandler(visible, close);

  const signedOut = useCallback(() => {
    void store.setActive(null).then(refresh, refresh);
  }, [store, refresh]);

  const startImport = useCallback(() => {
    setError(null);
    importEpochRef.current++;
    scanLockRef.current = false;
    setCode(generateTransferCode());
    setView('code');
  }, []);

  const onScanned = useCallback(async (result: BarcodeScanningResult) => {
    if (scanLockRef.current || !code) return;
    if (!isTransferPayload(result.data)) return; // keep scanning past other QRs
    scanLockRef.current = true;
    const epoch = importEpochRef.current;
    setView('opening');
    setError(null);
    let encoded: string;
    try {
      encoded = await openAccountKeyTransfer({ code, payload: result.data, kdf: transferKdf });
    } catch (err) {
      if (importEpochRef.current !== epoch) return;
      // Stay locked: the same QR is likely still in view, and every pass is
      // another 64 MiB Argon2id. Only Try again unlocks the camera.
      setError(errorText(err));
      setView('failed');
      return;
    }
    // Closed while decrypting: the user walked away, so keep nothing.
    if (importEpochRef.current !== epoch) return;
    await switching(async () => {
      let entry: ListedAccountKey;
      try {
        entry = await store.add(encoded);
      } catch (err) {
        setError(errorText(err));
        setView('failed');
        return;
      }
      setCode(null);
      // The key is saved: show it even if the re-read fails.
      await refreshAfterWrite(entry);
      setView('list');
      setBusyId(entry.id);
      try {
        await signIn(encoded);
        close();
      } catch (err) {
        // Saved, but the session did not start: stay on the list to retry.
        setError(errorText(err));
      } finally {
        setBusyId(null);
      }
    });
  }, [code, store, refreshAfterWrite, signIn, close, switching]);

  const retryScan = useCallback(() => {
    setError(null);
    scanLockRef.current = false;
    setView('scan');
  }, []);

  const switchTo = useCallback(async (entry: StoredAccountKey) => {
    if (busyId) return;
    setBusyId(entry.id);
    setError(null);
    try {
      await activate(entry.id);
      close();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusyId(null);
    }
  }, [busyId, activate, close]);

  const saveRename = useCallback(async () => {
    if (!renaming) return;
    try {
      await store.rename(renaming.id, renaming.name);
      setRenaming(null);
      await refresh();
    } catch (err) {
      setError(errorText(err));
    }
  }, [renaming, store, refresh]);

  const confirmRemove = useCallback((entry: StoredAccountKey) => {
    Alert.alert('Remove key?', `${entry.name} is deleted from this phone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            // Sign out only when the session IS this row (same full identity),
            // not another key for the same address, not the last one picked.
            const isSession = inUseId === entry.id;
            await store.remove(entry.id);
            if (isSession) {
              signOutAccountKey();
              await store.setActive(null).catch(() => undefined);
            }
          })().catch((err) => setError(errorText(err))).finally(() => { void refresh(); });
        },
      },
    ]);
  }, [inUseId, store, signOutAccountKey, refresh]);

  const value = useMemo(() => ({
    available: true,
    count: list.keys.length,
    open,
    signedOut,
  }), [list.keys.length, open, signedOut]);

  return (
    <MobileAccountKeysContext.Provider value={value}>
      {children}
      <UtilityDialog visible={visible} onClose={close} dismissOnBackdrop title={view === 'list' ? 'Account keys' : 'Import account key from web'}>
            {view === 'list' ? (!loaded ? <AccountKeyReadState failed={readFailed} onRetry={() => { void refresh(); }} /> :
              <AccountKeyListView
                colors={colors}
                list={list}
                busyId={busyId}
                inUseId={inUseId}
                renaming={renaming}
                setRenaming={setRenaming}
                onSaveRename={saveRename}
                onSwitch={switchTo}
                onRemove={confirmRemove}
                onImport={startImport}
              />
            ) : null}

            {view === 'code' && code ? (
              <View className="gap-[14px]">
                <DialogText >
                  On the web, open Export account key to mobile and type this code.
                </DialogText>
                <Text
                  selectable={false}
                  testID="ak-transfer-code"
                  className="rounded-control border border-border px-[12px] py-[16px] text-center font-pp-mono text-[26px] tracking-[3px] text-text"
                >
                  {formatTransferCode(code)}
                </Text>
                <DialogText tone="muted">Never share this code.</DialogText>
                <DialogActions><DialogButton
                  onPress={retryScan}
                  variant="primary"
                >
                  Scan QR
                </DialogButton></DialogActions>
              </View>
            ) : null}

            {(view === 'scan' || view === 'opening' || view === 'failed') && code ? (
              <Scanner
                error={error}
                state={view}
                code={code}
                onScanned={onScanned}
                onRetry={retryScan}
                onBack={() => { setError(null); setView('code'); }}
              />
            ) : null}

            {error && view !== 'failed' ? <DialogText tone="danger">{error}</DialogText> : null}
      </UtilityDialog>
    </MobileAccountKeysContext.Provider>
  );
}

export function AccountKeyListView({
  colors, list, busyId, inUseId, renaming, setRenaming, onSaveRename, onSwitch, onRemove, onImport,
}: {
  colors: typeof Colors.light;
  list: AccountKeyList;
  busyId: string | null;
  /** The saved key the live session is (by address), or null. */
  inUseId: string | null;
  renaming: { id: string; name: string } | null;
  setRenaming: (r: { id: string; name: string } | null) => void;
  onSaveRename: () => void;
  onSwitch: (entry: StoredAccountKey) => void;
  onRemove: (entry: StoredAccountKey) => void;
  onImport: () => void;
}) {
  return (
    <View className="gap-[12px]">
      {list.keys.length === 0 ? (
        <DialogText >No keys on this phone yet.</DialogText>
      ) : (
        <View className="gap-[8px]">
          {list.keys.map((entry) => {
            const active = inUseId === entry.id;
            const editing = renaming?.id === entry.id;
            return (
              <View
                key={entry.id}
                className={`flex-row items-center gap-[10px] rounded-control border px-[12px] py-[10px] ${active ? 'border-primary' : 'border-border-light'}`}
              >
                {editing ? <View className="min-w-0 flex-1 gap-[2px]">
                  <TextField comfortable
                    accessibilityLabel="Account key name"
                    value={renaming.name}
                    onChangeText={name => setRenaming({ id: entry.id, name })}
                    onSubmitEditing={onSaveRename}
                    autoFocus maxLength={MAX_ACCOUNT_KEY_NAME} returnKeyType="done"
                  />
                  <DialogText tone="muted">{shortAddress(entry.address)}{active ? '  ·  In use' : ''}</DialogText>
                </View> : <Pressable className="min-w-0 flex-1 gap-[2px]" disabled={active || !!busyId} onPress={() => onSwitch(entry)} accessibilityRole="button" accessibilityLabel={`Use ${entry.name}`}>
                  <DialogText weight="medium" tone="default" numberOfLines={1}>{entry.name}</DialogText>
                  <DialogText tone="muted">{shortAddress(entry.address)}{active ? '  ·  In use' : ''}</DialogText>
                </Pressable>}
                {busyId === entry.id ? <ProgressIndicator color={colors.textSecondary} /> : null}
                {editing ? (
                  <UtilityIconButton onPress={onSaveRename} accessibilityLabel="Save name">
                    <AppIcon name="check" size={20} color={colors.text} />
                  </UtilityIconButton>
                ) : (
                  <UtilityIconButton onPress={() => setRenaming({ id: entry.id, name: entry.name })} accessibilityLabel={`Rename ${entry.name}`}>
                    <AppIcon name="pencil" size={18} color={colors.textSecondary} />
                  </UtilityIconButton>
                )}
                <UtilityIconButton onPress={() => onRemove(entry)} accessibilityLabel={`Remove ${entry.name}`}>
                  <AppIcon name="trash" size={18} color={colors.textSecondary} />
                </UtilityIconButton>
              </View>
            );
          })}
        </View>
      )}
      <DialogActions><DialogButton onPress={onImport} variant="primary" testID="ak-import-from-web">
        Import account key from web
      </DialogButton></DialogActions>
    </View>
  );
}

function Scanner({
  state, code, error, onScanned, onRetry, onBack,
}: {
  error: string | null;
  state: 'scan' | 'opening' | 'failed';
  code: string;
  onScanned: (result: BarcodeScanningResult) => void;
  onRetry: () => void;
  onBack: () => void;
}) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') void getPermission();
    });
    return () => subscription.remove();
  }, [getPermission]);
  return <AccountKeyScannerView permission={permission} state={state} code={code} error={error}
    onRequestPermission={() => { void requestPermission(); }} onOpenSettings={() => { void Linking.openSettings(); }}
    onRetry={onRetry} onBack={onBack}
    // nw-keep(third-party-style-api): CameraView accepts native style rather than NativeWind classes.
    camera={<CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={onScanned} />} />;
}
