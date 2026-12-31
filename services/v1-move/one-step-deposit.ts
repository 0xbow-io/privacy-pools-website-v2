// The deposit half of a one-transaction move, built with this app's SDK session.
// The same gates as the shield form: vault open and verified, exit supported by
// the relayer, account registered under this unlock.
import { isAddressEqual, type Address, type Hex } from 'viem';
import { getChainConfig } from '@/config/chains';
import { V1_ONE_STEP_CHAIN_ID, v1PoolOf, type V1Symbol } from '@/config/v1-move';
import {
  getNativeYieldDepositDeployment, getYieldDepositDeploymentForUnderlying, VAULT_DEPOSITS_PAUSED_MESSAGE, yieldDepositsPausedOnChain,
} from '@/config/yield';
import { fetchRelayerAssetAddresses, relayerAssetSupport, relayerShareExitMessage } from '@/services/relayer-assets';
import type { PendingNote, PoolSession } from '@/services/sdk-types';
import { checkOneStepFee, oneStepWithdrawal, type OneStepQuote } from '@/services/v1-move/one-step';
import { quoteRouter } from '@/services/v1-move/public-feed';
import type { ShieldTo } from '@/services/v1-move/shield-to';
import type { V1Withdrawal } from '@/services/v1-move/types';
import { toYieldDepositFor } from '@/services/yield-deposit-for';
import { sizeWrapDeposit } from '@/services/yield-deposit-safety';
import { resolveYieldNamespace } from '@/services/yield-namespace';

/** A refusal whose message is written for the user. */
export class OneStepRefusal extends Error {}

/** The app's own relayer. A test one can stand in for this move only, never for anything else sent on Ethereum. */
export function oneStepRelayerUrl(): string {
  const url = process.env.EXPO_PUBLIC_V1_MOVE_RELAYER_URL?.trim() || getChainConfig(V1_ONE_STEP_CHAIN_ID)?.relayerBaseUrl;
  if (!url) throw new OneStepRefusal('No relayer is configured for this network.');
  return url;
}

/** A deposit only `recipient` can spend, as the shield form makes one: proved for the share, sent through the router. */
async function prepareForOther(session: PoolSession, deployment: NonNullable<ReturnType<typeof getNativeYieldDepositDeployment>>, recipient: Address, shares: bigint, spendCap: bigint) {
  const [prepared, [underlyingNeeded]] = await Promise.all([
    session.prepareDepositFor({
      tokenId: deployment.ppUSDC.toLowerCase() as Address, value: `0x${shares.toString(16)}` as Hex, discoveryData: { evmAddress: recipient },
    }).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'DepositRecipientViewingKeyUnregistered') {
        throw new OneStepRefusal('That account is not set up on Ethereum. Nothing was sent.');
      }
      throw error;
    }),
    quoteRouter(V1_ONE_STEP_CHAIN_ID, deployment.ppRouter as Address, shares),
  ]);
  return toYieldDepositFor(prepared, { router: deployment.ppRouter, shares, spendCap, underlyingNeeded, native: false });
}

export async function buildOneStepWithdrawal(input: {
  session: PoolSession; symbol: V1Symbol; amount: bigint; quote: OneStepQuote; migrator: Address; vettingFeeBps: bigint; to?: ShieldTo;
}): Promise<{ withdrawal: V1Withdrawal; note: PendingNote }> {
  const { session, symbol, amount, quote, migrator, vettingFeeBps, to } = input;
  if (yieldDepositsPausedOnChain(V1_ONE_STEP_CHAIN_ID)) throw new OneStepRefusal(VAULT_DEPOSITS_PAUSED_MESSAGE);
  const pool = v1PoolOf({ chainId: V1_ONE_STEP_CHAIN_ID, symbol });
  const deployment = symbol === 'ETH'
    ? getNativeYieldDepositDeployment(V1_ONE_STEP_CHAIN_ID)
    : getYieldDepositDeploymentForUnderlying(V1_ONE_STEP_CHAIN_ID, pool.asset);
  if (!deployment) throw new OneStepRefusal(`${symbol} deposits are not available right now. Try again in a moment.`);
  const exit = relayerAssetSupport(await fetchRelayerAssetAddresses(V1_ONE_STEP_CHAIN_ID), deployment.ppUSDC);
  if (exit !== 'supported') throw new OneStepRefusal(relayerShareExitMessage(exit, symbol));

  const target = resolveYieldNamespace(session, deployment, V1_ONE_STEP_CHAIN_ID);
  // The budget is all there is, so the shares give way to rate movement, not the fee.
  const { shares, spendCap } = sizeWrapDeposit({
    underlying: quote.received,
    walletBalance: quote.received,
    previewShares: await target.token.previewDeposit(quote.received),
    vettingFeeBps,
  });
  const prepared = to?.kind === 'other'
    ? await prepareForOther(session, deployment, to.address, shares, spendCap)
    : await target.deposit.prepareYieldDeposit({ value: shares, maxUnderlyingIn: spendCap });
  const owner = (prepared.pendingNote as { ownerAddress?: unknown }).ownerAddress;
  // The session can change under a review. Another account's deposit is never sent in its place.
  if (to?.kind === 'v1-key' && !(typeof owner === 'string' && isAddressEqual(owner as Address, to.address))) {
    throw new OneStepRefusal('Your account changed. Nothing was sent. Go back and start again.');
  }
  checkOneStepFee(amount, prepared.underlyingNeeded, quote);
  return {
    withdrawal: oneStepWithdrawal(prepared.depositTx, deployment.ppRouter as Address, migrator, quote.feeRecipient),
    note: prepared.pendingNote as PendingNote,
  };
}
