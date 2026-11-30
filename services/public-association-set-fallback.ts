import type { Hash } from '@privacy-pools-v2/sdk';

export async function computePublicMerkleRoot(leaves: readonly Hash[]): Promise<bigint> {
  const { createHashService, createMerkleService } = await import('./sdk-runtime');
  const merkle = createMerkleService(await createHashService());
  return BigInt(await merkle.computeRoot([...leaves]));
}

export async function getVerifiedPoolAssociationSetLeaves(chainId: number) {
  const { createASPClient, createHashService, createMerkleService } = await import('./sdk-runtime');
  const hashService = await createHashService();
  const client = await createASPClient(chainId, createMerkleService(hashService));
  return client.getAssociationSetLeaves();
}
