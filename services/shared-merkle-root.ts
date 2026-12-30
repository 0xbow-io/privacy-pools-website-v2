import type { Hash, IMerkleService } from '@privacy-pools-v2/sdk';
import { computePublicMerkleRootHash } from '@/services/public-association-set';

type ComputeRoot = (leaves: readonly Hash[]) => Promise<Hash>;

/**
 * The Merkle root of a public leaf list, computed once per list.
 *
 * Every discovery pass and every spend checks the association set against its
 * on-chain root, and hashing Ethereum's set froze the page for about 0.6 s each
 * time. The leaf cache hands out the same array until the set changes, so the
 * array itself is the key: a new set is a new array and is hashed again. The
 * caller still compares the result with the root it reads from the chain.
 */
export function createSharedMerkleRoot(compute: ComputeRoot): ComputeRoot {
  const roots = new WeakMap<readonly Hash[], Promise<Hash>>();
  return (leaves) => {
    const known = roots.get(leaves);
    if (known) return known;
    const root = compute(leaves);
    roots.set(leaves, root);
    // A failed attempt is not kept, so the next reader tries again.
    root.catch(() => { if (roots.get(leaves) === root) roots.delete(leaves); });
    return root;
  };
}

export const sharedMerkleRoot = createSharedMerkleRoot(computePublicMerkleRootHash);

/** `merkle` with its root taken from the shared one. Proofs are built as before. */
export function withSharedRoot(merkle: IMerkleService, root: ComputeRoot = sharedMerkleRoot): IMerkleService {
  return Object.create(merkle, { computeRoot: { value: (leaves: Hash[]) => root(leaves) } }) as IMerkleService;
}
