import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import React, { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';
import { useAccount } from 'wagmi';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useActiveEvmChain } from '@/hooks/use-active-evm-chain';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useStellarSession } from '@/hooks/use-stellar-session';
import { getChainConfig } from '@/config/chains';
import { LEGACY_CONFIG } from '@/config/env';
import { buildViewingKeyOverview } from '@/services/viewing-key-overview';
import { getCachedViewingKey, isViewingKeyRegistryFresh } from '@/services/viewing-key-cache';
import { onRegistrySynced } from '@/services/keystore-registry-events';
import { useAccounting } from '@/components/accounting-modal-provider';
import { ExportKeysModal } from '@/components/export-keys-modal';

/**
 * The account viewing key, in a modal of its own (Privacy & keys -> Viewing
 * Key). It used to be a collapsible section at the bottom of "Export for
 * accounting", where its PERMANENT / SEES EVERYTHING warning sat right under
 * the export's "without exposing your master key" promise and read as a
 * contradiction (boss, 2026-08-29). The two are different things: the export
 * discloses selected transactions; this key reads everything. So they no
 * longer share a modal, and each points at the other where it helps.
 */
type ViewingKeyModalContextType = {
  openViewingKey: () => void;
  closeViewingKey: () => void;
  /** The window that hands out the account's private keys, one at a time. */
  openExportKeys: () => void;
  isOpen: boolean;
};

const ViewingKeyModalContext = createContext<ViewingKeyModalContextType>({
  openViewingKey: () => {},
  closeViewingKey: () => {},
  openExportKeys: () => {},
  isOpen: false,
});

export function useViewingKeyModal() {
  return useContext(ViewingKeyModalContext);
}

export function ViewingKeyModalProvider({ children }: { children: React.ReactNode }) {
  const { address, isConnected } = useAccount();
  const { keystoreManager, keysReady, sessionAddress } = usePoolSession();
  const { openAccounting } = useAccounting();
  // The account the viewing key belongs to: the PoolSession owner. In
  // account-key mode a connected wallet is only the payer, not the owner.
  const viewingKeyOwner = (sessionAddress ?? address) as `0x${string}` | undefined;
  const activeEvmChainId = useActiveEvmChain().id;
  // The derived X25519 PUBLIC key and whether the on-chain Keystore publishes
  // the same one. Only the public half is ever read here; the private half
  // decrypts the whole history and stays on the device.
  // Stellar derives its own key pair from the Varial account's signature, and
  // its keystore is a Soroban contract: the Stellar account store holds the
  // public half and reads the published one on its sync clock, so this modal
  // only displays them (opening it causes no request).
  const { isStellar } = useChainRouter();
  const stellar = useStellarSession();
  const evmDerivedViewingPublicKey = useMemo(() => {
    if (!keysReady || !keystoreManager) return null;
    try { return String(keystoreManager.getViewingKeyPair().publicKey); } catch { return null; }
  }, [keysReady, keystoreManager]);
  const derivedViewingPublicKey = isStellar ? stellar.viewingPublicKey : evmDerivedViewingPublicKey;
  const signedIn = isStellar ? stellar.wallet.isConnected : isConnected || !!sessionAddress;
  const keysDerived = isStellar ? stellar.unlocked : keysReady;
  const [isOpen, setIsOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const openViewingKey = useCallback(() => {
    setCopied(false);
    setIsOpen(true);
  }, []);
  const closeViewingKey = useCallback(() => setIsOpen(false), []);
  const [exportOpen, setExportOpen] = useState(false);
  const openExportKeys = useCallback(() => setExportOpen(true), []);
  const closeExportKeys = useCallback(() => setExportOpen(false), []);

  // Read only the bulk registry cache. Account/chain changes select a new
  // snapshot immediately, so a previous account's status never paints first.
  const readPublishedKey = useCallback((): string | null | undefined => {
    if (isStellar || !isOpen || !viewingKeyOwner || !derivedViewingPublicKey) return undefined;
    const cfg = getChainConfig(activeEvmChainId);
    if (!cfg?.contracts) return undefined;
    const keystoreAddr = LEGACY_CONFIG?.keystore ?? cfg.contracts.keystoreAddress;
    if (!isViewingKeyRegistryFresh(activeEvmChainId, keystoreAddr)) return null;
    return String(getCachedViewingKey(activeEvmChainId, viewingKeyOwner, keystoreAddr) ?? `0x${'0'.repeat(64)}`);
  }, [isStellar, isOpen, viewingKeyOwner, derivedViewingPublicKey, activeEvmChainId]);
  const subscribePublishedKey = useCallback((onChange: () => void) => {
    if (isStellar || !isOpen || !viewingKeyOwner || !derivedViewingPublicKey) return () => {};
    return onRegistrySynced(onChange);
  }, [isStellar, isOpen, viewingKeyOwner, derivedViewingPublicKey]);
  const evmOnChainViewingKey = useSyncExternalStore(subscribePublishedKey, readPublishedKey, () => undefined);
  const onChainViewingKey = isStellar ? stellar.onChainViewingKey : evmOnChainViewingKey;
  const viewingKeyOverview = useMemo(
    () => buildViewingKeyOverview(derivedViewingPublicKey, onChainViewingKey),
    [derivedViewingPublicKey, onChainViewingKey],
  );

  const copy = useCallback(async (text: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* noop */ }
  }, []);

  const value = useMemo(() => ({ openViewingKey, closeViewingKey, openExportKeys, isOpen }), [openViewingKey, closeViewingKey, openExportKeys, isOpen]);

  return (
    <ViewingKeyModalContext.Provider value={value}>
      {children}
      <ExportKeysModal visible={exportOpen} onClose={closeExportKeys} />
      <UtilityDialog footer={<>
        <DialogButton onPress={() => { closeViewingKey(); openAccounting(); }} testID="viewing-key-open-accounting">Export for accounting</DialogButton>
        {!isStellar && signedIn ? (
          <DialogButton variant="primary" onPress={() => { closeViewingKey(); openExportKeys(); }} testID="viewing-key-open-export">Export keys</DialogButton>
        ) : null}
      </>}
        visible={isOpen} onClose={closeViewingKey} size="standard" title="Viewing key" bodyTestID="viewing-key-overview">
            <View className="gap-[12px]">
              <DialogText >
                Senders use your public viewing key to send you private notes.
              </DialogText>

              {/* The PUBLIC key: what senders encrypt to. Safe to show and copy.
                  The private key is only shown by the Export keys window. */}
              {signedIn ? (
                <View className="gap-[6px]">
                  <View className="flex-row flex-wrap items-center justify-between gap-[8px] rounded-control border border-border-light bg-card-background px-[12px] py-[9px]">
                    <DialogText
                      tone="default" className="flex-1"
                      numberOfLines={1}
                      testID="viewing-key-public"
                      accessibilityLabel={viewingKeyOverview.publicKey ? `Public viewing key ${viewingKeyOverview.publicKey}` : 'Public viewing key'}
                    >
                      {viewingKeyOverview.shortKey ?? (keysDerived ? 'Key unavailable' : 'Sign in to derive your key')}
                    </DialogText>
                    <DialogText tone="muted" weight="medium" className="tracking-[0.3px]">public viewing key</DialogText>
                    {viewingKeyOverview.publicKey ? (
                      <Pressable
                        onPress={() => copy(viewingKeyOverview.publicKey!)}
                        accessibilityRole="button"
                        accessibilityLabel="Copy public viewing key"
                        testID="viewing-key-copy"
                        hitSlop={6}
                      >
                        <DialogText weight="medium" className="text-tint">{copied ? 'Copied' : 'Copy'}</DialogText>
                      </Pressable>
                    ) : null}
                  </View>
                  {viewingKeyOverview.publicKey ? (
                    <DialogText  testID="viewing-key-status">
                      {onChainViewingKey === undefined ? 'Checking the published key...' : viewingKeyOverview.statusText}
                    </DialogText>
                  ) : null}
                </View>
              ) : (
                <DialogText >
                  Connect or sign in to see this account&apos;s public viewing key.
                </DialogText>
              )}

              <DialogNotice tone="warning" title="Keep the private key secret">
                <DialogText>The private viewing key reads all past and future notes. It cannot be rotated here, so sharing it cannot be undone. To let someone follow this account without spending, export a view-only key.</DialogText>
              </DialogNotice>
              <DialogText>To share selected transactions, use Export for accounting.</DialogText>

            </View>

      </UtilityDialog>
    </ViewingKeyModalContext.Provider>
  );
}
