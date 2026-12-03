// Recommended amounts on a YIELD pool are round SHARE counts (DEV-550).
//
// A yield deposit is PPRouter.depositExactShares: the share count is the fixed
// leg, inside the proof and in the public note value. A chip read as "1 ETH"
// and converted at the vault rate landed every depositor on a share count
// unique to the block it was priced in (prod 0x6e3876b3: the "0.0099" chip
// minted 0.009891394785208489 shares). Round share counts are the reusable
// public value, so on a yield pool:
//
// - a Shield chip IS a share count (0.1 / 1 / 5 / 10 / 100, or 100 / 1,000 /
//   ... for a stablecoin). It reads as the round figure in the coin
//   ("1 ETH"), fills its current cost into the amount field (1.00087), and
//   hands the deposit the exact share target. The ⓘ beside the chips says the
//   figures follow the pool shares (SHARE_CHIP_HINT). The deposit quotes the router for exactly
//   those shares and sends the quote plus headroom; the router refunds the rest.
// - a rate tick between the chip and the signature keeps the share count. The
//   headroom absorbs it (it costs nothing, it is refunded). Only a move past the
//   headroom asks the user again. There is no fallback to an app-sized count.
// - a Withdraw chip spends exactly that share count.
//
// Typed amounts and Max are unchanged. Pure: no config imports, so bun tests
// can load it.

import { formatUnits, parseUnits } from 'viem';
import { groupThousands } from '@/services/token-format';

/**
 * Spend-cap headroom over the reviewed chip cost, in parts per million. The
 * plain wrap keeps 1 ppm (WRAP_RATE_HEADROOM_PPM) because its share count is
 * re-derived from the budget. A chip's share count is fixed, so the cap carries
 * the rate drift instead: 100 ppm covers several hours of accrual at a few
 * percent APY. The router pulls only its quote and refunds the rest (native)
 * or leaves the allowance unspent (ERC-20).
 */
export const CHIP_RATE_HEADROOM_PPM = 100n;

/** Extra base units on top of the ppm headroom: integer rounding in the quote. */
export const CHIP_HEADROOM_UNITS = 2n;

/** The live share rate fields a chip needs (a subset of services/share-rates ShareRate). */
export type ChipRate = {
  assetsPerShare: bigint;
  shareDecimals: number;
  underlyingDecimals: number;
  underlyingSymbol: string;
};

export type ShareChip = {
  /** The round share count, as the preset reads ("1", "1000"). */
  shares: string;
  sharesWei: bigint;
  /** Underlying the router needs for `sharesWei` (vetting fee included) at the rate, rounded up. */
  costWei: bigint;
  /** The amount field's text for this chip: `costWei` rounded UP to the field's precision. */
  amount: string;
  /** The chip's text: the round figure in the coin ("1 ETH"). */
  label: string;
};

/**
 * The share target a chip hands to the deposit: valid while the field still
 * holds `amount` and the deposit still goes into the `share` token it was
 * priced for (a token or chain switch keeps the text but not the target).
 */
export type ShareChipTarget = { shares: string; amount: string; share: string };

function ceilDiv(a: bigint, b: bigint): bigint {
  return (a + b - 1n) / b;
}

/** Round `wei` UP to `keep` fraction digits of a `decimals`-unit token. */
function ceilToDigits(wei: bigint, decimals: number, keep: number): bigint {
  if (keep >= decimals) return wei;
  const step = 10n ** BigInt(decimals - keep);
  return ceilDiv(wei, step) * step;
}

function trimZeros(text: string): string {
  return text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text;
}

/** Fraction digits a chip's cost keeps in the field: cents for a stablecoin, otherwise 6. */
function fieldDigits(stable: boolean): number {
  return stable ? 2 : 6;
}

/**
 * Underlying units the router needs to mint `sharesWei` into a note: the
 * shares plus the Entrypoint vetting fee on them (deposit + deposit × fee /
 * 10000, services/cross-pay-sizing.ts), at `assetsPerShare`, rounded up.
 */
export function chipCostWei(sharesWei: bigint, rate: Pick<ChipRate, 'assetsPerShare' | 'shareDecimals'>, vettingFeeBps: bigint = 0n): bigint {
  if (sharesWei <= 0n || rate.assetsPerShare <= 0n) return 0n;
  const gross = ceilDiv(sharesWei * (10_000n + vettingFeeBps), 10_000n);
  return ceilDiv(gross * rate.assetsPerShare, 10n ** BigInt(rate.shareDecimals));
}

/**
 * The chip's text: the round figure in the coin ("0.1 ETH", "1,000 USDC"),
 * never the cost digits (Mike on #158). The cost goes into the field on tap,
 * and SHARE_CHIP_HINT says why it is not round.
 */
export function shareChipLabel(preset: string, coin: string): string {
  return `${groupThousands(preset)} ${coin}`;
}

/** The ⓘ beside yield-pool chips, verbatim (Mike on #158). */
export const SHARE_CHIP_HINT = 'Recommended amounts are based on fluctuating Privacy Pools pool shares and are not rounded numbers';

/** One chip for a round share count at the live rate, or null when it cannot be priced. */
export function shareChip(preset: string, rate: ChipRate, opts: { stable: boolean; vettingFeeBps?: bigint }): ShareChip | null {
  let sharesWei: bigint;
  try {
    sharesWei = parseUnits(preset, rate.shareDecimals);
  } catch {
    return null;
  }
  const costWei = chipCostWei(sharesWei, rate, opts.vettingFeeBps ?? 0n);
  if (costWei <= 0n) return null;
  const amount = trimZeros(formatUnits(
    ceilToDigits(costWei, rate.underlyingDecimals, fieldDigits(opts.stable)),
    rate.underlyingDecimals,
  ));
  return { shares: preset, sharesWei, costWei, amount, label: shareChipLabel(preset, rate.underlyingSymbol) };
}

/** The Shield chips for a yield pool, or null when the rate is not in yet (the caller keeps its plain chips). */
export function shareChips(presets: readonly string[], rate: ChipRate | undefined, opts: { stable: boolean; vettingFeeBps?: bigint }): ShareChip[] | null {
  if (!rate || rate.assetsPerShare <= 0n) return null;
  const chips = presets.map((p) => shareChip(p, rate, opts));
  return chips.every((c): c is ShareChip => c !== null) ? chips : null;
}

/**
 * The target still in force: the field still holds the chip's amount, for the
 * same share token. A typed edit, a token switch or a chain switch drops it.
 */
export function activeChipTarget(target: ShareChipTarget | null | undefined, amount: string, share: string | undefined): ShareChipTarget | null {
  if (!target || !share) return null;
  return target.amount === amount && target.share.toLowerCase() === share.toLowerCase() ? target : null;
}

export class ShareChipRateMovedError extends Error {
  constructor() {
    super('The rate moved since you picked this amount. Nothing was sent. Pick the amount again.');
    this.name = 'ShareChipRateMovedError';
  }
}

export class ShareChipBalanceError extends Error {
  constructor(symbol: string) {
    super(`Your wallet does not hold enough ${symbol} for this amount at the current rate. Nothing was sent.`);
    this.name = 'ShareChipBalanceError';
  }
}

/**
 * The spend cap (ERC-20 allowance, or msg.value on the native route) for an
 * exact chip deposit. The SHARE count never changes here:
 *
 * - the ceiling is the reviewed amount plus CHIP_RATE_HEADROOM_PPM (and a few
 *   units for rounding). A fresh router quote at or under it goes ahead;
 * - a quote past the ceiling means the rate moved more than the headroom since
 *   the user picked the chip: refuse and ask again, never shrink the shares;
 * - the cap never exceeds what the wallet can pay. When the wallet sits between
 *   the quote and the ceiling the cap is the wallet (less headroom, same shares);
 *   under the quote it is refused.
 */
export function sizeChipSpendCap(input: {
  /** PPRouter.quote(shares).underlyingNeeded, read at the moment money moves. */
  quoteNeeded: bigint;
  /** The underlying amount the user reviewed (the chip's amount). */
  reviewedAmount: bigint;
  /** What the wallet can put in (native: balance less the gas reserve). */
  walletBalance: bigint;
  underlyingSymbol: string;
  headroomPpm?: bigint;
}): bigint {
  const { quoteNeeded, reviewedAmount, walletBalance } = input;
  const ppm = input.headroomPpm ?? CHIP_RATE_HEADROOM_PPM;
  if (quoteNeeded <= 0n || reviewedAmount <= 0n) throw new Error('A yield deposit needs a positive amount.');
  const ceiling = reviewedAmount + ceilDiv(reviewedAmount * ppm, 1_000_000n) + CHIP_HEADROOM_UNITS;
  if (quoteNeeded > ceiling) throw new ShareChipRateMovedError();
  const cap = ceiling <= walletBalance ? ceiling : walletBalance;
  if (cap < quoteNeeded) throw new ShareChipBalanceError(input.underlyingSymbol);
  return cap;
}

/** Withdraw: a chip on a yield pool spends exactly its share count (the preset itself). */
export function withdrawChipShares(preset: string, shareDecimals: number): string | null {
  try {
    const wei = parseUnits(preset, shareDecimals);
    return wei > 0n ? formatUnits(wei, shareDecimals) : null;
  } catch {
    return null;
  }
}

/** Withdraw chip text on a yield pool: the same round label as Shield. */
export function withdrawChipLabel(preset: string, rate: ChipRate | undefined, stable: boolean): string | null {
  if (!rate) return null;
  const chip = shareChip(preset, rate, { stable });
  return chip ? chip.label : null;
}

/** Review line for an exact chip deposit: "1 share", "1,000 shares". */
export function chipShareCountText(shares: string): string {
  return `${groupThousands(shares)} ${shares === '1' ? 'share' : 'shares'}`;
}
