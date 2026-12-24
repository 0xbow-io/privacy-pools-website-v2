import { createAllPoolRead } from '@/services/all-pool-asp-read';
import type { KeystoreRegistriesResponse } from '@/services/api-types';

export type KeystoreRegistries = KeystoreRegistriesResponse['registries'][number];

/** The longest the first answer holds back other ASP requests. */
export const REGISTRIES_HOLD_MS = 5_000;

/**
 * Passes `answer` through, and keeps the large ASP downloads (ASP_HELD_FROM_RANK) waiting for the
 * first one of the page load. Sign-in waits for this answer, and on a slow connection the event snapshots
 * would otherwise take most of the line. Every client sends the request and holds the same ones
 * behind it. A gateway without the route answers 404, which ends the hold.
 */
export function createFirstAnswerHold(holdUntil: (answer: Promise<unknown>, maxMs: number) => void) {
  let started = false;
  return <T>(answer: Promise<T>): Promise<T> => {
    if (!started) {
      started = true;
      holdUntil(answer, REGISTRIES_HOLD_MS);
    }
    return answer;
  };
}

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
let holdForFirstAnswer: ReturnType<typeof createFirstAnswerHold> | undefined;
export const readKeystoreRegistries = createKeystoreRegistriesRead(async () => {
  const [{ default: apiClient }, { aspPacer }] = await Promise.all([
    import('@/services/api-client'), import('@/services/egress-fetch'),
  ]);
  holdForFirstAnswer ??= createFirstAnswerHold(aspPacer.holdUntil);
  return (await holdForFirstAnswer(apiClient.getAllKeystoreRegistries())).registries;
});
