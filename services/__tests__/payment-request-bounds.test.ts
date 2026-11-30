import { describe, expect, test } from 'bun:test';
import { PAYMENT_REQUEST_MIN_USD, PaymentRequestBoundsError, assertPaymentRequestBounds, checkPaymentRequestBounds } from '@/services/payment-request-bounds';
const check = (amount: number, symbol = 'USDC', priceUsd: number | null = null) => checkPaymentRequestBounds({ amount, symbol, priceUsd });
describe('payment request value', () => {
  test('requests above the retired launch cap are allowed', async () => {
    expect(check(1_000_000)).toEqual({ ok: true });
    expect(check(1, 'ETH', 2500)).toEqual({ ok: true });
    await assertPaymentRequestBounds({ amount: 1, symbol: 'ETH', fetchPrice: async () => 2500 });
  });
  test('invalid values and values below the fee floor remain refused', () => {
    for (const amount of [0, -1, NaN, Infinity]) expect(check(amount)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(check(PAYMENT_REQUEST_MIN_USD - 0.01)).toMatchObject({ ok: false, reason: 'too-small' });
    expect(check(PAYMENT_REQUEST_MIN_USD)).toEqual({ ok: true });
    expect(check(0.000001, 'ETH', 2500)).toMatchObject({ ok: false, reason: 'too-small' });
  });
  test('a missing price does not resurrect the retired cap', async () => {
    expect(check(5, 'WBTC')).toEqual({ ok: true });
    await assertPaymentRequestBounds({ amount: 5, symbol: 'WBTC', fetchPrice: async () => { throw new Error('offline'); } });
  });
  test('stablecoins need no price request and the async floor still refuses dust', async () => {
    let calls = 0;
    await assertPaymentRequestBounds({ amount: 1000, symbol: 'USDC', fetchPrice: async () => { calls++; return 1; } });
    expect(calls).toBe(0);
    await expect(assertPaymentRequestBounds({ amount: 0.01, symbol: 'USDC', fetchPrice: async () => 1 })).rejects.toBeInstanceOf(PaymentRequestBoundsError);
  });
});
