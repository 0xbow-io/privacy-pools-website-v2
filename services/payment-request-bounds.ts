/** Minimum payment-request value relative to the estimated relayer fee. */
import { isStablecoin } from '@/services/token-format';

/**
 * The relayer's fixed charge, in USD, as measured on this project rather than
 * guessed: the relayer charges a fixed gas budget per operation at the current
 * gas price, so the charge barely moves with the amount. Two measurements
 * of the same term agree: one withdraw was 55% of 0.001 ETH and 0.054% of
 * 1 ETH, which at ETH near $2,100 is about $1.15 either way.
 *
 * It is gas-dependent, so it is a floor of the right ORDER, not a constant of
 * nature. When this flow gains a live quote, take the number from the quote.
 */
export const RELAYER_FIXED_FEE_USD = 1.15;

/**
 * Smallest request worth making. Set AT the fee, not at a round number above
 * it: that is exactly the point where the fee stops being more than the
 * amount, which is what the refusal tells the user. Anything under it is a
 * link whose fulfilment costs the payer more than it moves.
 */
export const PAYMENT_REQUEST_MIN_USD = RELAYER_FIXED_FEE_USD;

export type PaymentRequestBoundsVerdict =
  | { ok: true }
  | { ok: false; reason: 'invalid' | 'too-small'; message: string };

/** The price the bounds are read at, or null when nothing can price this. */
function priceOf(symbol: string, priceUsd: number | null | undefined): number | null {
  if (priceUsd && Number.isFinite(priceUsd) && priceUsd > 0) return priceUsd;
  return isStablecoin(symbol) ? 1 : null;
}

/** Missing prices leave the fee-floor heuristic open. */
export function checkPaymentRequestBounds(input: {
  amount: number;
  symbol: string;
  priceUsd: number | null | undefined;
}): PaymentRequestBoundsVerdict {
  const { amount, symbol } = input;
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, reason: 'invalid', message: 'Enter an amount first.' };
  }

  const price = priceOf(symbol, input.priceUsd);
  if (price !== null && amount * price < PAYMENT_REQUEST_MIN_USD) {
    return { ok: false, reason: 'too-small', message: 'Too small to be paid. The fee would be more than the amount.' };
  }

  return { ok: true };
}

export class PaymentRequestBoundsError extends Error {
  readonly reason: Exclude<PaymentRequestBoundsVerdict, { ok: true }>['reason'];
  constructor(verdict: Exclude<PaymentRequestBoundsVerdict, { ok: true }>) {
    super(verdict.message);
    this.name = 'PaymentRequestBoundsError';
    this.reason = verdict.reason;
  }
}

/**
 * Async form for the create path, which holds a typed amount and no price.
 * Stablecoins need no price lookup.
 */
export async function assertPaymentRequestBounds(input: {
  amount: number;
  symbol: string;
  fetchPrice: (symbol: string) => Promise<number>;
}): Promise<void> {
  let priceUsd: number | null = null;
  if (!isStablecoin(input.symbol)) {
    try {
      priceUsd = await input.fetchPrice(input.symbol);
    } catch {
      priceUsd = null; // the fee-floor heuristic stays open
    }
  }
  const verdict = checkPaymentRequestBounds({
    amount: input.amount,
    symbol: input.symbol,
    priceUsd,
  });
  if (!verdict.ok) throw new PaymentRequestBoundsError(verdict);
}
