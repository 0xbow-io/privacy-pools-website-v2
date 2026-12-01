import { formatUsdPrecise } from './format-fiat';
// Dollar entry on the action hub.
//
// A priced asset shows the typed amount's dollar
// value in grey under the figure on every tab; tapping that line swaps the
// roles so the figure is typed in dollars and the token amount becomes the
// grey line, and the recommended-amount chips read in dollars too. The TOKEN
// amount stays each flow's source of truth throughout: dollar keystrokes are
// converted into it at the current price, and every other writer of the
// amount (a preset, tap-to-max, a token switch) re-derives the dollar text.
//
// Pure, so it is testable under the bun runner (see token-format.ts for why
// anything that reaches react-native is not).

import { compactAmountLabel } from '@/services/token-format';
import { sanitizeAmountInput } from '@/services/token-amount';

/** Whether the hub offers dollar entry for this asset. */
export function fiatEntryAvailable(input: { priceUsd: number; isSui: boolean }): boolean {
  if (input.isSui) return false;
  return Number.isFinite(input.priceUsd) && input.priceUsd > 0;
}

/** Dollar keystrokes: digits, one dot, cents at most. */
export function sanitizeUsdInput(text: string): string {
  return sanitizeAmountInput(text, 2);
}

/** A derived token amount never carries more fraction digits than this, or
 *  $15 of ETH would fill the figure with 0.004999999999999999. */
const MAX_DERIVED_FRACTION_DIGITS = 8;

/**
 * The token amount that `usdText` buys at `priceUsd`, as an amount-input
 * string. Empty when the dollars or the price are not a positive number.
 */
export function usdToTokenAmount(usdText: string, priceUsd: number, decimals: number): string {
  const usd = parseFloat(usdText);
  if (!Number.isFinite(usd) || usd <= 0 || !(priceUsd > 0)) return '';
  const digits = Math.max(0, Math.min(decimals, MAX_DERIVED_FRACTION_DIGITS));
  // Floor so the derived token amount never spends more than the dollars typed.
  const factor = 10 ** digits;
  return trimFractionZeros((Math.floor((usd / priceUsd) * factor) / factor).toFixed(digits));
}

/**
 * The dollar value of `amountText` at `priceUsd`, in cents, as an
 * amount-input string. Empty when either side is not a positive number.
 */
export function tokenToUsdText(amountText: string, priceUsd: number): string {
  const amount = parseFloat(amountText);
  if (!Number.isFinite(amount) || amount <= 0 || !(priceUsd > 0)) return '';
  return (amount * priceUsd).toFixed(2);
}

/** "$1,234.50" for the grey line; an empty or unparsable text reads "$0.00". */
export function formatUsdLabel(usdText: string): string {
  const usd = parseFloat(usdText) || 0;
  return formatUsdPrecise(usd);
}

/**
 * A recommended-amount chip in dollar mode. The chips are dollar-anchored
 * suggestions floored into the token (0.0038 ETH is "$10" of ETH, not $9.99),
 * so whole dollars from $1 up; cents only below that.
 */
export function usdChipLabel(preset: string, priceUsd: number): string {
  const usd = (parseFloat(preset) || 0) * priceUsd;
  if (!(usd > 0)) return preset;
  if (usd < 1) return formatUsdPrecise(usd);
  // Whole dollars, rounded BEFORE the cutoff ($9.99 of a floored $10 preset
  // reads $10), so $999.78 reads $1k, never a long "$1,000".
  const whole = Math.round(usd);
  if (whole >= 1000) return `$${compactAmountLabel(String(whole))}`;
  return `$${whole.toLocaleString('en-US')}`;
}

/** Describe who receives the deposit; asset/network are separate controls and metadata. */
export function shieldDestinationLabel(forRecipient = false): string {
  return forRecipient ? 'Recipient receives privately' : 'You receive privately';
}

function trimFractionZeros(fixed: string): string {
  if (!fixed.includes('.')) return fixed;
  const trimmed = fixed.replace(/0+$/, '').replace(/\.$/, '');
  return trimmed === '' ? '0' : trimmed;
}
