// The one-transaction move sent from the user's own wallet instead of a relayer.
//
// The contract does not check who calls it, and everything the call does is bound
// by the v1 proof, so this is the same transaction a relayer would send. The wallet
// pays the gas, and what the deposit does not use goes back to it.
//
// Pure, so the tests can assert on it.
import { encodeFunctionData, parseAbi, type Address, type Hex } from 'viem';
import { classifyRegistrationError, collectErrorText } from '@/services/gasless-registration';
import { ethAtLeast } from '@/services/v1-move/migrator';
import { toCalldataProof, type OneStepQuote } from '@/services/v1-move/one-step';
import type { V1Proof, V1Withdrawal } from '@/services/v1-move/types';
import { minPriorityFeeFor, walletTxAffordable, walletTxFields, type WalletTxPlan } from '@/services/wallet-tx-fees';

const MIGRATE_ABI = parseAbi([
  'function migrate((address processooor, bytes data) withdrawal, (uint256[2] pA, uint256[2][2] pB, uint256[2] pC, uint256[8] pubSignals) proof, uint256 scope, uint256 minFee) returns (uint256 fee)',
]);

/** What a move used on a fork, rounded up. Only for figures shown before there is a proof to estimate with. */
export const OWN_MOVE_GAS = 1_600_000n;
/** What the node asks for at that point, which is more than it uses. */
export const OWN_MOVE_GAS_ESTIMATE = 1_800_000n;

/** Certain that no transaction left the wallet. The message is written for the user. */
export class OwnMoveNotSent extends Error {}

/**
 * No fee. The deposit is sized on 10 ppm less than the amount, because the vault's
 * rate can move for hours before a wallet's transaction lands. What is not needed
 * comes back to the wallet in the same transaction.
 */
export function ownMoveQuote(amount: bigint, sender: Address): OneStepQuote {
  return { fee: 0n, received: amount - amount / 100_000n, feeRecipient: sender };
}

/** What the wallet will likely pay, for the review. The wallet shows its own figure when it signs. */
export function ownMoveCost(gasPrice: bigint, chainId: number): bigint {
  return OWN_MOVE_GAS * (gasPrice + minPriorityFeeFor(chainId));
}

export function migrateCallData(withdrawal: V1Withdrawal, proof: V1Proof, scope: bigint): Hex {
  const { pA, pB, pC, pubSignals } = toCalldataProof(proof);
  if (pubSignals.length !== 8) throw new Error('Not a v1 withdrawal proof');
  const pair = (values: readonly string[]) => [BigInt(values[0]), BigInt(values[1])] as const;
  return encodeFunctionData({
    abi: MIGRATE_ABI,
    functionName: 'migrate',
    args: [
      { processooor: withdrawal.processooor as Address, data: withdrawal.data as Hex },
      { pA: pair(pA), pB: [pair(pB[0]), pair(pB[1])], pC: pair(pC), pubSignals: pubSignals.map(BigInt) as unknown as readonly [bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint] },
      scope,
      // The proof already fixes what is left over, and it is ours.
      0n,
    ],
  });
}

export function needsGasText(costWei: bigint): string {
  return `This wallet needs ${ethAtLeast(costWei)} ETH for gas.`;
}

export type OwnMoveDeps = {
  /** Runs the exact call against the chain, without sending it. */
  simulate: () => Promise<unknown>;
  /** Null when the fees could not be read. Without a gas limit when the call cannot succeed now. */
  price: () => Promise<WalletTxPlan | null>;
  balance: () => Promise<bigint>;
  /** Another party may pay the gas of a contract account, so its balance decides nothing. */
  smartWallet: boolean;
  send: (fields: ReturnType<typeof walletTxFields>) => Promise<Hex>;
};

/**
 * The hash the wallet answered with. `OwnMoveNotSent` means nothing left it. Any other
 * error means the wallet did not say, so the v1 history has to.
 */
export async function sendOwnMove(deps: OwnMoveDeps): Promise<Hex> {
  const wouldFail = () => new OwnMoveNotSent('This would not go through right now. Nothing was sent. Try again in a moment.');
  await deps.simulate().catch(() => { throw wouldFail(); });
  const plan = await deps.price();
  if (plan && plan.gas === undefined) throw wouldFail();
  if (plan?.costWei && !deps.smartWallet) {
    const balanceWei = await deps.balance().catch(() => { throw new OwnMoveNotSent('Could not read your balance. Nothing was sent. Try again.'); });
    if (!walletTxAffordable({ plan, balanceWei })) throw new OwnMoveNotSent(needsGasText(plan.costWei));
  }
  try {
    return await deps.send(walletTxFields(plan));
  } catch (error) {
    if (error instanceof OwnMoveNotSent) throw error;
    const kind = classifyRegistrationError(error instanceof Error ? error.message : '', false, collectErrorText(error));
    if (kind === 'rejected') throw new OwnMoveNotSent('Cancelled in your wallet. Nothing was sent.');
    if (kind === 'insufficient-gas') throw new OwnMoveNotSent('This wallet needs more ETH for gas. Nothing was sent.');
    if (kind === 'chain-mismatch') throw new OwnMoveNotSent('Switch your wallet to Ethereum and try again.');
    throw error;
  }
}
