import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogText } from '@/components/ui/dialog-typography';
import { useWalletTokens, useWalletTokensLoaded } from '@/components/wallet-tokens-provider';
import { getChainConfig } from '@/config/chains';
import { NATIVE_ASSET_ADDRESS } from '@/config/environments';
import { useFeePricing } from '@/hooks/use-fee-pricing';
import { useReceiveSetup } from '@/hooks/use-receive-setup';
import type { ClaimFunding } from '@/hooks/use-note-import';
import { claimRegistrationNotice, claimRelayedRegistration, knownNativeBalanceWei } from '@/services/claim-setup-steps';

/**
 * Before Claim: says that a relayer will register this wallet out of the
 * payment, that the registration is public, and what native gas may be left in
 * the wallet afterwards. Renders nothing when the claim registers nothing.
 *
 * Reads only data the app already holds (receive-setup store, wallet-tokens
 * context, the public fee feed): no request of its own.
 */
export function ClaimRegistrationNotice({ chainId, ownerLabel, claimFunding, relayCanRegister, relayTopsUpGas }: {
  chainId: number;
  ownerLabel: string;
  claimFunding: ClaimFunding | null;
  relayCanRegister: boolean;
  relayTopsUpGas: boolean;
}) {
  const { state: setupState } = useReceiveSetup(chainId);
  const walletTokensOn = useWalletTokens();
  const walletTokensLoaded = useWalletTokensLoaded();
  const feePricing = useFeePricing(chainId);
  // undefined (hedged copy) unless the app's holdings read covers this chain.
  const balanceWei = knownNativeBalanceWei(walletTokensOn(chainId), NATIVE_ASSET_ADDRESS, walletTokensLoaded(chainId));
  const registration = claimRelayedRegistration({
    setupState,
    funding: claimFunding
      ? { source: 'probed', kind: claimFunding.kind, mode: claimFunding.kind === 'relayed' ? claimFunding.mode : undefined }
      : { source: 'estimate', balanceWei, gasPriceWei: feePricing.gasPriceOf(chainId), relayCanRegister },
  });
  if (registration === 'no') return null;
  const notice = claimRegistrationNotice({
    registration,
    ownerLabel,
    nativeSymbol: getChainConfig(chainId)?.nativeCurrency?.symbol ?? 'ETH',
    gasTopUp: relayTopsUpGas,
  });
  return (
    <DialogNotice tone="neutral" title={notice.title} testID="claim-registration-notice">
      {notice.lines.map((line) => <DialogText key={line}>{line}</DialogText>)}
    </DialogNotice>
  );
}
