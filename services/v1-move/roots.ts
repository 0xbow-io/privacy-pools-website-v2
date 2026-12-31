// Whether a copy of the pools' history is whole.
//
// A provider can answer a log request with events missing and no error. Shown as
// it is, that history would tell someone with money in v1 that they have none.
// Every deposit and withdrawal adds one leaf to its pool's tree, so the tree
// rebuilt from the copy has the pool's own root only when nothing is missing.
// (An exit adds no leaf. One missing here can only show a deposit already gone,
// which the pool then refuses.)
import { generateMerkleProof } from '@0xbow/privacy-pools-core-sdk';
import type { V1Trees } from '@/services/v1-move/types';

export function treesMatch(trees: V1Trees): boolean {
  return trees.every(({ leaves, root }) =>
    (leaves.length === 0 ? root === 0n : generateMerkleProof(leaves, leaves[0]).root === root));
}
