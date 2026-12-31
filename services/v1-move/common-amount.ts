// Whether other v1 deposits have the same amount. Counted in the public history
// this screen already holds for every visitor, so it asks nobody anything.
import type { V1Symbol } from '@/config/v1-move';
import type { V1PoolHistory } from '@/services/v1-move/types';

/** With fewer deposits than this of the same amount, that amount stands out. */
export const COMMON_FROM = 5;

/** `instead` is the largest common amount this deposit could move, if there is one. */
export type RareAmount = { instead: bigint | null };

/** Null when the amount is common, and while the pool's history is unread. */
export function rareAmount(
  pools: readonly V1PoolHistory[] | undefined,
  { chainId, symbol, balance, amount, minimum }: { chainId: number; symbol: V1Symbol; balance: bigint; amount: bigint; minimum: bigint | null },
): RareAmount | null {
  const pool = pools?.find((one) => one.chainId === chainId && one.symbol === symbol);
  if (!pool || pool.deposits.length === 0 || amount <= 0n) return null;
  const counts = new Map<bigint, number>();
  for (const { value } of pool.deposits) counts.set(value, (counts.get(value) ?? 0) + 1);
  if ((counts.get(amount) ?? 0) >= COMMON_FROM) return null;
  const least = minimum ?? 0n;
  let instead: bigint | null = null;
  for (const [value, count] of counts) {
    // Neither what moves nor what stays may be too small to shield.
    const fits = value <= balance && value >= least && (value === balance || balance - value >= least);
    if (count >= COMMON_FROM && fits && (instead === null || value > instead)) instead = value;
  }
  return { instead };
}
