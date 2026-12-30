import type { Hash } from '@privacy-pools-v2/sdk';

/** The root as the SDK's MerkleService formats it. */
export async function computePublicMerkleRootHash(leaves: readonly Hash[]): Promise<Hash> {
  const { createHashService, createMerkleService } = await import('./sdk-runtime');
  const merkle = createMerkleService(await createHashService());
  return merkle.computeRoot([...leaves]);
}

export async function computePublicMerkleRoot(leaves: readonly Hash[]): Promise<bigint> {
  return BigInt(await computePublicMerkleRootHash(leaves));
}

export async function getVerifiedPoolAssociationSetLeaves(chainId: number) {
  const { createASPClient, createHashService, createMerkleService } = await import('./sdk-runtime');
  const hashService = await createHashService();
  const client = await createASPClient(chainId, createMerkleService(hashService));
  return client.getAssociationSetLeaves();
}
