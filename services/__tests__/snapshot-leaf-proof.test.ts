import { beforeEach, describe, expect, mock, test } from 'bun:test';
import { encodePacked, keccak256 } from 'viem';

import { NOTE_INDEX_HELD_LEAVES_WAIT_MS } from '@/services/held-copy-wait';
import { OnChainNoteIndex } from '@/services/onchain-note-index';
import type { Hex } from '@/services/sdk-types';
import {
  COMMITMENT_LEAF_TAG,
  findLeaf,
  leanImtRoot,
  NULLIFIER_LEAF_TAG,
  parseStateLeaves,
  resetLeafProofMemo,
  unexplainedLeaves,
} from '@/services/snapshot-leaf-proof';

const POOL = '0xabcdef0123456789abcdef0123456789abcdef01';
const CHAIN = 4114;
const HEAD = 2_000_000n;
// The newest row is far below the advertised block: the quiet pool.
const ROW = 830_000n;
const LOG_WINDOW = 1000n;

const TX = `0x${'ab'.repeat(32)}`;

const pad = (n: bigint): Hex => `0x${n.toString(16).padStart(64, '0')}` as Hex;
const hex = (n: bigint): Hex => `0x${n.toString(16)}` as Hex;
const newHasher = () => ({ hash: mock((inputs: Hex[]): Hex => keccak256(encodePacked(inputs.map(() => 'uint256'), inputs.map(BigInt)))) });
type Hasher = ReturnType<typeof newHasher>;

const naiveRoot = (leaves: string[], hasher: Hasher): string | null => {
  let level = leaves;
  while (level.length > 1) {
    level = Array.from({ length: Math.ceil(level.length / 2) }, (_, i) =>
      level[2 * i + 1] === undefined ? level[2 * i] : hasher.hash([level[2 * i] as Hex, level[2 * i + 1] as Hex]));
  }
  return level[0] ?? null;
};

const iso = (block: bigint) => new Date(1_790_000_000_000 + Number(block) * 1000).toISOString();
const secondsAt = (block: bigint) => hex(BigInt(Date.parse(iso(block)) / 1000));
const at = (block: bigint) => ({ blockNumber: String(block), blockTimestamp: iso(block) });

/** A pool with a deposit, two transacts and a ragequit, and the leaves the contract would insert for them. */
function pool(hasher: Hasher) {
  const deposits = [{ outputCommitment: pad(1n), ...at(ROW - 30n) }];
  const transacts = [
    { outputCommitments: [pad(2n), pad(3n)], nullifierHashes: [pad(4n)], ...at(ROW - 20n) },
    { outputCommitments: [pad(5n)], nullifierHashes: [pad(6n)], ...at(ROW - 10n) },
  ];
  const ragequits = [{ commitment: pad(5n), nullifierHash: pad(7n), ...at(ROW) }];
  const inserted: [Hex, Hex, bigint][] = [
    [COMMITMENT_LEAF_TAG, pad(1n), ROW - 30n],
    [COMMITMENT_LEAF_TAG, pad(2n), ROW - 20n], [COMMITMENT_LEAF_TAG, pad(3n), ROW - 20n], [NULLIFIER_LEAF_TAG, pad(4n), ROW - 20n],
    [COMMITMENT_LEAF_TAG, pad(5n), ROW - 10n], [NULLIFIER_LEAF_TAG, pad(6n), ROW - 10n],
    [NULLIFIER_LEAF_TAG, pad(7n), ROW],
  ];
  const leaves = inserted.map(([tag, value, block], i) => ({
    leaf: BigInt(hasher.hash([tag, value, secondsAt(block)])).toString(), leafIndex: String(i), ...at(block),
  }));
  const root = BigInt(naiveRoot(leaves.map((l) => pad(BigInt(l.leaf))), hasher) ?? 0);
  return { rows: { deposits, transacts, ragequits }, leaves, root };
}

function makeIndex(opts: {
  rows?: Partial<ReturnType<typeof pool>['rows']>;
  leaves?: unknown;
  leavesThrough?: bigint;
  head?: bigint;
  stateRootAt?: (b: bigint) => Promise<bigint>;
  chainTimes?: Map<string, Hex>;
  wired?: boolean;
  /** The chain answers log reads with the pool's rows; otherwise it answers with none. */
  chainRows?: boolean;
  readFails?: Error;
  loadLeaves?: () => Promise<unknown>;
  /** What the vault's leaf read waits for: the app serves it from the same held copy. */
  stateLeavesAfter?: Promise<unknown>;
} = {}) {
  const hasher = newHasher();
  const p = pool(hasher);
  const inRange = <T extends { blockNumber: string }>(list: T[], from?: Hex, to?: Hex) => {
    if (to !== undefined && opts.readFails) throw opts.readFails;
    return !opts.chainRows ? [] : list
      .filter((r) => BigInt(r.blockNumber) >= BigInt(from ?? 0) && (to === undefined || BigInt(r.blockNumber) <= BigInt(to)))
      .map((r) => ({ ...r, blockNumber: hex(BigInt(r.blockNumber)), txHash: TX }));
  };
  const vault = {
    getStateLeaves: mock(async () => { await opts.stateLeavesAfter; return p.leaves.map((l) => pad(BigInt(l.leaf))); }),
    getDepositedEvents: mock(async (from?: Hex, to?: Hex) => inRange(p.rows.deposits, from, to)),
    getTransactedEvents: mock(async (from?: Hex, to?: Hex) => inRange(p.rows.transacts, from, to)),
    getRagequitEvents: mock(async (from?: Hex, to?: Hex) => inRange(p.rows.ragequits, from, to)),
  };
  const stateRootAt = mock(opts.stateRootAt ?? (async () => p.root));
  const head = opts.head ?? HEAD;
  const index = new OnChainNoteIndex({
    chainId: CHAIN,
    poolVaultInteractor: vault as never,
    hashService: hasher as never,
    loadEventSnapshot: async () => ({ chainId: String(CHAIN), snapshotBlockNumber: String(head), ...p.rows, ...opts.rows }),
    ...(opts.wired === false ? {} : {
      leafProof: {
        poolAddress: POOL,
        reader: { stateRootAt },
        loadLeaves: opts.loadLeaves ?? (async () => ({ snapshotBlockNumber: String(opts.leavesThrough ?? head), leaves: 'leaves' in opts ? opts.leaves : p.leaves })),
        logWindow: async () => LOG_WINDOW,
      },
    }),
  });
  const fetchTimes = mock(async (_blocks: Hex[], _chainOnly?: boolean) => opts.chainTimes ?? new Map<string, Hex>());
  (index as unknown as { fetchBlockTimestamps: typeof fetchTimes }).fetchBlockTimestamps = fetchTimes;
  // The open-ended tail scans only; a bounded call is a heal proof or a read below the tail.
  const tailFrom = () => vault.getDepositedEvents.mock.calls.filter((c) => c[1] === undefined).map((c) => c[0]);
  const bounded = () => vault.getRagequitEvents.mock.calls.filter((c) => c[1] !== undefined);
  return { index, stateRootAt, tailFrom, bounded, fetchTimes, hasher, p };
}

const FROM_HEAD = hex(HEAD - 300n);
const FROM_NEWEST_ROW = hex(ROW - 300n);

beforeEach(() => resetLeafProofMemo());

describe('leaves the chain vouches for', () => {
  test('a quiet pool starts its tail at the advertised block, on one root read', async () => {
    const { index, stateRootAt, tailFrom } = makeIndex();
    await index.refresh();
    expect(tailFrom()).toEqual([FROM_HEAD]);
    expect(stateRootAt.mock.calls).toEqual([[HEAD]]);
    expect(index.isNullifierSpent(pad(4n))).toBe(true);
    expect(index.isNullifierSpent(pad(99n))).toBe(false);
    expect(index.hasCommitment(pad(99n))).toBe(false);
  });

  test('the tail starts at the older of the two copies', async () => {
    const { index, tailFrom } = makeIndex({ leavesThrough: HEAD - 5000n });
    await index.refresh();
    expect(tailFrom()).toEqual([hex(HEAD - 5300n)]);
  });

  test('a rebuild reads no root and hashes nothing again', async () => {
    const { index, stateRootAt, hasher } = makeIndex();
    await index.refresh();
    const before = hasher.hash.mock.calls.length;
    await index.refresh({ force: true });
    expect(stateRootAt.mock.calls.length).toBe(1);
    expect(hasher.hash.mock.calls.length).toBe(before);
  });

  test('a scan of up to 50 log requests is run, not proven', async () => {
    for (const requests of [1n, 50n]) {
      const { index, stateRootAt, tailFrom } = makeIndex({ head: ROW + requests * LOG_WINDOW });
      await index.refresh();
      expect(stateRootAt.mock.calls.length).toBe(0);
      expect(tailFrom()).toEqual([FROM_NEWEST_ROW]);
    }
    const longer = makeIndex({ head: ROW + 50n * LOG_WINDOW + 1n });
    await longer.index.refresh();
    expect(longer.stateRootAt.mock.calls.length).toBe(1);
  });

  test('an empty pool is proven by a chain root of 0, and only by that', async () => {
    const none = { rows: { deposits: [], transacts: [], ragequits: [] }, leaves: [] };
    const ok = makeIndex({ ...none, stateRootAt: async () => 0n });
    await ok.index.refresh();
    expect(ok.tailFrom()).toEqual([FROM_HEAD]);
    resetLeafProofMemo();
    const bad = makeIndex({ ...none, stateRootAt: async () => 5n });
    await bad.index.refresh();
    expect(bad.tailFrom()).toEqual([undefined]);
  });
});

describe('a row the ASP lost', () => {
  const older = pool(newHasher()).rows;

  // Both quiet and busy: the busy pool never proves the root, and still has to see it.
  for (const [name, head] of [['quiet pool', HEAD], ['busy pool', ROW + 10n]] as const) {
    test(`${name}: a transact below the newest row still reports its spend and its outputs`, async () => {
      const { index } = makeIndex({ head, rows: { transacts: [older.transacts[1]] } });
      await index.refresh();
      expect(index.isNullifierSpent(pad(4n))).toBe(true);
      expect(index.nullifierSpentAt(pad(4n))).toBe(secondsAt(ROW - 20n));
      expect(index.hasCommitment(pad(2n))).toBe(true);
      expect(index.commitmentTimestamp(pad(3n))).toBe(secondsAt(ROW - 20n));
      // Neither a commitment's nullifier-tagged twin nor a stranger matches.
      expect(index.isNullifierSpent(pad(2n))).toBe(false);
      expect(index.isNullifierSpent(pad(99n))).toBe(false);
    });

    test(`${name}: a lost ragequit and a lost deposit are seen`, async () => {
      const { index } = makeIndex({ head, rows: { ragequits: [], deposits: [] } });
      await index.refresh();
      expect(index.isNullifierSpent(pad(7n))).toBe(true);
      expect(index.hasCommitment(pad(1n))).toBe(true);
    });
  }

  test('a row swapped for a made-up one is caught when the leaves are proven', async () => {
    const swapped = { ...older.transacts[0], nullifierHashes: [pad(0xbadn)] };
    const { index } = makeIndex({ rows: { transacts: [swapped, older.transacts[1]] } });
    await index.refresh();
    expect(index.isNullifierSpent(pad(4n))).toBe(true);
  });

  test("the chain's block time wins over the leaf row's", async () => {
    const hasher = newHasher();
    const wrong = pool(hasher).leaves.map((l) => (l.blockNumber === String(ROW) ? { ...l, blockTimestamp: iso(ROW + 7n) } : l));
    const { index } = makeIndex({ leaves: wrong, rows: { ragequits: [] }, chainTimes: new Map([[hex(ROW), secondsAt(ROW)]]) });
    await index.refresh();
    expect(index.isNullifierSpent(pad(7n))).toBe(true);
  });
});

describe('chain reads below a proven tail', () => {
  const { rows } = pool(newHasher());
  const times = new Map([ROW - 30n, ROW - 20n, ROW - 10n, ROW].map((b) => [hex(b), secondsAt(b)]));
  const lostRow = { rows: { transacts: [rows.transacts[1]] }, chainTimes: times };

  test('the spends near the newest row are still read, so they keep chain evidence', async () => {
    const { index, bounded, tailFrom } = makeIndex({ chainRows: true, chainTimes: times });
    await index.refresh();
    expect(tailFrom()).toEqual([FROM_HEAD]);
    expect(bounded()).toEqual([[hex(ROW - 20n), hex(ROW)]]);
  });

  test('no spend near the newest row means no read', async () => {
    const hasher = newHasher();
    const { deposits } = pool(hasher).rows;
    const only = pool(hasher).leaves.slice(0, 1);
    const { index, bounded, tailFrom } = makeIndex({
      rows: { deposits, transacts: [], ragequits: [] }, leaves: only, stateRootAt: async () => BigInt(only[0].leaf),
    });
    await index.refresh();
    expect(tailFrom()).toEqual([FROM_HEAD]);
    expect(bounded()).toEqual([]);
  });

  test("a lost row is read from its own block and keeps the short tail", async () => {
    const { index, bounded, tailFrom } = makeIndex({ ...lostRow, chainRows: true });
    await index.refresh();
    expect(tailFrom()).toEqual([FROM_HEAD]);
    expect(bounded()[0]).toEqual([hex(ROW - 20n), hex(ROW - 20n)]);
    expect(index.isNullifierSpent(pad(4n))).toBe(true);
    // The row itself, not only its leaves: a receipt needs the transaction that spent the note.
    expect(index.findTransacted({ nullifiers: [pad(4n)] })?.txHash).toBe(TX);
  });

  test('rows read below the tail do not pile up over rebuilds', async () => {
    const { index } = makeIndex({ ...lostRow, chainRows: true });
    const held = () => (index as unknown as { state: { transacts: unknown[] } }).state.transacts.length;
    await index.refresh();
    const first = held();
    await index.refresh({ force: true });
    expect(held()).toBe(first);
  });

  const scans: [string, Parameters<typeof makeIndex>[0]][] = [
    ['a lost leaf its block does not produce', lostRow],
    ['a lost leaf whose block time cannot be read', {
      ...lostRow,
      chainRows: true,
      chainTimes: new Map(),
      leaves: pool(newHasher()).leaves.map((l) => (l.blockNumber === String(ROW - 20n) ? { ...l, blockTimestamp: iso(ROW + 7n) } : l)),
    }],
    ['a read below the tail that fails', { readFails: new Error('timeout') }],
  ];
  for (const [name, opts] of scans) {
    test(`${name} falls back to the scan`, async () => {
      const { index, tailFrom } = makeIndex(opts);
      await index.refresh();
      expect(tailFrom()).toEqual([FROM_NEWEST_ROW]);
    });
  }

  test('rows that name no block get the full scan', async () => {
    const bare = <T extends { blockNumber: string }>(list: T[]) => list.map(({ blockNumber: _, ...row }) => row) as unknown as T[];
    const { index, tailFrom } = makeIndex({
      rows: { deposits: bare(rows.deposits), transacts: bare(rows.transacts), ragequits: bare(rows.ragequits) },
    });
    await index.refresh();
    expect(tailFrom()).toEqual([undefined]);
  });

  test('a node that refuses the depth keeps the short tail', async () => {
    const { index, tailFrom } = makeIndex({ readFails: new Error('block range is too large') });
    await index.refresh();
    expect(tailFrom()).toEqual([FROM_HEAD]);
  });
});

describe('leaves that prove nothing keep the proven bound', () => {
  const { leaves } = pool(newHasher());
  const cases: [string, Parameters<typeof makeIndex>[0]][] = [
    ['another root on chain', { stateRootAt: async () => 5n }],
    ['the root read fails', { stateRootAt: async () => { throw new Error('header not found'); } }],
    ['a withheld last leaf', { leaves: leaves.slice(0, -1) }],
    ['a hole', { leaves: leaves.filter((_, i) => i !== 2) }],
    ['a value that is not a number', { leaves: leaves.map((l, i) => (i === 2 ? { ...l, leaf: 'x' } : l)) }],
    ['no leaves section', { leaves: undefined }],
    ['a leaf past the block they cover', { leavesThrough: ROW - 1n }],
    ['leaves the app does not hold', { loadLeaves: async () => { throw new Error('not a feed'); } }],
    ['nothing wired', { wired: false }],
  ];
  for (const [name, opts] of cases) {
    test(name, async () => {
      const { index, tailFrom } = makeIndex(opts);
      await index.refresh();
      expect(tailFrom()).toEqual([FROM_NEWEST_ROW]);
    });
  }
});

describe('leanImtRoot', () => {
  test('growing, shrinking and changed trees all match a rebuild from nothing', async () => {
    const hasher = newHasher();
    let leaves: string[] = [];
    let seed = 7;
    const random = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let round = 0; round < 300; round += 1) {
      const move = random(10);
      if (move < 7) leaves = [...leaves, ...Array.from({ length: 1 + random(9) }, () => pad(BigInt(random(1e9))))];
      else if (move < 9) leaves = leaves.slice(0, random(leaves.length + 1));
      else if (leaves.length > 0) { leaves = [...leaves]; leaves[random(leaves.length)] = pad(BigInt(random(1e9))); }
      expect(await leanImtRoot('p', leaves, hasher)).toBe(naiveRoot(leaves, hasher));
    }
  });

  test('one new leaf costs one path, not the tree', async () => {
    const hasher = newHasher();
    const leaves = Array.from({ length: 1000 }, (_, i) => pad(BigInt(i + 1)));
    await leanImtRoot('p', leaves, hasher);
    const before = hasher.hash.mock.calls.length;
    await leanImtRoot('p', [...leaves, pad(5000n)], hasher);
    expect(hasher.hash.mock.calls.length - before).toBeLessThanOrEqual(10);
  });

  test('two builds at once do not share a tree', async () => {
    const hasher = newHasher();
    const leaves = Array.from({ length: 1000 }, (_, i) => pad(BigInt(i + 1)));
    await leanImtRoot('p', leaves.slice(0, 100), hasher);
    // The clock jumps a second per read, so every slice pauses and the builds interleave.
    const real = Date.now;
    let now = 0;
    Date.now = () => (now += 1000);
    try {
      const sets = [leaves, leaves.slice(0, 700)];
      const roots = await Promise.all(sets.map((set) => leanImtRoot('p', set, hasher)));
      expect(roots).toEqual(sets.map((set) => naiveRoot(set, hasher)));
    } finally {
      Date.now = real;
    }
  });
});

describe('unexplainedLeaves and findLeaf', () => {
  test('complete rows leave nothing, and matching counts cost no hashing', async () => {
    const hasher = newHasher();
    const { rows, leaves } = pool(hasher);
    const parsed = parseStateLeaves({ leaves }) ?? [];
    const before = hasher.hash.mock.calls.length;
    expect(await unexplainedLeaves(rows, parsed, hasher, false)).toEqual([]);
    expect(hasher.hash.mock.calls.length).toBe(before);
    expect(await unexplainedLeaves(rows, parsed, hasher, true)).toEqual([]);
  });

  test('a repeated row counts once', async () => {
    const hasher = newHasher();
    const { rows, leaves } = pool(hasher);
    const parsed = parseStateLeaves({ leaves }) ?? [];
    const lost = await unexplainedLeaves({ ...rows, deposits: [rows.deposits[0], rows.deposits[0]], ragequits: [] }, parsed, hasher, false);
    expect(lost.length).toBe(1);
    expect(findLeaf(lost, NULLIFIER_LEAF_TAG, pad(7n), hasher)?.blockNumber).toBe(ROW);
  });
});

describe('leaf copies the build cannot trust to be there or in place', () => {
  test('leaves that never arrive hold a build for the bounded wait only', async () => {
    const waits: number[] = [];
    const real = globalThis.setTimeout;
    globalThis.setTimeout = ((run: () => void, ms?: number) => { waits.push(ms ?? 0); return real(run, 0); }) as typeof setTimeout;
    try {
      const { index, tailFrom } = makeIndex({ loadLeaves: () => new Promise(() => {}) });
      await index.refresh();
      expect(tailFrom()).toEqual([FROM_NEWEST_ROW]);
      expect(waits).toContain(NOTE_INDEX_HELD_LEAVES_WAIT_MS);
    } finally {
      globalThis.setTimeout = real;
    }
  });

  const lateLeaves = (through: bigint) => {
    let arrive = () => {};
    const gate = new Promise<void>((resolve) => { arrive = resolve; });
    const { leaves } = pool(newHasher());
    return { arrive, stateLeavesAfter: gate, loadLeaves: async () => { await gate; return { snapshotBlockNumber: String(through), leaves }; } };
  };
  const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

  test('a short scan starts before the leaves arrive, and lost rows are still found', async () => {
    const head = ROW + 50n * LOG_WINDOW;
    const { arrive, ...late } = lateLeaves(head);
    const { index, tailFrom, bounded } = makeIndex({ head, rows: { transacts: [] }, ...late });
    const build = index.refresh();
    await tick();
    expect(tailFrom()).toEqual([FROM_NEWEST_ROW]);
    arrive();
    await build;
    expect(index.isNullifierSpent(pad(4n))).toBe(true);
    expect(index.isNullifierSpent(pad(99n))).toBe(false);
    // Their blocks are read from the chain, which is what lets a spent note be retired.
    expect(bounded()).toEqual([ROW - 20n, ROW - 10n].map((b) => [hex(b), hex(b)]));
  });

  /** A lost transact far below the tail of a short scan, so that only a read of its own block can find it. */
  const lostBelowTail = () => {
    const newest = ROW + 5000n;
    const { rows, leaves } = pool(newHasher());
    const deposit = { outputCommitment: pad(8n), ...at(newest) };
    const leaf = newHasher().hash([COMMITMENT_LEAF_TAG, pad(8n), secondsAt(newest)]);
    return {
      head: newest,
      chainRows: true,
      chainTimes: new Map([ROW - 20n, newest].map((b) => [hex(b), secondsAt(b)])),
      rows: { deposits: [...rows.deposits, deposit], transacts: [rows.transacts[1]] },
      leaves: [...leaves, { leaf: BigInt(leaf).toString(), leafIndex: String(leaves.length), ...at(newest) }],
    };
  };
  const spend = { nullifiers: [pad(4n)], outputCommitments: [pad(2n), pad(3n)] };

  test('a lost row that arrives after the tail is merged, on every build', async () => {
    const lost = lostBelowTail();
    let gate = Promise.withResolvers<void>();
    const { index, tailFrom } = makeIndex({
      ...lost,
      loadLeaves: async () => { await gate.promise; return { snapshotBlockNumber: String(lost.head), leaves: lost.leaves }; },
    });
    for (const round of [1, 2]) {
      gate = Promise.withResolvers<void>();
      const build = index.refresh({ force: true });
      await tick();
      expect(tailFrom().length).toBe(round);
      gate.resolve();
      await build;
      expect(index.isNullifierSpent(pad(4n))).toBe(true);
      // The event itself: without it the note reads as spent but is never retired.
      expect(index.findTransacted(spend)).toMatchObject({ txHash: TX, timestamp: secondsAt(ROW - 20n), outputsMatch: true });
      expect(index.commitmentTimestamp(pad(2n))).toBe(secondsAt(ROW - 20n));
      expect(index.mintingTxHash(pad(2n))).toBe(TX);
    }
  });

  test('a lost row that arrives before the tail is merged once', async () => {
    const lost = lostBelowTail();
    const { index } = makeIndex(lost);
    await index.refresh();
    expect(index.findTransacted(spend)?.txHash).toBe(TX);
    const { transacts } = (index as unknown as { state: { transacts: { nullifierHashes: string[] }[] } }).state;
    expect(transacts.filter((t) => t.nullifierHashes.includes(pad(4n))).length).toBe(1);
  });

  test('a lost row that arrives after the build is still merged', async () => {
    const real = globalThis.setTimeout;
    globalThis.setTimeout = ((run: () => void, ms?: number) =>
      real(run, ms === NOTE_INDEX_HELD_LEAVES_WAIT_MS ? 0 : ms)) as typeof setTimeout;
    try {
      const lost = lostBelowTail();
      const gate = Promise.withResolvers<void>();
      const { index, fetchTimes } = makeIndex({
        ...lost,
        loadLeaves: async () => { await gate.promise; return { snapshotBlockNumber: String(lost.head), leaves: lost.leaves }; },
      });
      await index.refresh();
      expect(index.findTransacted(spend)).toBeNull();
      const before = fetchTimes.mock.calls.length;
      gate.resolve();
      await tick();
      expect(index.findTransacted(spend)?.txHash).toBe(TX);
      // The leaf check is over, so an ASP block time could not be checked any more.
      const late = fetchTimes.mock.calls.slice(before);
      expect(late.length).toBeGreaterThan(0);
      expect(late.every(([, chainOnly]) => chainOnly === true)).toBe(true);
    } finally {
      globalThis.setTimeout = real;
    }
  });

  test('a long scan waits for the leaves', async () => {
    const { arrive, ...late } = lateLeaves(HEAD);
    const { index, tailFrom } = makeIndex(late);
    const build = index.refresh();
    await tick();
    expect(tailFrom()).toEqual([]);
    arrive();
    await build;
    expect(tailFrom()).toEqual([FROM_HEAD]);
  });

  test('leaves that miss the wait of a long scan still show the lost rows', async () => {
    const real = globalThis.setTimeout;
    let shortened = false;
    globalThis.setTimeout = ((run: () => void, ms?: number) => {
      const first = ms === NOTE_INDEX_HELD_LEAVES_WAIT_MS && !shortened;
      shortened ||= first;
      return real(run, first ? 0 : ms);
    }) as typeof setTimeout;
    try {
      const { arrive, ...late } = lateLeaves(HEAD);
      const { index, tailFrom } = makeIndex({ rows: { transacts: [] }, ...late });
      const build = index.refresh();
      await tick();
      expect(tailFrom()).toEqual([FROM_NEWEST_ROW]);
      arrive();
      await build;
      expect(index.isNullifierSpent(pad(4n))).toBe(true);
    } finally {
      globalThis.setTimeout = real;
    }
  });

  test('leaves newer than the event copy are left out of the proof', async () => {
    const { leaves } = pool(newHasher());
    const newer = { leaf: '123', leafIndex: String(leaves.length), ...at(HEAD + 5n) };
    const { index, tailFrom } = makeIndex({ leaves: [...leaves, newer], leavesThrough: HEAD + 10n });
    await index.refresh();
    expect(tailFrom()).toEqual([FROM_HEAD]);
  });

  test('leaves that change at a proven block are proven again', async () => {
    const { leaves } = pool(newHasher());
    let held = leaves;
    const { index, tailFrom, stateRootAt } = makeIndex({
      loadLeaves: async () => ({ snapshotBlockNumber: String(HEAD), leaves: held }),
    });
    await index.refresh();
    held = leaves.map((l, i) => (i === 1 ? { ...l, leaf: '123' } : l));
    await index.refresh({ force: true });
    expect(stateRootAt.mock.calls.length).toBe(2);
    expect(tailFrom()).toEqual([FROM_HEAD, FROM_NEWEST_ROW]);
  });

  test('a list with a hole is no list', () => {
    const { leaves } = pool(newHasher());
    expect(parseStateLeaves({ leaves })?.length).toBe(leaves.length);
    expect(parseStateLeaves({ leaves: leaves.filter((_, i) => i !== 2) })).toBeNull();
  });

  test('a leaf placed above the event copy to hide it breaks the root there', async () => {
    const hasher = newHasher();
    const { leaves, root, rows } = pool(hasher);
    const moved = leaves.map((l, i) => (i === leaves.length - 1 ? { ...l, blockNumber: String(HEAD + 5n) } : l));
    const { index, tailFrom, stateRootAt } = makeIndex({
      leaves: moved, leavesThrough: HEAD + 10n, rows: { ...rows, ragequits: [] }, stateRootAt: async () => root,
    });
    await index.refresh();
    expect(stateRootAt.mock.calls).toEqual([[HEAD]]);
    expect(tailFrom()).toEqual([hex(ROW - 310n)]);
  });
});
