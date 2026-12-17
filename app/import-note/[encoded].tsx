import { ShareLinkDialog } from '@/components/ui/share-link-dialog';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogDetail, DialogText } from '@/components/ui/dialog-typography';
import { useCallback, useMemo, useState } from 'react';
import { ReceiptWrongNetworkCopy } from '@/components/receipt-wrong-network';
import { receiptChain } from '@/services/receipt-chain-registry';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAccount } from 'wagmi';

import { getChainConfig, defaultChainId } from '@/config/chains';
import { linkToken } from '@/services/link-token-registry';
import { linkAmountText } from '@/services/link-token';
import { useShareRates } from '@/hooks/use-share-rates';
import { FigureText } from '@/components/ui/share-figure';
import { decodeNoteReceiptFromUrl } from '@/services/note-receipt';
import { isStellarClaimLink } from '@/services/stellar/stellar-claim';
import { StellarClaimNoteScreen } from '@/components/stellar-claim-note';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useSessionChainId } from '@/hooks/use-session-chain-id';
import { useReceiptChainSwitch } from '@/hooks/use-receipt-chain-switch';
import { useShareLinkPayload } from '@/hooks/use-share-link-payload';
import { useNoteImport } from '@/hooks/use-note-import';
import { useLinkApprovalDetail } from '@/hooks/use-link-approval';
import { canExitDeclinedLink, declinedExitLabel, DECLINED_LINK_EXIT_COPY, isBlockedApproval, LINK_APPROVAL_COPY } from '@/services/link-approval-rules';
import { useRagequitModal } from '@/components/ragequit-modal-provider';
import { useNotes } from '@/hooks/use-notes';
import { NoteStatus } from '@/services/sdk-types';
import { useTabCloseGuard } from '@/hooks/use-tab-close-guard';
import { FlowProgress } from '@/components/ui/flow-progress';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';
import { useSupportedWalletConnection } from '@/hooks/use-supported-wallet-connection';
import { useReceiveSetup } from '@/hooks/use-receive-setup';
import { isViewingKeyGasShort, usePublishViewingKey } from '@/hooks/use-publish-viewing-key';
import { useKeystoreRegistrationModal } from '@/components/keystore-registration-modal-provider';
import { formatGasTopUp } from '@/services/gas-top-up';
import { FeeWarning } from '@/components/fee-warning';
import { claimProgressSurface, claimSetupPlan, claimSetupSteps, knownNativeBalanceWei } from '@/services/claim-setup-steps';
import { useWalletTokens, useWalletTokensLoaded } from '@/components/wallet-tokens-provider';
import { NATIVE_ASSET_ADDRESS } from '@/config/environments';
import { useFeePricing } from '@/hooks/use-fee-pricing';
import { useTransferFeeEstimate } from '@/hooks/use-transfer-fee-estimate';
import { decideRegistrationPath } from '@/services/cold-start-claim';
import { relayedSpendBreakdown } from '@/services/fee-warning';
import { SHIELDED_TRANSFER_GAS } from '@/services/transfer-fee-estimate';
import { RegisterWalletOffer, registerOfferGasText } from '@/components/register-wallet-offer';
import { ClaimRegistrationNotice } from '@/components/claim-registration-notice';
import { CLAIM_FINISH_SETUP_BODY, CLAIM_ONE_STEP_LEFT, FINISH_SETUP_PRIMARY, markFinishSetupFromClaim } from '@/services/receive-setup';

/** Stellar claim links (`xlmn.…`) have their own page; everything else is the EVM one. */
export default function ImportNoteScreen() {
  const encoded = useShareLinkPayload();
  if (isStellarClaimLink(encoded)) return <StellarClaimNoteScreen key={encoded} encoded={encoded as string} />;
  return <EvmImportNoteScreen key={encoded} encoded={encoded} />;
}

function EvmImportNoteScreen({ encoded }: { encoded?: string }) {
  const router = useRouter();
  const { address } = useAccount();
  const { keysReady, sessionAddress, identityMode } = usePoolSession();
  const { openSeedDerivationModal } = useSeedDerivationModal();
  const { connectWallet } = useSupportedWalletConnection();
  // Device-only import lives behind this toggle — expert affordance.
  const {
    status,
    statusMessage,
    claimPhase,
    claimFunding,
    relayCanRegister,
    relayTopsUpGas,
    errMessage,
    busy,
    done,
    hasUnanchoredLocalNote,
    approvalBlock,
    claimGasTopUpWei,
    claimSplit: confirmedClaimSplit,
    quotedClaimSplit,
    importToDevice,
    importOnChain,
    registerOffer,
    registerState,
    registerWalletOnly,
    dismissRegisterOffer,
  } = useNoteImport();

  // Until the note is anchored on-chain it exists only in this browser's
  // storage. `hasUnanchoredLocalNote` is durable — it keeps the warning armed
  // after a partially failed anchor (note imported locally, then the fallible
  // registration/relay work errored), which `status === 'error'` would drop.
  useTabCloseGuard(
    busy || hasUnanchoredLocalNote,
    'Only in this tab. The link restores it.',
  );

  const receipt = useMemo(() => {
    if (!encoded) return null;
    return decodeNoteReceiptFromUrl(encoded);
  }, [encoded]);
  // The receipt's OWN chain when the envelope carries one (the native-token
  // sentinel is ambiguous across chains — a Citrea cBTC receipt must not
  // display as ETH); legacy envelopes fall back to the default chain.
  const receiptChainId = receipt?.chainId ?? defaultChainId;

  // A relayed claim sets the auth policy but not the viewing key, so the claim
  // isn't finished until the viewing key is published.
  const { partial: setupPartial, state: setupState } = useReceiveSetup(receiptChainId);
  const { publishViewingKey } = usePublishViewingKey(receiptChainId);
  const { openFinishSetup } = useKeystoreRegistrationModal();
  const [finish, setFinish] = useState<{ busy: boolean; message: string; error: string | null; gasShort: boolean }>(
    { busy: false, message: '', error: null, gasShort: false },
  );
  const oneStepLeft = status === 'anchored' && setupPartial && identityMode === 'wallet';

  // Leaving the claim page for the app. Same intent as the native header's back
  // arrow (this route deliberately keeps its header for that reason —
  // app/_layout.tsx). The app is served from this very origin, so this is
  // in-app navigation, not an external URL.
  //
  // Always My balances, never router.back() and never bare '/'.
  //
  // The destination the user wants after claiming is the money they just
  // claimed, and '/' is the marketing home, which does not show it. back() is
  // worse than either: a receipt link is normally opened in a COLD tab from a
  // chat or an email, so the previous entry is either nothing or somewhere off
  // this site entirely, and when there IS history it is whatever they were
  // reading before rather than anywhere in the app.
  //
  // replace, not push, so the claim page does not sit in history behind them.
  //
  // Leaving while partial makes My Pools open Finish setup immediately.
  //
  // Blocked while `runFinishSetup` is in flight (wallet prompt or receipt
  // wait): marking for auto-open here would let My Balances start a SECOND
  // publish-viewing-key flow while this page's transaction is still pending,
  // racing the same on-chain write from two places at once.
  const leaveClaimPage = useCallback(() => {
    if (busy || finish.busy || registerState.status === 'registering') return;
    if (oneStepLeft) markFinishSetupFromClaim();
    router.replace('/?panel=balances');
  }, [router, oneStepLeft, busy, finish.busy, registerState.status]);

  const runFinishSetup = useCallback(async () => {
    setFinish({ busy: true, message: '', error: null, gasShort: false });
    try {
      await publishViewingKey({
        onStatus: (message) => setFinish((prev) => ({ ...prev, message })),
      });
      setFinish({ busy: false, message: '', error: null, gasShort: false });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setFinish({
        busy: false,
        message: '',
        gasShort: isViewingKeyGasShort(err),
        error: isViewingKeyGasShort(err)
          ? 'This wallet does not have enough gas to publish its viewing key. A relayer can send some first.'
          : /user rejected|user denied|user cancel/i.test(message)
            ? 'Transaction cancelled in your wallet. You can finish setup any time.'
            : message,
      });
    }
  }, [publishViewingKey]);

  // A two-lineage transfer packs one note per lineage; import them ALL, or the
  // recipient loses the value of every note after the first. `note` (the first)
  // is still used for the identity/commitment display; amount is the sum.
  const notes = useMemo(() => receipt?.notes ?? [], [receipt]);
  const note = notes[0] ?? null;
  // Chain-SCOPED lookup when the envelope names the chain: the any-chain
  // helper scans every registry first, so the shared native sentinel hit ETH
  // before Citrea's cBTC (codex). Any-chain only for legacy receipts.
  // Any environment's registry, and never a guessed 18 decimals (DEV-484):
  // an OP USDC claim opened on Prod read "0.000000000003 0X0B2C".
  const token = note ? linkToken(note.tokenId, receipt?.chainId) : null;
  // Exact share counts read as their underlying at the feed-grid rate (display only).
  const { rateFor: shareRateFor } = useShareRates();
  const shareRate = note ? shareRateFor(receipt?.chainId ?? 0, note.tokenId) : undefined;
  // Use only cached public prices for the preview. The execution path supplies the binding quote.
  const feePricing = useFeePricing(receiptChainId);
  const transferFeeFor = useTransferFeeEstimate(receiptChainId);
  const walletTokensOn = useWalletTokens();
  // Read from data the page already holds (wallet balances, fee pricing).
  // undefined / null: not loaded yet, or the read failed.
  const walletTokensLoaded = useWalletTokensLoaded();
  // A missing native entry is 0n only once the holdings read covered this chain.
  const nativeBalanceWei = knownNativeBalanceWei(walletTokensOn(receiptChainId), NATIVE_ASSET_ADDRESS, walletTokensLoaded(receiptChainId));
  const claimGasPriceWei = feePricing.gasPriceOf(receiptChainId);
  const walletPays = nativeBalanceWei !== undefined && claimGasPriceWei !== null
    && decideRegistrationPath({ supported: true, balanceWei: nativeBalanceWei, gasPriceWei: claimGasPriceWei }).reason === 'funded';
  const claimFeeBreakdown = useMemo(() => {
    if (!note || !token?.known) return null;
    const perNote = transferFeeFor(note.tokenId);
    if (perNote === null) return null;
    const claimed = receipt?.notes ?? [];
    const gasPriceWei = feePricing.gasPriceOf(receiptChainId);
    if (!walletPays || claimed.some(n => n.tokenId.toLowerCase() !== note.tokenId.toLowerCase())) return null;
    const count = BigInt(claimed.length);
    const fee = perNote * count;
    const amount = claimed.reduce((sum, n) => sum + BigInt(n.value), 0n);
    const warning = relayedSpendBreakdown({
      chainId: receiptChainId,
      amountWei: amount,
      feeWei: fee,
      decimals: token.decimals,
      tokenUsd: feePricing.tokenUsdOf(receiptChainId, note.tokenId, token.symbol),
      gasUnits: SHIELDED_TRANSFER_GAS * count,
      gasPriceWei,
      nativeUsd: feePricing.nativeUsdOf(receiptChainId),
    });
    return { fee, net: amount > fee ? amount - fee : null, warning };
  }, [note, receipt, token, transferFeeFor, feePricing, receiptChainId, walletPays]);
  const claimSplit = confirmedClaimSplit ?? (busy ? quotedClaimSplit : null);
  // A wallet that pays its own setup sends it as wallet transactions before
  // the relayed claim; a user took those prompts for the claim. Name both steps.
  // The claim's own funding decision once it has one; until then the same
  // rule over what the page holds, hedged whenever an input is unknown.
  const setupSteps = claimSetupSteps(claimSetupPlan({
    setupState,
    funding: claimFunding
      ? { source: 'probed', kind: claimFunding.kind }
      : { source: 'estimate', balanceWei: nativeBalanceWei, gasPriceWei: claimGasPriceWei, relayCanRegister },
  }));
  const inSetup = status === 'anchoring' && claimPhase === 'setup';
  const receiptChainInfo = receiptChain(receiptChainId);
  const chainName = receiptChainInfo.name;
  const nativeCurrency = getChainConfig(receiptChainId)?.nativeCurrency ?? { symbol: 'ETH', decimals: 18 };
  const claimTopUpText = formatGasTopUp({
    wei: claimGasTopUpWei,
    symbol: nativeCurrency.symbol,
    decimals: nativeCurrency.decimals,
  })?.amountText ?? null;
  const amountLabel = notes.length > 0 && token
    ? linkAmountText(notes.reduce((sum, n) => sum + BigInt(n.value), 0n), token, shareRate)
    : null;

  // The owner of the note is the recipient. Match it against the active
  // identity (an account-key session's address, falling back to the
  // connected wallet) — not the raw wallet, so key sessions match too.
  const effectiveAddress = sessionAddress ?? address ?? null;
  // A send-time receipt names its recipient. A claim RECOVERED from the
  // sender's on-chain backup does not (it carries only what the SDK itself
  // announces, so the sender's record names nobody), and is claimed by
  // whoever is signed in. That is safe to allow: the import path recomputes
  // the commitment from the claimant's address, and only the true recipient's
  // address reproduces the one the deposit committed to. A stranger with the
  // link imports a note that is not in the tree and cannot spend it.
  const expectedRecipient = note?.ownerAddress ?? effectiveAddress ?? null;
  const recipientMatches = expectedRecipient && effectiveAddress
    ? expectedRecipient.toLowerCase() === effectiveAddress.toLowerCase()
    : false;

  // The on-chain anchor registers a keystore, which must be signed by the
  // owner wallet. An account-key session has no wallet to send that tx,
  // so anchoring is wallet-only; key sessions can still import to-device.
  const canAnchorOnChain = identityMode === 'wallet';
  const shortRecipient = expectedRecipient
    ? `${expectedRecipient.slice(0, 6)}…${expectedRecipient.slice(-4)}`
    : 'this address';

  // Signed in == keys derived this session. Notes never persist across a
  // reload (durability comes from the on-chain anchor or a backup), so a
  // fresh load always starts locked and the user re-signs to unlock.
  const locked = recipientMatches && !keysReady;
  // Gate against the SESSION chain — the import mutates the SDK session's
  // NoteManager, and the session follows the connector-first chain, not the
  // display selection (codex). Legacy receipts without a chainId keep the
  // old behavior.
  const sessionChainId = useSessionChainId();
  const chainMismatch = receipt?.chainId !== undefined && receipt.chainId !== sessionChainId;
  // Switch the app to the receipt's chain instead of telling the user to.
  const chainSwitch = useReceiptChainSwitch({ linkChainId: receipt?.chainId, sessionChainId, chain: receiptChainInfo, paused: busy });
  const baseDisabled = !recipientMatches || !keysReady || busy || chainMismatch;

  // A note is spendable only once the ASP approves the sender's deposit. Read
  // from data the app already polls, before sign-in too. The claim re-checks
  // before anything is signed; its refusal stands until the read has an answer.
  // A legacy receipt is read on the default chain but claimed on the session's,
  // whose leaves never answer for it, so there the claim's own check decides.
  const legacyChainScopeMismatch = !!receipt && receipt.chainId === undefined && receiptChainId !== sessionChainId;
  const { approval: linkApproval, rejectedIndexes } = useLinkApprovalDetail(notes, receiptChainId, !!receipt && !chainMismatch && !legacyChainScopeMismatch);
  const liveApproval = legacyChainScopeMismatch ? 'unknown' : linkApproval;
  const approval = done ? null
    : liveApproval !== null && liveApproval !== 'unknown' ? liveApproval
    : (approvalBlock ?? liveApproval);
  const approvalBlocked = isBlockedApproval(approval) ? approval : null;
  const approvalCopy = approvalBlocked ? LINK_APPROVAL_COPY[approvalBlocked] : null;
  const approvalChecking = !done && !!receipt && !chainMismatch && approval === null;
  // Device import is one-shot (repeating it is a no-op merge).
  const deviceDisabled = baseDisabled || done;
  // The anchor must stay available AFTER a device import — the whole point of
  // the device path's "anchor on-chain to keep it" hint is that you can upgrade.
  // Only a completed anchor disables it.
  const anchorDisabled = baseDisabled || status === 'anchored' || !!approvalBlocked || approvalChecking;

  // A declined link can't be claimed, but its owner can exit it back to the
  // owner address with the app's one exit flow (Pat 2026-12-05). `approval`
  // goes null once a device import is `done`, and the exit imports first, so
  // the offer reads the verdict without that reset.
  const { openRagequitModal } = useRagequitModal();
  const { notes: deviceNotes } = useNotes();
  const exitVerdict = status === 'anchored' ? null
    : liveApproval !== null && liveApproval !== 'unknown' ? liveApproval
    : (approvalBlock ?? liveApproval);
  // The exit acts on a link note that is declined on its own and not yet
  // exited or spent on this device. A declined link can also hold approved
  // notes, which stay claimable and are never exited here. No such note, no
  // offer (also once every declined note is exited).
  const finishedLabels = new Set(deviceNotes
    .filter((d) => d.status === NoteStatus.EXIT_PENDING || d.status === NoteStatus.EXITED || d.status === NoteStatus.SPENT)
    .map((d) => String(d.label).toLowerCase()));
  const exitLabel = declinedExitLabel({
    labels: notes.map((n) => String(n.label)),
    rejectedIndexes,
    finishedLabels,
  });
  const exitOffered = exitLabel !== null && canExitDeclinedLink({
    approval: exitVerdict,
    ownerMatches: recipientMatches,
    keysReady,
    identityMode,
    chainMismatch,
  });
  // The exit acts on the session's notes, so the link's notes go onto this
  // device first (the same merge as "Keep on this device only"; it is where a
  // recovered claim gets its commitment checked). Then the exit modal opens on
  // the note by label, and handles registration, proof and the wallet tx.
  const startExit = useCallback(async () => {
    if (!receipt || !exitLabel) return;
    const onDevice = status === 'imported' || await importToDevice(notes, { expectedChainId: receipt.chainId });
    if (!onDevice) return;
    openRagequitModal({ label: exitLabel });
  }, [receipt, exitLabel, notes, status, importToDevice, openRagequitModal]);

  let action;
  if (receipt && note && amountLabel) {
    if (!effectiveAddress || !recipientMatches) {
      action = <DialogButton variant="primary" onPress={() => connectWallet()}>{effectiveAddress ? 'Connect a different wallet' : 'Connect wallet'}</DialogButton>;
    } else if (locked) {
      action = <DialogButton variant="primary" onPress={() => openSeedDerivationModal()}>Sign in to claim payment</DialogButton>;
    } else if (oneStepLeft) {
      action = <DialogButton variant="primary" testID="claim-finish-setup" disabled={finish.busy}
        onPress={finish.gasShort ? () => openFinishSetup({ targetChainId: receiptChainId }) : () => { void runFinishSetup(); }}>
        {finish.busy ? 'Finishing…' : finish.gasShort ? 'Get gas and finish' : FINISH_SETUP_PRIMARY}
      </DialogButton>;
    } else if (exitOffered) {
      const exitButton = <DialogButton variant="primary" testID="claim-declined-exit" disabled={busy} onPress={() => { void startExit(); }}>
        {status === 'importing' ? DECLINED_LINK_EXIT_COPY.preparing : DECLINED_LINK_EXIT_COPY.button}
      </DialogButton>;
      // Once imported, "Back to Privacy Pools" below takes the second slot.
      action = done ? exitButton : (<>
        <DialogButton disabled>{LINK_APPROVAL_COPY.rejected.button}</DialogButton>
        {exitButton}
      </>);
    } else if (canAnchorOnChain && status !== 'anchored') {
      action = <DialogButton variant="primary" disabled={anchorDisabled} onPress={() => importOnChain(notes, { expectedChainId: receipt?.chainId })}>
        {inSetup ? 'One-time setup…' : status === 'anchoring' ? 'Claiming…' : approvalCopy ? approvalCopy.button : approvalChecking ? 'Checking approval…' : 'Claim Payment'}
      </DialogButton>;
    } else if (!canAnchorOnChain && !done) {
      action = <DialogButton variant="primary" disabled={deviceDisabled} onPress={() => importToDevice(notes, { expectedChainId: receipt?.chainId })}>
        {status === 'imported' ? 'Kept in this tab ✓' : status === 'importing' ? 'Adding…' : 'Keep on this device only'}
      </DialogButton>;
    }
    if (recipientMatches && done) {
      action = (<>
        <DialogButton variant={action ? 'secondary' : 'primary'} onPress={leaveClaimPage}
          disabled={busy || finish.busy || registerState.status === 'registering'} testID="import-note-leave">
          Back to Privacy Pools
        </DialogButton>
        {action}
      </>);
    }
  }

  return (
    <ShareLinkDialog footer={action} title="Receive private transfer"
      onClose={leaveClaimPage} closeTestID="import-note-back" closeDisabled={busy || finish.busy || registerState.status === 'registering'}>
        {receipt && note && amountLabel ? (
          <>
            <View className="flex-row flex-wrap items-center justify-between">
              <Text className="font-pp-sans-semi-bold text-[16px] text-text">{status === 'anchored' && !oneStepLeft ? 'Payment claimed' : 'Amount'}</Text>
              <Text className="font-pp-sans-semi-bold text-[16px] text-text"><FigureText text={amountLabel} /></Text>
            </View>

            <View className="gap-[8px]">
              <DialogDetail label="Chain" value={chainName} />
              <View className="flex-row flex-wrap items-center justify-between gap-[12px]">
                <DialogText tone="muted" weight="medium">Owner</DialogText>
                <DialogText weight="medium" className="text-right">
                  {expectedRecipient ? shortRecipient : 'Unknown recipient'}
                </DialogText>
              </View>
              {notes.length > 1 && <DialogDetail label="Notes" value={String(notes.length)} />}
            </View>

            {chainMismatch ? (
              <DialogNotice tone="warning" title={chainSwitch.switching ? 'Switching network' : 'Wrong network'}>
                <ReceiptWrongNetworkCopy chain={receiptChainInfo} chainSwitch={chainSwitch} textClassName="font-pp-sans text-[14px] leading-[20px] text-text-secondary" />
              </DialogNotice>
            ) : !effectiveAddress ? (
              <DialogNotice tone="neutral" title="Connect your wallet">
                <DialogText>
                  Connect the wallet that owns {shortRecipient} to claim the transfer.
                </DialogText>
              </DialogNotice>
            ) : !recipientMatches ? (
              <DialogNotice tone="warning" title="Wrong account">
                <DialogText>
                  The current account doesn&apos;t match the recipient on this receipt. Switch to {shortRecipient} to import.
                </DialogText>
              </DialogNotice>
            ) : locked ? (
              <DialogNotice tone="warning" title="You're not signed in">
                <DialogText>
                  Sign in to claim this payment. Sign-in only lasts for this session.
                </DialogText>
              </DialogNotice>
            ) : approvalCopy || exitOffered ? (
              <DialogNotice testID="claim-approval-blocked" tone="warning" title={(approvalCopy ?? LINK_APPROVAL_COPY.rejected).title}>
                <DialogText>{(approvalCopy ?? LINK_APPROVAL_COPY.rejected).body}</DialogText>
                {exitOffered && <DialogText testID="claim-declined-exit-hint">{DECLINED_LINK_EXIT_COPY.body}</DialogText>}
              </DialogNotice>
            ) : null}

            {/* Ungated on `status` (code review 2026-08-27): the hook's
                  re-entrancy refusal sets errMessage WITHOUT moving status off
                  'anchoring', because moving it dropped `busy` and re-enabled
                  the button mid-proof. Gating the render on status === 'error'
                  made that refusal invisible here, which is the silent dead
                  click the hook comment says it is fixing. */}
              {errMessage && !approvalBlock && (
              <DialogText tone="danger">
                {errMessage}
                {hasUnanchoredLocalNote ? ' Your funds are safe on this device. You can retry.' : ''}
              </DialogText>
            )}
            <RegisterWalletOffer
              offered={!!registerOffer}
              state={registerState}
              gasText={registerOfferGasText(registerOffer)}
              onRegister={() => { void registerWalletOnly(); }}
              onDismiss={dismissRegisterOffer}
            />

            {/* On-chain add = the same staged flow as shield/send, so it gets
                the same horizontal progress. The quick device merge keeps a
                plain status line. */}
            {claimProgressSurface({ anchoring: status === 'anchoring', claimPhase }) === 'progress' ? (
              <FlowProgress message={statusMessage} />
            ) : busy && statusMessage ? (
              <DialogText className="text-primary">{statusMessage}</DialogText>
            ) : null}

            {status === 'imported' && !exitOffered && (
              <DialogText tone="muted">
                Saved to this tab. This link is your backup.
              </DialogText>
            )}

            {recipientMatches && (
              <>
                {canAnchorOnChain && keysReady && !done && !approvalBlocked && !chainMismatch && status !== 'anchoring' && (
                  <ClaimRegistrationNotice chainId={receiptChainId} ownerLabel={shortRecipient}
                    claimFunding={claimFunding} relayCanRegister={relayCanRegister} relayTopsUpGas={relayTopsUpGas} />
                )}
                {canAnchorOnChain && !done && !approvalBlocked && !chainMismatch && setupSteps && (status !== 'anchoring' || inSetup) && (
                  <View testID="claim-setup-steps" className="gap-[2px]">
                    <DialogText className={inSetup ? 'text-primary' : undefined}>{setupSteps.setup}</DialogText>
                    <DialogText tone="muted">{setupSteps.claim}</DialogText>
                  </View>
                )}
                {canAnchorOnChain && !done && !claimSplit && !approvalBlocked && !chainMismatch && (
                  <View className="gap-[8px]">
                    <DialogDetail label={claimFeeBreakdown ? 'Estimated relayer fee' : 'Relayer fee'}
                      value={claimFeeBreakdown && token ? <FigureText text={linkAmountText(claimFeeBreakdown.fee, token, shareRate)} /> : 'Quoted when claiming'} />
                    {claimFeeBreakdown && claimFeeBreakdown.net !== null && token && (
                      <DialogDetail label="Estimated shielded amount" value={<FigureText text={linkAmountText(claimFeeBreakdown.net, token, shareRate)} />} />
                    )}
                  </View>
                )}
                {canAnchorOnChain && !done && !busy && !approvalBlocked && claimFeeBreakdown?.warning && (
                  <FeeWarning breakdown={claimFeeBreakdown.warning} testID="claim-fee-warning" />
                )}
                {claimSplit && token && (
                  <View testID="claim-split" className="gap-[8px]">
                    <DialogDetail label={confirmedClaimSplit ? 'Relayer fee' : 'Quoted relayer fee'} value={<FigureText text={linkAmountText(claimSplit.feeWei, token, shareRate)} />}
                      detail={claimTopUpText ? `Includes ${claimTopUpText} gas top-up.` : undefined} />
                    <DialogDetail label={confirmedClaimSplit ? 'Added to shielded balance' : 'Estimated shielded amount'} value={<FigureText text={linkAmountText(claimSplit.changeWei, token, shareRate)} />} />
                  </View>
                )}

                {oneStepLeft ? (
                  <View testID="claim-one-step-left" className="gap-[10px]">
                    <DialogNotice tone="warning" title={CLAIM_ONE_STEP_LEFT}>
                      <DialogText>{CLAIM_FINISH_SETUP_BODY}</DialogText>
                    </DialogNotice>
                    {finish.error ? (
                      <DialogText tone="danger">{finish.error}</DialogText>
                    ) : null}
                    {finish.busy && finish.message ? (
                      <DialogText className="text-primary">{finish.message}</DialogText>
                    ) : null}
                  </View>
                ) : null}
                {!canAnchorOnChain && status !== 'imported' && (
                    <DialogText>
                      Keeps it in this tab only. The link is your backup.
                    </DialogText>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <DialogNotice tone="warning" title="Invalid receipt link">
              <DialogText>This receipt couldn&apos;t be decoded. Ask the sender to copy the link again.</DialogText>
            </DialogNotice>
          </>
        )}
    </ShareLinkDialog>
  );
}
