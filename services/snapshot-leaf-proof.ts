/**
 * Whether the ASP's event rows are complete, decided from the PoolVault state
 * tree instead of from anything the ASP says about itself. PURE module (no SDK
 * / react-native imports, bun-testable).
 *
 * PoolVault inserts one leaf per deposit, one per output and per nullifier of a
 * transact, and one per ragequit: Poseidon(tag, value, block.timestamp). The app
 * already holds every leaf (services/snapshot-source.ts), so two local checks
 * settle it:
 *
 * 1. proveLeaves: the held leaves rebuild the root the chain holds at the block
 *    they cover through. The leaf list is then complete and genuine.
 * 2. unexplainedLeaves: hash every held row and remove its leaves from the list.
 *    What is left belongs to a row the ASP lost, changed or withheld.
 *
 * A left-over leaf still answers the one question that matters. Its preimage is
 * the nullifier or commitment a client asks about, so hashing that value again
 * (findLeaf) says whether it is the one, without a request. That is why a missing
 * row needs no rescan: the note index (services/onchain-note-index.ts) reads the
 * spend from the leaf.
 *
 * The one chain read is the pool-wide root at a block every client shares; it
 * names no note.
 */
import type { Hex } from '@/services/sdk-types';

/** Must match `Constants.COMMITMENT_LEAF_TAG` in PoolVault. */
export const COMMITMENT_LEAF_TAG: Hex = '0x086205d9d9e32ce53fc309585685ddb629e878ddd2dd04f575089c3a421342d9';
/** Must match `Constants.NULLIFIER_LEAF_TAG` in PoolVault. */
export const NULLIFIER_LEAF_TAG: Hex = '0x0345f8523330820ba63c70407f3bfd09321587cae07bd4f7d37d5049f9c51b17';

type Hasher = { hash: (inputs: Hex[]) => Hex };

export type StateLeaf = { leaf: string; blockNumber: bigint; timestamp: Hex };

export type LeafRows = {
  deposits?: readonly { outputCommitment: string; blockTimestamp: string }[];
  transacts?: readonly { outputCommitments?: readonly string[]; nullifierHashes?: readonly string[]; blockTimestamp: string }[];
  ragequits?: readonly { nullifierHash: string; blockTimestamp: string }[];
};

/** The chain read behind proveLeaves. */
export type PoolRootReader = {
  /** PoolVault.roots(PoolVault.currentRootIndex()) at `blockNumber`. */
  stateRootAt: (blockNumber: bigint) => Promise<bigint>;
};

const word = (value: string | bigint): Hex => `0x${BigInt(value).toString(16).padStart(64, '0')}` as Hex;

function seconds(iso: string): Hex | null {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : (`0x${Math.floor(ms / 1000).toString(16)}` as Hex);
}

/** A new task, by message: browsers hold timers in a hidden tab to one a second or less. */
function nextTask(): Promise<void> {
  if (typeof MessageChannel === 'undefined') return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); resolve(); };
    port2.postMessage(null);
  });
}

/** Lets the page paint between slices: Ethereum's first pass is about 10,000 hashes. */
function slicer(budgetMs = 12): () => Promise<void> | undefined {
  let started = Date.now();
  return () => {
    if (Date.now() - started < budgetMs) return undefined;
    return nextTask().then(() => { started = Date.now(); });
  };
}

/** The held `leaves` section in tree order, or null when it is absent, malformed or has a hole. */
export function parseStateLeaves(raw: unknown): StateLeaf[] | null {
  const rows = (raw as { leaves?: unknown } | null | undefined)?.leaves;
  if (!Array.isArray(rows)) return null;
  const out: StateLeaf[] = [];
  try {
    for (const row of rows as Record<string, string>[]) {
      const timestamp = seconds(row.blockTimestamp);
      const index = Number(row.leafIndex);
      if (timestamp === null || !Number.isSafeInteger(index) || index < 0) return null;
      out[index] = { leaf: word(row.leaf), blockNumber: BigInt(row.blockNumber), timestamp };
    }
  } catch {
    return null;
  }
  // Object.keys skips holes, so a missing index shows as a short count.
  return Object.keys(out).length === out.length ? out : null;
}

/**
 * Work kept per hasher, so a rebuild (one every 30 s) hashes only what is new:
 * leaves by preimage, and each pool's tree levels. Held in memory only, because
 * findLeaf adds the notes it is asked about. The size follows the pool, not the
 * length of the session.
 */
type Kept = { leaves: Map<string, string>; trees: Map<string, string[][]> };
const keptByHasher = new WeakMap<Hasher, Kept>();
function kept(hasher: Hasher): Kept {
  let held = keptByHasher.get(hasher);
  if (!held) keptByHasher.set(hasher, held = { leaves: new Map(), trees: new Map() });
  return held;
}

export function stateLeafHash(hasher: Hasher, tag: Hex, value: string, timestamp: Hex): string {
  const { leaves } = kept(hasher);
  const id = `${tag}:${value}:${timestamp}`;
  let leaf = leaves.get(id);
  if (leaf === undefined) {
    leaf = word(hasher.hash([tag, word(value), timestamp]));
    leaves.set(id, leaf);
  }
  return leaf;
}

/** LeanIMT root of `leaves` (a node without a right sibling moves up unhashed), or null when empty. */
export async function leanImtRoot(poolKey: string, leaves: readonly string[], hasher: Hasher): Promise<string | null> {
  const pause = slicer();
  const { trees } = kept(hasher);
  const held = trees.get(poolKey) ?? [];
  const levels: string[][] = [[...leaves]];
  let from = 0;
  while (from < leaves.length && held[0]?.[from] === leaves[from]) from += 1;
  if (from === leaves.length && from === held[0]?.length) return held[held.length - 1][0] ?? null;
  for (let depth = 0; levels[depth].length > 1; depth += 1) {
    const below = levels[depth];
    // Every parent left of the first changed node still has both its children.
    const next = (held[depth + 1] ?? []).slice(0, Math.floor(from / 2));
    from = next.length;
    for (let i = from; i < Math.ceil(below.length / 2); i += 1) {
      const right = below[2 * i + 1];
      next.push(right === undefined ? below[2 * i] : word(hasher.hash([below[2 * i] as Hex, right as Hex])));
      await pause();
    }
    levels.push(next);
  }
  trees.set(poolKey, levels);
  return levels[levels.length - 1][0] ?? null;
}

/** Roots already matched on chain, so a block is read once a session. */
const proven = new Set<string>();

export type LeafProof = { proven: true } | { proven: false; reason: string };

/**
 * Whether `leaves` rebuild the root the chain holds at `through`. Pass exactly
 * the leaves placed at or below `through`: the root then vouches for that cut
 * as well as for the leaves. Never throws.
 */
export async function proveLeaves(params: {
  chainId: number;
  poolAddress: string;
  leaves: readonly StateLeaf[];
  through: bigint;
  hasher: Hasher;
  reader: PoolRootReader;
}): Promise<LeafProof> {
  try {
    const poolKey = `${params.chainId}:${params.poolAddress.toLowerCase()}`;
    const root = await leanImtRoot(poolKey, params.leaves.map((l) => l.leaf), params.hasher);
    const memo = `${poolKey}:${params.through}:${root}`;
    if (proven.has(memo)) return { proven: true };
    // The on-chain root buffer holds 0 before the first insert.
    if (BigInt(root ?? 0) !== await params.reader.stateRootAt(params.through)) {
      return { proven: false, reason: `leaves do not rebuild the chain's root at ${params.through}` };
    }
    proven.add(memo);
    return { proven: true };
  } catch (error) {
    return { proven: false, reason: `leaf proof failed: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/**
 * The leaves no held row accounts for. Rows and leaves are paired by block time,
 * the only part of a block a leaf commits to.
 *
 * `exact` hashes every row, so a changed row is caught too. Otherwise a block
 * time with as many leaves as rows is taken as whole, which costs no hashing and
 * still catches every row the ASP lost.
 */
export async function unexplainedLeaves(
  rows: LeafRows,
  leaves: readonly StateLeaf[],
  hasher: Hasher,
  exact: boolean,
): Promise<StateLeaf[]> {
  const pause = slicer();
  const values = new Map<Hex, Set<string>>();
  const add = (iso: string, tag: Hex, value: string) => {
    const at = seconds(iso);
    if (at === null) return;
    const id = `${tag}:${word(value)}`;
    const held = values.get(at);
    if (held) held.add(id);
    else values.set(at, new Set([id]));
  };
  for (const d of rows.deposits ?? []) add(d.blockTimestamp, COMMITMENT_LEAF_TAG, d.outputCommitment);
  for (const t of rows.transacts ?? []) {
    for (const c of t.outputCommitments ?? []) add(t.blockTimestamp, COMMITMENT_LEAF_TAG, c);
    for (const n of t.nullifierHashes ?? []) add(t.blockTimestamp, NULLIFIER_LEAF_TAG, n);
  }
  for (const r of rows.ragequits ?? []) add(r.blockTimestamp, NULLIFIER_LEAF_TAG, r.nullifierHash);

  const byTime = new Map<Hex, StateLeaf[]>();
  for (const leaf of leaves) {
    const held = byTime.get(leaf.timestamp);
    if (held) held.push(leaf);
    else byTime.set(leaf.timestamp, [leaf]);
  }
  const out: StateLeaf[] = [];
  for (const [at, inserted] of byTime) {
    const held = values.get(at) ?? new Set<string>();
    if (!exact && held.size === inserted.length) continue;
    const explained = new Set<string>();
    for (const id of held) {
      const [tag, value] = id.split(':') as [Hex, string];
      explained.add(stateLeafHash(hasher, tag, value, at));
      await pause();
    }
    out.push(...inserted.filter((l) => !explained.has(l.leaf)));
  }
  return out;
}

/** The leaf among `leaves` that `value` produced under `tag`, or null. Local hashing only. */
export function findLeaf(leaves: readonly StateLeaf[], tag: Hex, value: string, hasher: Hasher): StateLeaf | null {
  return leaves.find((leaf) => stateLeafHash(hasher, tag, value, leaf.timestamp) === leaf.leaf) ?? null;
}

/** Tests only. */
export function resetLeafProofMemo(): void {
  proven.clear();
}
