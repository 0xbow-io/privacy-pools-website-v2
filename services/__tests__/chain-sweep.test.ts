import { describe, expect, test } from 'bun:test';
import { DEFAULT_CHAIN_SWEEP_CONCURRENCY, createChainLimiter, feedHasData, snapshotActivityFingerprint, sweepChains, waitForFeed } from '../chain-sweep';


describe('sweepChains', () => {
  test('runs chains side by side, not one after another', async () => {
    const ids = [10, 8453, 42161, 4663, 56, 4114];
    const gates: (() => void)[] = [];
    let inFlight = 0;
    let peak = 0;
    const done = sweepChains(ids, async () => {
      inFlight++; peak = Math.max(peak, inFlight);
      await new Promise<void>((r) => gates.push(r));
      inFlight--;
      return 'synced';
    }, 4);
    // Let the workers start; none can finish until a gate opens.
    await Promise.resolve(); await Promise.resolve();
    expect(inFlight).toBe(4);
    while (gates.length) { gates.shift()!(); await new Promise((r) => setImmediate(r)); }
    expect(await done).toBe('done');
    expect(peak).toBe(4);
  });

  test('visits every chain exactly once', async () => {
    const seen: number[] = [];
    await sweepChains([1, 2, 3, 4, 5], async (c) => { seen.push(c); return 'synced'; }, 2);
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  test('a throwing or failed chain does not stop the others', async () => {
    const seen: number[] = [];
    const res = await sweepChains([1, 2, 3], async (c) => {
      seen.push(c);
      if (c === 1) throw new Error('rpc down');
      return c === 2 ? 'failed' : 'synced';
    }, 1);
    expect(res).toBe('done');
    expect(seen).toEqual([1, 2, 3]);
  });

  test('stale stops starting new chains and reports stale', async () => {
    const seen: number[] = [];
    const res = await sweepChains([1, 2, 3, 4], async (c) => {
      seen.push(c);
      return c === 2 ? 'stale' : 'synced';
    }, 1);
    expect(res).toBe('stale');
    expect(seen).toEqual([1, 2]);
  });

  test('empty list is a no-op', async () => {
    expect(await sweepChains([], async () => 'synced')).toBe('done');
  });
});

describe('chains-left count', () => {
  test('counts down per finished chain, failed ones included, not on stale', async () => {
    const done: number[] = [];
    await sweepChains([1, 2, 3], async (c) => (c === 2 ? 'failed' : 'synced'), 1, (c) => done.push(c));
    expect(done).toEqual([1, 2, 3]);
    const stale: number[] = [];
    await sweepChains([1, 2, 3], async (c) => (c === 2 ? 'stale' : 'synced'), 1, (c) => stale.push(c));
    expect(stale).toEqual([1]);
  });

});

describe('snapshot readiness gate', () => {
  const feeds = (initial: { status: string; data?: unknown }) => {
    let state = initial;
    const listeners = new Set<() => void>();
    return {
      read: () => state,
      subscribe: (_k: string, l: () => void) => { listeners.add(l); return () => listeners.delete(l); },
      set: (s: { status: string; data?: unknown }) => { state = s; for (const l of [...listeners]) l(); },
      listeners,
    };
  };

  test('held data counts as ready, even after a failed refresh', () => {
    expect(feedHasData({ status: 'ready', data: '1' })).toBe(true);
    expect(feedHasData({ status: 'error', data: '1' })).toBe(true);
    expect(feedHasData({ status: 'error' })).toBe(false);
    expect(feedHasData({ status: 'empty' })).toBe(false);
  });

  test('resolves when the grid lands the feed, and unsubscribes', async () => {
    const f = feeds({ status: 'empty' });
    const p = waitForFeed(f, 'k', 10_000);
    expect(f.listeners.size).toBe(1);
    f.set({ status: 'ready', data: '1' });
    expect(await p).toBe(true);
    expect(f.listeners.size).toBe(0);
  });

  test('gives up after the timeout without data', async () => {
    const f = feeds({ status: 'error' });
    expect(await waitForFeed(f, 'k', 5)).toBe(false);
    expect(f.listeners.size).toBe(0);
  });
});

describe('background pass trigger', () => {
  const held = (notes: number, newest: string) => ({
    notes: Array.from({ length: notes }, () => ({ blockNumber: newest })), deposits: [], transacts: [], ragequits: [],
  });
  test('changes only when pool-wide rows change', () => {
    expect(snapshotActivityFingerprint(held(2, '100'))).toBe(snapshotActivityFingerprint(held(2, '100')));
    expect(snapshotActivityFingerprint(held(3, '100'))).not.toBe(snapshotActivityFingerprint(held(2, '100')));
    expect(snapshotActivityFingerprint(held(2, '101'))).not.toBe(snapshotActivityFingerprint(held(2, '100')));
  });
  test('a payload missing a section has no fingerprint, so it never suppresses a pass', () => {
    expect(snapshotActivityFingerprint({ notes: [] })).toBeNull();
    expect(snapshotActivityFingerprint(null)).toBeNull();
  });
});

test('same-height replacement and corrected ciphertext invalidate the background fingerprint', () => {
  const snapshot = { notes: [{ blockNumber: '100', txHash: '0x1', encryptedPayload: '0xaa' }],
    deposits: [], transacts: [], ragequits: [], snapshotBlockNumber: '120' };
  const key = snapshotActivityFingerprint(snapshot);
  expect(snapshotActivityFingerprint({ ...snapshot, snapshotBlockNumber: '130' })).toBe(key);
  expect(snapshotActivityFingerprint({ ...snapshot, notes: [{ ...snapshot.notes[0], txHash: '0x2' }] })).not.toBe(key);
  expect(snapshotActivityFingerprint({ ...snapshot, notes: [{ ...snapshot.notes[0], encryptedPayload: '0xbb' }] })).not.toBe(key);
});

test('approval or rejection changes invalidate discovery even without a new chain event', () => {
  const snapshot = { notes: [], deposits: [], transacts: [], ragequits: [] };
  expect(snapshotActivityFingerprint(snapshot, { associationRoot: '0x1' }))
    .not.toBe(snapshotActivityFingerprint(snapshot, { associationRoot: '0x2' }));
  expect(snapshotActivityFingerprint(snapshot, { rejected: [] }))
    .not.toBe(snapshotActivityFingerprint(snapshot, { rejected: ['0x1'] }));
});


test('grid discoveries and a foreground sweep share one limit', async () => {
  const limited = createChainLimiter();
  const gates: (() => void)[] = [];
  let running = 0;
  let peak = 0;
  let finished = 0;
  const step = async (): Promise<'synced'> => {
    running++;
    peak = Math.max(peak, running);
    await new Promise<void>(resolve => gates.push(resolve));
    running--;
    finished++;
    return 'synced';
  };
  const grid = [limited(step), limited(step), limited(step)];
  const chains = Array.from({ length: DEFAULT_CHAIN_SWEEP_CONCURRENCY }, (_, i) => i + 1);
  const foreground = sweepChains(chains, () => limited(step));
  expect(running).toBe(DEFAULT_CHAIN_SWEEP_CONCURRENCY);
  while (finished < grid.length + chains.length) {
    gates.shift()!();
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  await Promise.all([...grid, foreground]);
  expect(peak).toBe(DEFAULT_CHAIN_SWEEP_CONCURRENCY);
});

test('every production chain starts at once, whichever one is selected', () => {
  const production = [1, 10, 56, 8453, 42161, 4114, 4663];
  for (const active of production) {
    const started: number[] = [];
    const siblings = production.filter((id) => id !== active);
    void sweepChains(siblings, (id) => { started.push(id); return new Promise<never>(() => {}); });
    expect(started).toEqual(siblings);
  }
});

test('waitForFeed: a copy still downloading gets the longer limit, a failed refresh does not', async () => {
  const feed = (initial: { status: string; data?: unknown }) => {
    let state = initial;
    const listeners = new Set<() => void>();
    return {
      read: () => state,
      subscribe: (_key: string, listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
      set: (next: typeof state) => { state = next; for (const listener of [...listeners]) listener(); },
      listeners,
    };
  };
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  const late = feed({ status: 'empty' });
  const landed = waitForFeed(late, 'k', 5, 5_000);
  await sleep(20);
  late.set({ status: 'ready', data: 1 });
  expect(await landed).toBe(true);
  expect(late.listeners.size).toBe(0);

  // The refresh had already failed at the shorter limit.
  expect(await waitForFeed(feed({ status: 'error' }), 'k', 5, 5_000)).toBe(false);

  // It fails later, while the wait is on its longer limit.
  const failing = feed({ status: 'empty' });
  const failed = waitForFeed(failing, 'k', 5, 5_000);
  await sleep(20);
  failing.set({ status: 'error' });
  expect(await failed).toBe(false);

  // Nothing arrives at all.
  expect(await waitForFeed(feed({ status: 'empty' }), 'k', 5, 10)).toBe(false);
});
