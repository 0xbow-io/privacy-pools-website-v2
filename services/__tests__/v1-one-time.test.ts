import { describe, expect, test } from 'bun:test';
import { parseTransaction, recoverTransactionAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { oneTimeAccounts, oneTimeTypedData } from '@/services/v1-move/one-time';
import { oneTimeFees, oneTimeGasReserve } from '@/services/v1-move/one-time-gas';
import { decodePendingMoves, encodePendingMoves, type PendingMove } from '@/services/v1-move/pending';

const wallet = privateKeyToAccount(`0x${'11'.repeat(32)}`);
const stranger = privateKeyToAccount(`0x${'22'.repeat(32)}`);
const sign = (by = wallet) => by.signTypedData(oneTimeTypedData(wallet.address));
const open = async () => { const s = await sign(); return (await oneTimeAccounts(wallet.address, [s, s]))!; };

describe('one-time addresses', () => {
  test('are the ones the migration script makes', async () => {
    const of = await open();
    // Printed by v2-monorepo tools/v1-migration/src/step.ts for the same wallet.
    expect(of(1, 1n).address).toBe('0xFfA68E3126Add0bAB00841C6A7BCF7953Bd6924D');
    expect(of(1, 2n).address).toBe('0xb83BeC47b5de522197fDeaC549Ace7AD34870Fd3');
    expect(of(10, 1n).address).toBe('0x4e9b045bDa5CeaD5D2fe3140568Ed2E59dF02dfC');
    expect(of(56, 123456789012345678901234567890n).address).toBe('0xFfc4076C86b57ba8E77524BAd3cb750D5bB8BCF8');
  });

  test('are refused to a wallet that could not find them again', async () => {
    const good = await sign();
    const flipped = `${good.slice(0, 10)}${good[10] === '0' ? '1' : '0'}${good.slice(11)}` as `0x${string}`;
    expect(await oneTimeAccounts(wallet.address, [good, flipped])).toBeNull();
    const other = await sign(stranger);
    expect(await oneTimeAccounts(wallet.address, [other, other])).toBeNull();
    const long = `${good}00` as `0x${string}`;
    expect(await oneTimeAccounts(wallet.address, [long, long])).toBeNull();
  });

  test('sign what they send', async () => {
    const account = (await open())(10, 1n);
    const raw = await account.signTransaction({ type: 'eip1559', chainId: 10, to: wallet.address, value: 5n, nonce: 0, gas: 21_000n, maxFeePerGas: 7n, maxPriorityFeePerGas: 1n });
    expect(await recoverTransactionAddress({ serializedTransaction: raw as never })).toBe(account.address);
    expect(parseTransaction(raw)).toMatchObject({ chainId: 10, value: 5n });
  });

  test('never offer more for gas than they kept', () => {
    for (const chainId of [1, 10, 56]) {
      for (const gasPrice of [1_000n, 50_000_000n, 30_000_000_000n]) {
        const gas = 1_500_000n;
        for (const spare of [gas * gasPrice, gas * gasPrice * 3n / 2n, gas * gasPrice * 9n]) {
          const fees = oneTimeFees({ spare, gas, gasPrice, chainId })!;
          expect(fees.maxFeePerGas * gas <= spare).toBe(true);
          expect(fees.maxFeePerGas >= gasPrice).toBe(true);
          expect(fees.maxPriorityFeePerGas <= fees.maxFeePerGas).toBe(true);
        }
        expect(oneTimeFees({ spare: gas * gasPrice - 1n, gas, gasPrice, chainId })).toBeNull();
      }
    }
  });
});

test('a record keeps which wallet made its address, and no key', () => {
  const move: PendingMove = {
    chainId: 1, symbol: 'ETH', received: 5n, recipient: stranger.address, published: 6n, startedAt: 7,
    signer: wallet.address, shielded: true, shieldTx: `0x${'ab'.repeat(32)}`,
  };
  expect(decodePendingMoves(encodePendingMoves([move]))).toEqual([move]);
  const [one] = JSON.parse(encodePendingMoves([move])) as object[];
  expect(decodePendingMoves(JSON.stringify([{ ...one, signer: 'x' }]))).toEqual([]);
});

test('what a one-time address keeps pays for the largest shield at twice the gas price, and little more', () => {
  for (const chainId of [1, 10, 56]) for (const gasPrice of [50_000_000n, 3_000_000_000n]) {
    const spare = oneTimeGasReserve(gasPrice, chainId);
    const fees = oneTimeFees({ spare, gas: 1_900_000n, gasPrice, chainId })!;
    expect(fees.maxFeePerGas).toBe(gasPrice * 2n);
    expect(spare - 1_900_000n * fees.maxFeePerGas).toBeLessThanOrEqual(50_000_000_000_000n);
  }
});
