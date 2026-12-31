// The shield a one-time address sends by itself: this app's own deposit, paid and
// signed by a key only the worker has. The same gates as the shield form: vault open
// and verified, exit supported by the relayer.
import { isAddressEqual, type Address, type Hex, type PublicClient } from 'viem';
import { v1PoolOf, type V1Symbol } from '@/config/v1-move';
import { getNativeYieldDepositDeployment, VAULT_DEPOSITS_PAUSED_MESSAGE, yieldDepositsPausedOnChain } from '@/config/yield';
import { ENTRYPOINT_ASSETS_ABI, getMinimumDepositAmount, getVettingFeeBPS } from '@/services/entrypoint-assets';
import { resolveConfiguredEntrypoint } from '@/services/pool-entrypoint';
import { fetchRelayerAssetAddresses, relayerAssetSupport, relayerShareExitMessage } from '@/services/relayer-assets';
import type { PendingNote, PoolSession } from '@/services/sdk-types';
import type { ShieldTo } from '@/services/v1-move/shield-to';
import { PP_ROUTER_QUOTE_ABI, toYieldDepositFor } from '@/services/yield-deposit-for';
import { sizeWrapDeposit } from '@/services/yield-deposit-safety';
import { toNativeYieldDeposit } from '@/services/yield-native-deposit';
import { resolveYieldNamespace } from '@/services/yield-namespace';

/** A refusal whose message is written for the user. Nothing was sent. */
export class OneTimeRefusal extends Error {}

type Prepared = { to: Address; data: Hex; value: bigint; note: PendingNote };

function noViewingKey(error: unknown): never {
  if (error instanceof Error && error.name === 'DepositRecipientViewingKeyUnregistered') throw new OneTimeRefusal('That account is not set up on this network. Nothing was sent.');
  throw error;
}

/** Shields up to `budget` of the chain's coin, to the open session or to `to`. */
export async function prepareOneTimeShield({ session, client, chainId, symbol, budget, to }: {
  session: PoolSession; client: PublicClient; chainId: number; symbol: V1Symbol; budget: bigint; to?: ShieldTo;
}): Promise<Prepared> {
  const pool = v1PoolOf({ chainId, symbol });
  const deployment = pool.plain ? undefined : getNativeYieldDepositDeployment(chainId);
  if (!pool.plain) {
    if (yieldDepositsPausedOnChain(chainId)) throw new OneTimeRefusal(VAULT_DEPOSITS_PAUSED_MESSAGE);
    if (!deployment) throw new OneTimeRefusal(`${symbol} deposits are not available right now. Nothing was sent. Try again in a moment.`);
    const exit = relayerAssetSupport(await fetchRelayerAssetAddresses(chainId), deployment.ppUSDC);
    if (exit !== 'supported') throw new OneTimeRefusal(`${relayerShareExitMessage(exit, symbol)} Nothing was sent.`);
  }
  const tokenId = (deployment?.ppUSDC ?? pool.asset).toLowerCase() as Address;
  const entrypoint = await resolveConfiguredEntrypoint(chainId);
  if (!entrypoint) throw new OneTimeRefusal('Deposits are not available on this network.');
  const config = await client.readContract({ address: entrypoint as Address, abi: ENTRYPOINT_ASSETS_ABI, functionName: 'assets', args: [tokenId] });
  const vettingFeeBps = getVettingFeeBPS(config);
  const checked = (prepared: Prepared): Prepared => {
    const owner = (prepared.note as { ownerAddress?: unknown }).ownerAddress;
    // The session can change while this waits. Another account's deposit is never sent in its place.
    if (to?.kind === 'v1-key' && !(typeof owner === 'string' && isAddressEqual(owner as Address, to.address))) {
      throw new OneTimeRefusal('Your account changed. Nothing was sent. Try again.');
    }
    if (prepared.value > budget) throw new OneTimeRefusal('The price moved. Nothing was sent. Try again.');
    return prepared;
  };
  const discoveryData = to?.kind === 'other' ? { evmAddress: to.address } : null;

  if (!deployment) {
    // The entrypoint takes its fee on top.
    const value = (budget * 10_000n) / (10_000n + vettingFeeBps);
    if (value < getMinimumDepositAmount(config)) throw new OneTimeRefusal('This is too small to shield. Nothing was sent.');
    const amount = `0x${value.toString(16)}` as Hex;
    const made = discoveryData
      ? await session.prepareDepositFor({ tokenId, value: amount, discoveryData }).catch(noViewingKey)
      : await session.prepareDeposit({ tokenId, value: amount });
    return checked({
      to: made.depositTx.to as Address, data: made.depositTx.data as Hex, value: BigInt(made.depositTx.value), note: made.pendingNote as unknown as PendingNote,
    });
  }

  const target = resolveYieldNamespace(session, deployment, chainId);
  const { shares, spendCap } = sizeWrapDeposit({
    underlying: budget, walletBalance: budget, previewShares: await target.token.previewDeposit(budget), vettingFeeBps,
  });
  if (shares < getMinimumDepositAmount(config)) throw new OneTimeRefusal('This is too small to shield. Nothing was sent.');
  const router = deployment.ppRouter;
  if (discoveryData) {
    const made = await session.prepareDepositFor({ tokenId, value: `0x${shares.toString(16)}` as Hex, discoveryData }).catch(noViewingKey);
    const [underlyingNeeded] = await client.readContract({ address: router as Address, abi: PP_ROUTER_QUOTE_ABI, functionName: 'quote', args: [shares] });
    const { depositTx } = toYieldDepositFor(made, { router, shares, spendCap, underlyingNeeded, native: true });
    return checked({ to: depositTx.to as Address, data: depositTx.data, value: BigInt(depositTx.value), note: made.pendingNote as unknown as PendingNote });
  }
  const made = await target.deposit.prepareYieldDeposit({ value: shares, maxUnderlyingIn: spendCap });
  const tx = toNativeYieldDeposit(made, { router, spendCap });
  return checked({ to: tx.to as Address, data: tx.data, value: BigInt(tx.value), note: made.pendingNote as unknown as PendingNote });
}
