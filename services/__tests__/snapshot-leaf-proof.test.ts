import { describe, expect, mock, test } from 'bun:test';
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
  unexplainedLeaves,
} from '@/services/snapshot-leaf-proof';

const CHAIN = 4114;
const HEAD = 2_000_000n;
// The newest row is far below the advertised block: the quiet pool.
const ROW = 830_000n;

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
  head?: bigint;
  chainTimes?: Map<string, Hex>;
  loadLeaves?: () => Promise<unknown>;
} = {}) {
  const hasher = newHasher();
  const p = pool(hasher);
  const vault = {
    getStateLeaves: mock(async () => p.leaves.map((l) => pad(BigInt(l.leaf)))),
    getDepositedEvents: mock(async (_from?: Hex, _to?: Hex) => []),
    getTransactedEvents: mock(async () => []),
    getRagequitEvents: mock(async () => []),
  };
  const head = opts.head ?? HEAD;
  const index = new OnChainNoteIndex({
    chainId: CHAIN,
    poolVaultInteractor: vault as never,
    hashService: hasher as never,
    loadEventSnapshot: async () => ({ chainId: String(CHAIN), snapshotBlockNumber: String(head), ...p.rows, ...opts.rows }),
    leafProof: {
      loadLeaves: opts.loadLeaves ?? (async () => ({ snapshotBlockNumber: String(head), leaves: opts.leaves ?? p.leaves })),
    },
  });
  (index as unknown as { fetchBlockTimestamps: () => Promise<Map<string, Hex>> }).fetchBlockTimestamps =
    async () => opts.chainTimes ?? new Map();
  // The open-ended tail scans only; a bounded call is a heal proof.
  const tailFrom = () => vault.getDepositedEvents.mock.calls.filter((c) => c[1] === undefined).map((c) => c[0]);
  return { index, tailFrom };
}

const FROM_NEWEST_ROW = hex(ROW - 300n);

describe('a row the ASP lost', () => {
  const older = pool(newHasher()).rows;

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

  test("the chain's block time wins over the leaf row's", async () => {
    const hasher = newHasher();
    const wrong = pool(hasher).leaves.map((l) => (l.blockNumber === String(ROW) ? { ...l, blockTimestamp: iso(ROW + 7n) } : l));
    const { index } = makeIndex({ leaves: wrong, rows: { ragequits: [] }, chainTimes: new Map([[hex(ROW), secondsAt(ROW)]]) });
    await index.refresh();
    expect(index.isNullifierSpent(pad(7n))).toBe(true);
  });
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

  test('a list with a hole is no list', () => {
    const { leaves } = pool(newHasher());
    expect(parseStateLeaves({ leaves })?.length).toBe(leaves.length);
    expect(parseStateLeaves({ leaves: leaves.filter((_, i) => i !== 2) })).toBeNull();
  });
});
