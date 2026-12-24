import { createAllPoolRead } from '@/services/all-pool-asp-read';
import type { KeystoreRegistriesResponse } from '@/services/api-types';

export type KeystoreRegistries = KeystoreRegistriesResponse['registries'][number];

/** The chain and keystore's two registries from the all-keystores answer, or null to read them from their own routes. */
export type ReadKeystoreRegistries = (chainId: number, keystoreAddress?: string) => Promise<KeystoreRegistries | null>;

export function createKeystoreRegistriesRead(
  fetchAll: () => Promise<readonly KeystoreRegistries[]>,
  now?: () => number,
): ReadKeystoreRegistries {
  const readAll = createAllPoolRead(fetchAll, now);
  return async (chainId, keystoreAddress) => {
    if (!keystoreAddress) return null;
    const all = await readAll();
    if (!Array.isArray(all)) return null;
    const found = all.find((entry: KeystoreRegistries) => String(entry.chainId) === String(chainId)
      && String(entry.keystore).toLowerCase() === keystoreAddress.toLowerCase());
    return Array.isArray(found?.viewingKeys?.keys) && Array.isArray(found?.nullifyingKeyHashes?.entries) ? found : null;
  };
}

/**
 * One request for the viewing keys and nullifying-key hashes of every chain,
 * shared by the 14 feeds that read them at the same grid instants. Only the feed
 * grid passes it to the two caches (services/public-feeds.ts).
 */
export const readKeystoreRegistries = createKeystoreRegistriesRead(async () => {
  const { default: apiClient } = await import('@/services/api-client');
  return (await apiClient.getAllKeystoreRegistries()).registries;
});
