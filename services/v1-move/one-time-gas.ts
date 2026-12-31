// What a one-time address keeps for its own gas, and what it offers for it. PURE.
import type { OneTimeTx } from '@/services/v1-move/types';
import { minPriorityFeeFor, WALLET_PRICED_CHAINS } from '@/services/wallet-tx-fees';

/** Real shields used up to 1.61M. */
const SHIELD_GAS = 1_900_000n;

/**
 * What a one-time address keeps back, so its one shield can pay for itself at twice the gas price.
 * No more than that: what the shield leaves there is as good as lost, so the wallet reserve of the
 * Shield form, with its room for a slow wallet, is too much here.
 */
export const oneTimeGasReserve = (gasPrice: bigint, chainId: number): bigint =>
  SHIELD_GAS * gasPrice * 2n + (chainId === 1 ? 0n : 5n * L1_DATA_FEE_WEI);

/** The most the address may pay for each unit of gas out of what it does not send. Null when that is too little. */
export function oneTimeFees({ spare, gas, gasPrice, chainId }: { spare: bigint; gas: bigint; gasPrice: bigint; chainId: number }):
Pick<OneTimeTx, 'maxFeePerGas' | 'maxPriorityFeePerGas'> | null {
  const affordable = gas > 0n ? spare / gas : 0n;
  if (affordable < gasPrice) return null;
  const maxFeePerGas = affordable < gasPrice * 2n ? affordable : gasPrice * 2n;
  // Where there is next to no base fee, the whole price is the tip.
  const floor = minPriorityFeeFor(chainId);
  const tip = WALLET_PRICED_CHAINS.has(chainId) ? gasPrice : gasPrice / 10n > floor ? gasPrice / 10n : floor;
  return { maxFeePerGas, maxPriorityFeePerGas: tip < maxFeePerGas ? tip : maxFeePerGas };
}

/** Kept back when all of it goes to a wallet, for the data fee some chains take besides the gas. */
export const L1_DATA_FEE_WEI = 10_000_000_000_000n;
export const TRANSFER_GAS = 21_000n;
