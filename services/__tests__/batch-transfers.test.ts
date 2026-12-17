import { describe, expect, test } from 'bun:test';
import { allocateBatch, batchCapacity, batchGroups, selectBatch } from '@/services/batch-transfers';
import { checkTransferRelay, expectBatchTransferRelay } from '@/services/transfer-relay-outputs';
import type { Note } from '@/services/sdk-types';

const notes = (count: number, labels = count) => Array.from({ length: count }, (_, i) => ({
  commitment: `0x${(i + 1).toString(16)}`, value: '0x64', label: `0x${(i % labels).toString(16)}`,
})) as unknown as Note[];

describe('batched private transfers', () => {
  test('covers fragmented funds in bounded, disjoint proofs and never silently adds a second transaction', () => {
    const groups = batchGroups(notes(60, 4));
    expect(groups.length).toBe(10);
    expect(batchCapacity(groups)).toBe(5000n);
    expect(new Set(groups.flatMap(g => g.notes.map(n => n.commitment))).size).toBe(50);
    for (const group of groups) {
      expect(group.notes.length).toBeLessThanOrEqual(5);
      expect(new Set(group.notes.map(n => n.label)).size).toBeLessThanOrEqual(2);
    }
    expect(batchCapacity(batchGroups(notes(21)))).toBe(2000n);
  });

  test('spends a fragmented 0.27 ETH balance whose richest two deposits hold only 0.08216 ETH', () => {
    const unit = 10n ** 13n;
    const values = [4108, 4108, 4000, 4000, 4000, 4000, 2784];
    const groups = batchGroups(notes(values.length).map((n, i) => ({
      ...n, value: `0x${(BigInt(values[i]) * unit).toString(16)}` as const,
    })));
    expect(groups[0].value).toBe(8216n * unit);
    const gross = 27000n * unit;
    const selection = selectBatch(groups, gross, false, () => unit)!;
    expect(selection.groups).toHaveLength(4);
    const amounts = allocateBatch(selection.groups, gross - 4n * unit, groups.map(() => unit));
    expect(amounts.reduce((sum, amount) => sum + amount, 0n)).toBe(gross - 4n * unit);
  });

  test('keeps single sends single and accounts for per-item fees in exact and gross modes', () => {
    const groups = batchGroups(notes(9));
    const estimate = () => 10n;
    expect(selectBatch(groups, 200n, false, estimate)).toBeNull();
    const exact = selectBatch(groups, 390n, true, estimate)!;
    expect(exact.groups.length).toBe(3);
    const amounts = allocateBatch(exact.groups, 390n, [10n, 10n, 10n]);
    expect(amounts).toEqual([190n, 190n, 10n]);
    const gross = selectBatch(groups, 400n, false, estimate)!;
    expect(allocateBatch(gross.groups, 380n, [10n, 10n])).toEqual([190n, 190n]);
    expect(() => allocateBatch(gross.groups, 381n, [10n, 10n])).toThrow();
    expect(() => allocateBatch(gross.groups, 10n, [200n, 1n])).toThrow();
    expect(() => allocateBatch(gross.groups, 10n, [1n])).toThrow();
  });

  test('holds each proof to its ordered outputs and fails closed on a prefix or missing plan', () => {
    const plans = [1, 2].map(n => ({ inputCount: 1, changeCount: 1, recipientCommitments: [`0x${n}` as const] }));
    const item = (n: number) => ({ inputNullifierNumber: 1, outputCommitmentNumber: 2, proof: { publicSignals: [n, 5, n] } });
    const check = expectBatchTransferRelay('0xaa', plans);
    const post = (items: unknown[]) => checkTransferRelay('relayBatchTransfer', {
      items, signedBatchFeeCommitment: { signedRelayerCommitment: '0xaa' },
    });
    expect(() => post([item(1)])).toThrow();
    expect(() => post([item(2), item(1)])).toThrow();
    post([item(1), item(2)]);
    expect(check.outputs()?.length).toBe(4);
    check.release();
    expect(() => post([item(1), item(2)])).toThrow();
  });
});

test('recipient-exact selection covers allowed fee drift and reselects after a larger quote', () => {
  const groups = batchGroups(notes(8));
  const quote = () => 10n;
  // 400 covers 380 + 20, but even a one-unit rise would strand the payment.
  const padded = selectBatch(groups, 380n, true, quote)!;
  expect(padded.groups).toHaveLength(3);
  expect(allocateBatch(padded.groups, 380n, [10n, 11n, 10n])).toEqual([190n, 189n, 1n]);
  expect(selectBatch(groups, 350n, true, quote)!.groups).toHaveLength(2);
  const updated = selectBatch(groups, 350n, true, quote, [30n, 30n])!;
  expect(updated.groups).toHaveLength(3);
  expect(updated.fee).toBe(70n);
  expect(allocateBatch(updated.groups, 350n, [30n, 30n, 10n])).toEqual([170n, 170n, 10n]);
  expect(selectBatch(groups, 380n, false, quote)!.groups).toHaveLength(2);
});

test('fee headroom does not append a proof that cannot cover its own fee', () => {
  const groups = batchGroups(notes(5));
  groups[2].value = 1n;
  const chosen = selectBatch(groups, 380n, true, () => 10n)!;
  expect(chosen.groups).toHaveLength(2);
  expect(allocateBatch(chosen.groups, 380n, [10n, 10n])).toEqual([190n, 190n]);
});
