import { describe, expect, test } from 'bun:test';
import { MerkleService, PoseidonHashService, type Hash } from '@privacy-pools-v2/sdk';
import { getPublicMerkleService } from '../association-set-verifier';
import { createSharedMerkleRoot, withSharedRoot } from '../shared-merkle-root';

const leaf = (n: number) => `0x${n.toString(16).padStart(64, '0')}` as Hash;

describe('shared merkle root', () => {
  test('one list is hashed once, however many passes ask', async () => {
    let hashed = 0;
    const root = createSharedMerkleRoot(async (leaves) => { hashed += 1; return leaves[0]!; });
    const list = [leaf(1), leaf(2)];
    expect(await Promise.all([root(list), root(list)])).toEqual([leaf(1), leaf(1)]);
    await root(list);
    expect(hashed).toBe(1);
  });

  test('a refreshed set is a new list and is hashed again', async () => {
    const root = createSharedMerkleRoot(async (leaves) => leaves[leaves.length - 1]!);
    expect(await root([leaf(1)])).toBe(leaf(1));
    expect(await root([leaf(1), leaf(2)])).toBe(leaf(2));
  });

  test('a failure is not remembered', async () => {
    let calls = 0;
    const root = createSharedMerkleRoot(async () => {
      calls += 1;
      if (calls === 1) throw new Error('worker stopped');
      return leaf(7);
    });
    const list = [leaf(1)];
    await expect(root(list)).rejects.toThrow('worker stopped');
    expect(await root(list)).toBe(leaf(7));
  });

  test('the wrapped service gives the SDK the same root and the same proofs', async () => {
    const merkle = new MerkleService({ hashService: await PoseidonHashService.create() });
    const shared = withSharedRoot(merkle, createSharedMerkleRoot(
      // What the association-set worker runs.
      async (leaves) => (await getPublicMerkleService()).computeRoot([...leaves]),
    ));
    const list = [3, 5, 8, 13, 21].map(leaf);
    const plain = await merkle.computeRoot(list);
    expect(await shared.computeRoot(list)).toBe(plain);
    expect(await shared.computeRoot([])).toBe(await merkle.computeRoot([]));
    const proof = await shared.generateMerkleProof(list, leaf(8));
    expect(proof).toEqual(await merkle.generateMerkleProof(list, leaf(8)));
  });
});
