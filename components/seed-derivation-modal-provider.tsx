import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { ProgressIndicator } from '@/components/ui/progress-indicator';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useAccount, useConfig, useDisconnect } from 'wagmi';
import { getAccount } from 'wagmi/actions';

import { usePoolSession } from '@/hooks/use-pool-session';
import { KeySourceChangedError } from '@/components/sdk-provider';
import { AccountUnlockHelp } from '@/components/account-unlock-help';
import { useChainRouter } from '@/hooks/use-chain-router';
import { peekAutoSignArm, shouldAutoSignAfterConnect, subscribeAutoSignArm, takeAutoSignArm } from '@/services/auto-sign-after-connect';
import { canOpenShieldFor, openShieldFor } from '@/services/shield-for-intent';
import { isCoinbaseWalletIdentity, resolveWalletIdentity } from '@/services/wallet-signature-timeout';
import { passkeySecondaryChoice, type PasskeyPick } from '@/services/passkey-unlock-plan';
import { BASE_APP_NOTICE_BODY, BASE_APP_NOTICE_TITLE, BASE_APP_USE_ANOTHER_WALLET, isBaseAppCannotSign } from '@/services/base-app-passkey-choice';
import { waitForReconnectSettled, walletErrorLine } from '@/services/wallet-reconnect';
import { useOpenWalletPicker } from '@/components/wallet-connect-modal-provider';

/** After this long without a wallet answer, say so and let the user close. */
const SLOW_SIGN_HINT_MS = 30_000;

// Mostly on-demand. The one automatic case is DEV-522: right after the user
// connects a wallet from the picker, the signature is requested straight away
// (services/auto-sign-after-connect.ts decides when). Otherwise it appears when a
// flow that actually needs the derived keys starts (deposit, withdraw, send,
// request, ragequit — those providers gate their opens on keysReady) or when
// opened from the header menu. Pass `onSigned` to continue the interrupted
// action right after a successful signature.

type SeedDerivationModalContextType = {
  openSeedDerivationModal: (options?: { onSigned?: () => void }) => void;
  closeSeedDerivationModal: () => void;
  /** Whether the unlock dialog is showing — the modal URL bridge watches this
   *  to detect a cancelled unlock and retire stale deep-link entries. */
  isOpen: boolean;
};

const SeedDerivationModalContext = createContext<SeedDerivationModalContextType>({
  openSeedDerivationModal: () => {},
  closeSeedDerivationModal: () => {},
  isOpen: false,
});

export function useSeedDerivationModal() {
  return useContext(SeedDerivationModalContext);
}

export function SeedDerivationModalProvider({ children }: { children: React.ReactNode }) {
  const { address, status, connector } = useAccount();
  const [walletIdentity, setWalletIdentity] = useState<{ connector: typeof connector; address: typeof address; coinbase: boolean } | null>(null);
  // A generic injected/WalletConnect connector is not the wallet's identity.
  // Wait for its local provider metadata before consuming the connect arm.
  // Key the result to this connection so a late answer cannot classify another.
  const isCoinbaseWallet = walletIdentity && walletIdentity.connector === connector && walletIdentity.address === address
    ? walletIdentity.coinbase : null;
  if (status !== 'connected' && walletIdentity !== null) setWalletIdentity(null);
  useEffect(() => {
    if (status !== 'connected') return;
    let cancelled = false;
    void resolveWalletIdentity(connector).then((identity) => {
      if (!cancelled) setWalletIdentity({ connector, address, coinbase: isCoinbaseWalletIdentity(identity) });
    });
    return () => { cancelled = true; };
  }, [connector, address, status]);
  // The wallet the open prompt belongs to: a rejection that arrives after a
  // wallet switch must not paint the new wallet's dialog. Read the CURRENT
  // account synchronously from the wagmi store, not from a ref mirrored by a
  // passive effect that may not have flushed yet (codex on 7bedb0a).
  const wagmiConfig = useConfig();
  const {
    keysReady, ensureInitialized, error, passkeyActive, isInitializing, identityMode,
    isSmartWallet, smartWalletProbeSettled, passkeyPreviewEnabled, signerRefusedDerivation, sessionTarget,
    choosePasskeyForRefusedSigner, baseAppCannotSign, hasRememberedPasskey, passkeyTapRequests, walletSignPhase,
  } = usePoolSession();
  const { disconnectAsync } = useDisconnect();
  const openWalletPicker = useOpenWalletPicker();

  const [isOpen, setIsOpen] = useState(false);
  // DEV-576: wagmi is restoring the connection (MetaMask mobile injects its
  // provider late). Sign in waits instead of failing; the provider also waits
  // for the reconnect to settle before it asks for the signature.
  const walletReconnecting = status === 'reconnecting' && !passkeyActive;
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Continuation for the action that triggered the prompt (e.g. reopening
  // the deposit modal once the signature lands).
  const onSignedRef = useRef<(() => void) | null>(null);
  // Synchronous mirror of isOpen: two openers in the SAME effect flush (the
  // deep link's open-with-continuation, then the landing's bare auto-prompt)
  // run before React re-renders, so a render-time mirror would still read
  // "closed" for the second call. Set/cleared alongside every setIsOpen.
  const isOpenRef = useRef(false);
  // Nobody's action is waiting on this sign-in (it opened after a connect, or
  // from a plain Sign in button), so it may offer the one thing that needs none.
  const [openedBare, setOpenedBare] = useState(false);

  // Wallet gone → nothing to prompt for, and any pending continuation dies
  // with it. Keys becoming ready also closes the modal, but deliberately
  // WITHOUT clearing the continuation: that transition is usually caused by
  // handleSign itself, which still needs the ref to resume the action that
  // triggered the prompt (e.g. reopening the deposit modal).
  useEffect(() => {
    // DEV-576: 'reconnecting' with an address is the same wallet coming back
    // (MetaMask mobile injects late); keep the sheet and its sign-in open.
    if ((status !== 'connected' && status !== 'reconnecting') || !address) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- A wallet disconnect cancels the pending signing continuation. Key readiness closes without discarding it.
      setIsOpen(false);
      isOpenRef.current = false;
      onSignedRef.current = null;
      return;
    }
    if (keysReady) {
      setIsOpen(false);
      isOpenRef.current = false;
    }
  }, [status, address, keysReady]);

  const openSeedDerivationModal = useCallback((options?: { onSigned?: () => void }) => {
    setErrorMessage(null);
    // A bare re-open while the prompt is already showing (the landing's
    // auto sign-in racing a deep link's openDepositModal) must not drop the
    // continuation the first opener parked here; the user would sign and
    // nothing would happen. A fresh open (closed prompt) still starts clean.
    if (options?.onSigned) onSignedRef.current = options.onSigned;
    else if (!isOpenRef.current) onSignedRef.current = null;
    setOpenedBare(onSignedRef.current === null);
    isOpenRef.current = true;
    setIsOpen(true);
  }, []);

  // A flow that needs keys (opening Withdraw, a review, a send) reached the
  // passkey unlock without a tap on a passkey button. Nothing was asked of the
  // authenticator; show this dialog so the tap starts it (QA on PR #63).
  const seenTapRequestsRef = useRef(passkeyTapRequests);
  useEffect(() => {
    if (passkeyTapRequests === seenTapRequestsRef.current) return;
    seenTapRequestsRef.current = passkeyTapRequests;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- An external passkey request opens a prompt, but only a user tap may start the authenticator.
    if (!keysReady) openSeedDerivationModal();
  }, [passkeyTapRequests, keysReady, openSeedDerivationModal]);

  // A wallet that never answers (DEV-427 style hang, a backgrounded wallet
  // app) must not trap the user behind a disabled close button forever.
  const [slowSign, setSlowSign] = useState(false);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setSlowSign(true), SLOW_SIGN_HINT_MS);
    return () => clearTimeout(timer);
  }, [pending]);

  // Bumped by every sign attempt and by closing a slow one: a wallet answer
  // that arrives after the user gave up belongs to an ABANDONED attempt and
  // must not touch the dialog, its pending state or a newer continuation.
  const signAttemptRef = useRef(0);

  const closeSeedDerivationModal = useCallback(() => {
    if (pending && !slowSign) return;
    if (pending) {
      signAttemptRef.current += 1;
      setPending(false);
      setSlowSign(false);
    }
    setIsOpen(false);
    isOpenRef.current = false;
    onSignedRef.current = null;
  }, [pending, slowSign]);

  // Leave the sign-in for the Shield card. Unlike Close this works while the
  // wallet still shows its request: that attempt is abandoned, exactly as when a
  // slow one is closed, and a signature that lands later still unlocks.
  const leaveForShieldFor = useCallback(() => {
    signAttemptRef.current += 1;
    setPending(false);
    setSlowSign(false);
    setIsOpen(false);
    isOpenRef.current = false;
    onSignedRef.current = null;
    openShieldFor();
  }, []);

  // passkeyPick: the explicit passkey choice under the Sign in button
  // (services/passkey-unlock-plan.ts). Passed straight through, so the tap
  // still carries the WebAuthn prompt's user activation.
  // tap: the call comes from a press on one of this dialog's buttons. Only then
  // may a passkey unlock start WebAuthn; the automatic sign-in after connect
  // never passes it (services/passkey-unlock-plan.ts 'needs-tap').
  const handleSign = useCallback(async (passkeyPick?: PasskeyPick, opts?: { tap?: boolean }) => {
    const attempt = ++signAttemptRef.current;
    const isCurrent = () => signAttemptRef.current === attempt;
    setErrorMessage(null);
    setPending(true);
    setSlowSign(false);
    // Capture before the await: the keysReady state flush inside
    // ensureInitialized re-renders the provider mid-flight, and anything
    // that clears the ref during that window must not lose the follow-up.
    const continuation = onSignedRef.current;
    const promptOwner = address;
    try {
      // ensureInitialized() — NOT initializeKeys(). initializeKeys only
      // derives the keystore manager (the signature step); it never
      // builds the PoolSession. After it the app has `keysReady=true`
      // but `isInitialized=false` / `poolSession=null`, so any flow
      // that checks `isInitialized` (transfers) hard-fails with "SDK
      // not initialized" even though the user just signed.
      // ensureInitialized does the signature AND builds the session.
      // DEV-576: a tap during wagmi's reconnect waits here (button shows the
      // waiting label) and signs once the wallet is back, no second tap.
      // Passkey and account-key unlocks never sign through wagmi: no wait.
      if (!passkeyActive && identityMode !== 'key') await waitForReconnectSettled({
        getStatus: () => wagmiConfig.state.status,
        subscribe: (listener) => wagmiConfig.subscribe((state) => state.status, listener),
      });
      console.log('[SeedDerivationModal] handleSign: calling ensureInitialized');
      await ensureInitialized(passkeyActive && opts?.tap === true ? { passkeyPick, passkeyTap: true } : undefined);
      console.log('[SeedDerivationModal] handleSign: ensureInitialized resolved, session built');
      if (!isCurrent()) {
        // Signed after the user closed a slow prompt. The keys are good; if a
        // newer opener parked a continuation (deposit while this hung), run
        // THAT one, never the stale capture.
        const parked = isOpenRef.current ? onSignedRef.current : null;
        setIsOpen(false);
        isOpenRef.current = false;
        onSignedRef.current = null;
        if (parked) setTimeout(parked, 0);
        return;
      }
      setIsOpen(false);
      isOpenRef.current = false;
      onSignedRef.current = null;
      // Defer past the keysReady state flush so the continuation's own
      // key gate sees the fresh value and doesn't re-prompt.
      if (continuation) setTimeout(continuation, 0);
    } catch (err) {
      const message = walletErrorLine(err);
      // The raw wallet error (wagmi/viem dump included) goes to the console only.
      console.warn('[SeedDerivationModal] handleSign failed:', err);
      if (!isCurrent()) return; // abandoned: the user already closed this prompt
      if (getAccount(wagmiConfig).address !== promptOwner) return; // the wallet changed under the prompt
      // An interrupted derivation (wallet, chain or unlock source changed) is a
      // retry, not a failure (codex on PR #36).
      // The Base app cannot sign: the dialog shows the use-another-wallet notice.
      if (isBaseAppCannotSign(err)) {
        setErrorMessage(null);
        return;
      }
      if (err instanceof KeySourceChangedError) {
        setErrorMessage('Sign-in was interrupted by a wallet or network change. Tap Sign in again.');
        return;
      }
      // Wallet rejections are routine; word it that way.
      if (/user rejected|user denied|user cancel/i.test(message)) {
        setErrorMessage('Signature cancelled in your wallet. You can sign later from the header menu.');
      } else {
        setErrorMessage(message);
      }
    } finally {
      if (isCurrent()) {
        setPending(false);
        setSlowSign(false);
      }
    }
  }, [ensureInitialized, address, wagmiConfig, passkeyActive, identityMode]);

  // DEV-522: sign right after a user-initiated connect. The picker arms it,
  // this consumes it at most once. A decline lands in handleSign's catch and
  // leaves the dialog open with its Sign in button; nothing re-arms, so there
  // is no second automatic prompt.
  const { isSui, isStellar } = useChainRouter();
  const nonEvmChain = isSui || isStellar;
  const keysAddress = sessionTarget?.address ?? null;
  const [armTick, setArmTick] = useState(0);
  useEffect(() => subscribeAutoSignArm(() => setArmTick((t) => t + 1)), []);
  const [pageVisible, setPageVisible] = useState(() => (
    typeof document === 'undefined' || document.visibilityState !== 'hidden'
  ));
  useEffect(() => {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    const onVisibility = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  const handleSignRef = useRef(handleSign);
  useEffect(() => { handleSignRef.current = handleSign; }, [handleSign]);
  useEffect(() => {
    const arm = peekAutoSignArm();
    if (!arm) return;
    const decision = shouldAutoSignAfterConnect({
      arm, now: Date.now(), status, address, identityMode, nonEvmChain,
      keysReady, keysAddress, isInitializing, passkeyActive, pageVisible, smartWalletProbeSettled, isSmartWallet, isCoinbaseWallet,
    });
    if (decision === 'wait') return;
    takeAutoSignArm();
    if (decision === 'drop') return;
    console.log('[SeedDerivationModal] sign-in after connect:', decision);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume the external connect arm once before starting its wallet signature flow.
    openSeedDerivationModal();
    if (decision === 'sign') void handleSignRef.current();
  }, [armTick, status, address, identityMode, nonEvmChain, keysReady, keysAddress, isInitializing, passkeyActive, pageVisible, smartWalletProbeSettled, isSmartWallet, isCoinbaseWallet, openSeedDerivationModal]);

  // No unlock-method switch to CHOOSE between: a smart-contract wallet unlocks
  // with a passkey and nothing else, every other wallet signs. One unlock per
  // wallet, nothing to remember.
  //
  // The exception is a wallet that has just proved it cannot do the signature
  // half — a hardware wallet or signer that returns a different signature each
  // time. It fails the determinism proof, and before this it had nowhere to go
  // but another wallet. Offer it the passkey, once, and only after the refusal
  // was actually observed for the connected address.
  // Base / Coinbase app signer: it cannot sign here, so the only way on is
  // another wallet. No passkey offer.
  const showBaseNotice = baseAppCannotSign && !pending;
  // The wallet answered and the keys are being derived and checked. Without
  // this the dialog kept saying "Check your wallet" until it closed, which
  // read as a stall followed by a sudden jump (Ameen, #qa).
  const signatureReceived = pending && !passkeyActive && walletSignPhase === 'received';
  const switchWallet = useCallback(async () => {
    closeSeedDerivationModal();
    try {
      await disconnectAsync();
    } catch (e) {
      console.warn('[SeedDerivationModal] disconnect failed:', e);
    }
    void openWalletPicker();
  }, [closeSeedDerivationModal, disconnectAsync, openWalletPicker]);
  // Passkey unlock: switch passkeys when one is remembered (the remembered one
  // may be the wrong one or deleted), set one up when none is. The Sign in
  // button itself never creates: with nothing remembered it lists the
  // passkeys this device already has.
  // Hidden while ANY unlock is in flight (another flow's ensureInitialized
  // too): a tap then would join that promise and drop the pick.
  const passkeySecondary = passkeyActive && !pending && !isInitializing && !showBaseNotice
    ? passkeySecondaryChoice(hasRememberedPasskey())
    : null;
  const offerPasskeyInstead = passkeyPreviewEnabled && signerRefusedDerivation && !passkeyActive && !pending && !baseAppCannotSign;
  const takePasskeyOffer = useCallback(() => {
    choosePasskeyForRefusedSigner();
    // The mode flips in a state update, so this tap cannot also carry the
    // WebAuthn prompt (it would lose the user activation). Say what to do next
    // rather than leaving a dialog that looks unchanged.
    setErrorMessage('Passkey unlock is on for this wallet. Tap Sign in to continue.');
  }, [choosePasskeyForRefusedSigner]);

  return (
    <SeedDerivationModalContext.Provider value={{ openSeedDerivationModal, closeSeedDerivationModal, isOpen }}>
      {children}
      <SeedDerivationDialog isOpen={isOpen} closeSeedDerivationModal={closeSeedDerivationModal} pending={pending} slowSign={slowSign} signatureReceived={signatureReceived} passkeyActive={passkeyActive} isSmartWallet={isSmartWallet} showBaseNotice={showBaseNotice} errorMessage={errorMessage} error={error} switchWallet={switchWallet} handleSign={handleSign} walletReconnecting={walletReconnecting} passkeySecondary={passkeySecondary} offerPasskeyInstead={offerPasskeyInstead} takePasskeyOffer={takePasskeyOffer} onShieldFor={isOpen && openedBare && !nonEvmChain && canOpenShieldFor() ? leaveForShieldFor : undefined} />
    </SeedDerivationModalContext.Provider>
  );
}


/** Presentation only; the provider retains signing, cancellation and wallet ownership. */
export function SeedDerivationDialog({ isOpen, closeSeedDerivationModal, pending, slowSign, signatureReceived = false, passkeyActive, isSmartWallet, showBaseNotice, errorMessage, error, switchWallet, handleSign, walletReconnecting, passkeySecondary, offerPasskeyInstead, takePasskeyOffer, onShieldFor }: {
  isOpen: boolean; closeSeedDerivationModal: () => void; pending: boolean; slowSign: boolean;
  signatureReceived?: boolean;
  passkeyActive: boolean; isSmartWallet: boolean; showBaseNotice: boolean;
  errorMessage: string | null; error: string | null; switchWallet: () => void;
  handleSign: (pick?: PasskeyPick, opts?: { tap?: boolean }) => void;
  walletReconnecting: boolean; passkeySecondary: { pick: PasskeyPick; label: string } | null;
  offerPasskeyInstead: boolean; takePasskeyOffer: () => void;
  /** Set when the Shield card is there to take a deposit for another address. */
  onShieldFor?: () => void;
}) {
  return (
      <UtilityDialog footer={<>
        {passkeySecondary && <DialogButton onPress={() => { void handleSign(passkeySecondary.pick, { tap: true }); }}
          testID={`seed-derivation-passkey-${passkeySecondary.pick}`}>{passkeySecondary.label}</DialogButton>}
        {offerPasskeyInstead && <DialogButton onPress={takePasskeyOffer} testID="seed-derivation-use-passkey">Use a passkey instead</DialogButton>}
        {showBaseNotice ? (
          <DialogButton variant="primary" onPress={() => { void switchWallet(); }} testID="seed-derivation-base-another-wallet">{BASE_APP_USE_ANOTHER_WALLET}</DialogButton>
        ) : (
          <DialogButton variant="primary" onPress={() => { void handleSign(undefined, { tap: true }); }} disabled={pending}>
            {walletReconnecting ? 'Waiting for your wallet…' : signatureReceived ? 'Unlocking…' : pending ? (passkeyActive ? 'Check your device…' : 'Check your wallet…') : 'Sign in'}
          </DialogButton>
        )}
      </>}
        visible={isOpen} closeLabel="Close account unlock" onClose={closeSeedDerivationModal} closeDisabled={pending && !slowSign}
        title={passkeyActive ? 'Unlock with passkey' : 'Unlock your account'}>
            <DialogText >
              {passkeyActive
                ? (isSmartWallet
                  ? 'Use your wallet’s passkey to unlock its private balance.'
                  : 'Use your passkey to unlock your private balance.')
                : 'Sign this message to decrypt your private balances and payment history.'}
            </DialogText>
            {passkeyActive ? <AccountUnlockHelp /> : null}

            {showBaseNotice && (
              <DialogNotice tone="neutral" title={BASE_APP_NOTICE_TITLE} testID="seed-derivation-base-notice">
                <DialogText >{BASE_APP_NOTICE_BODY}</DialogText>
              </DialogNotice>
            )}

            {!showBaseNotice && (errorMessage ?? error) && (
              <DialogNotice tone="danger">
                <DialogText>{errorMessage ?? error}</DialogText>
              </DialogNotice>
            )}

            {signatureReceived && (
              <View className="w-full flex-row items-center gap-[12px]" testID="seed-derivation-signature-received">
                <ProgressIndicator label="Unlocking your account" />
                <View className="min-w-0 flex-1" accessibilityLiveRegion="polite">
                  <DialogText tone="default" weight="medium">Signature received</DialogText>
                  <DialogText>Unlocking your account…</DialogText>
                </View>
              </View>
            )}

            {pending && slowSign && !signatureReceived && (
              <DialogText className="text-center">
                No answer yet. Open your wallet app to approve, or close and sign in later.
              </DialogText>
            )}

            {onShieldFor && (
              <Pressable onPress={onShieldFor} accessibilityRole="button" testID="seed-derivation-shield-for"
                className="min-h-[44px] items-center justify-center">
                <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-primary underline">Shield for someone else without signing in</Text>
              </Pressable>
            )}

      </UtilityDialog>
  );
}
