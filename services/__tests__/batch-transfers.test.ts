import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { allocateBatch, batchCapacity, batchFeesFit, batchGroups, batchPartTotals, selectBatch } from '@/services/batch-transfers';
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
    // 10 for the fee and 16 of room for a re-quote stay in each full slice.
    expect(amounts).toEqual([174n, 174n, 42n]);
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
  expect(allocateBatch(padded.groups, 380n, [10n, 11n, 10n])).toEqual([174n, 173n, 33n]);
  expect(selectBatch(groups, 350n, true, quote)!.groups).toHaveLength(2);
  const updated = selectBatch(groups, 350n, true, quote, [30n, 30n])!;
  expect(updated.groups).toHaveLength(3);
  expect(updated.fee).toBe(70n);
  expect(allocateBatch(updated.groups, 350n, [30n, 30n, 10n])).toEqual([154n, 154n, 42n]);
  expect(selectBatch(groups, 380n, false, quote)!.groups).toHaveLength(2);
});

test('fee headroom does not append a proof that cannot cover its own fee', () => {
  const groups = batchGroups(notes(5));
  groups[2].value = 1n;
  const chosen = selectBatch(groups, 380n, true, () => 10n)!;
  expect(chosen.groups).toHaveLength(2);
  expect(allocateBatch(chosen.groups, 380n, [10n, 10n])).toEqual([190n, 190n]);
});

describe('review findings (#185)', () => {
  const values = (...list: bigint[]) => batchGroups(notes(list.length * 2).map((n, i) => ({
    ...n, value: `0x${(list[Math.floor(i / 2)] / 2n).toString(16)}` as const,
  })));

  test('Max leaves out the groups worth less than their own fee, and that Max can be paid', () => {
    const groups = values(1000n, 800n, 40n, 20n);
    const fee = () => 50n;
    expect(batchCapacity(groups)).toBe(1860n);
    const max = batchCapacity(groups, fee);
    expect(max).toBe(1800n);
    const batch = selectBatch(groups, max, true, fee)!;
    expect(batch.groups).toHaveLength(2);
    expect(batch.covered).toBe(true);
    expect(allocateBatch(batch.groups, max - 100n, [50n, 50n])).toEqual([950n, 750n]);
    // A quote above the estimate removes the group it makes worthless.
    expect(batchCapacity(groups, fee, [undefined, 800n])).toBe(1000n);
    // The first group is what a single transfer spends, whatever its fee.
    expect(batchCapacity(values(40n, 20n), fee)).toBe(40n);
  });

  test('an exact amount that only misses its fee in one transfer is batched, and one that fits is not', () => {
    const groups = values(1000n, 800n);
    const fee = () => 50n;
    expect(selectBatch(groups, 934n, true, fee)).toBeNull();
    const batch = selectBatch(groups, 960n, true, fee)!;
    expect(batch.groups).toHaveLength(2);
    expect(allocateBatch(batch.groups, 960n, [50n, 50n]).reduce((sum, a) => sum + a, 0n)).toBe(960n);
    // The fee figure the form adds to a single transfer decides the boundary too.
    expect(selectBatch(groups, 934n, true, fee, [], 70n)!.groups).toHaveLength(2);
    // With the fee taken out of the amount one transfer is enough.
    expect(selectBatch(groups, 960n, false, fee)).toBeNull();
    // A second group that cannot help leaves the single transfer as it was.
    expect(selectBatch(values(1000n, 40n), 960n, true, fee)).toBeNull();
    expect(selectBatch(values(1000n, 70n), 990n, true, fee)).toBeNull();
  });

  test('planned amounts survive an ordinary re-quote and refuse a larger one', () => {
    const groups = values(100_000n, 100_000n, 100_000n);
    const amounts = allocateBatch(groups, 250_000n, [5000n, 5000n, 5000n]);
    expect(batchFeesFit(groups, amounts, [5050n, 5050n, 5050n])).toBe(true);
    expect(batchFeesFit(groups, amounts, [5051n, 5000n, 5000n])).toBe(false);
    expect(batchFeesFit(groups, amounts, [5000n, 5000n])).toBe(false);
  });

  test('proofs mined separately are recorded with their own amount and fee', () => {
    const items = [
      { outputs: ['0x01', '0x02'], amountWei: 10n, feeWei: 1n },
      { outputs: ['0x03'], amountWei: 20n, feeWei: 2n },
      { outputs: ['0x04'], amountWei: 40n, feeWei: 4n },
    ];
    expect(batchPartTotals(items, [
      { txHash: '0xa', outputs: ['0x1', '0x2', '0x04'] },
      { txHash: '0xb', outputs: ['0x3', '0x99'] },
      { txHash: '0xc', outputs: ['0x99'] },
    ])).toEqual([
      { txHash: '0xa', outputs: ['0x01', '0x02', '0x04'], amountWei: 50n, feeWei: 5n },
      { txHash: '0xb', outputs: ['0x03'], amountWei: 20n, feeWei: 2n },
    ]);
  });

  test('the send flow wires each finding', () => {
    const src = readFileSync(new URL('../../components/transfer-modal-provider.tsx', import.meta.url), 'utf8');
    // A window closed before submission leaves no receipt and no stored record.
    expect(src.split('if (!live()) { abandonReceipt(); return; }').length - 1).toBe(2);
    const reopen = src.slice(src.indexOf('const openTransferModal = useCallback('));
    expect(reopen.slice(0, reopen.indexOf('reopened onto pending unsecured receipt'))).toContain('&& receiptSubmittedRef.current');
    // Notes that are not spendable yet are left out of the next plan.
    expect(src).toContain('activeNotes.filter(n => !held.has(n.commitment.toLowerCase()))');
    // An unconfirmed batch is pending, not failed.
    expect(src).toContain('isRelayWaitTimeout(message) || isBatchUnconfirmed(message) || relayRun.otherSpendHash');
    // The batch re-quotes and re-proves like a single transfer.
    expect(src).toContain('relay: (submission) => submission.quote.submit(submission.items)');
    expect(src).toContain('const quote = await freshBatchQuote(slices);');
  });
});
