import { beforeEach, describe, expect, mock, test } from 'bun:test';

mock.module('react-native', () => ({
  Platform: { OS: 'web', select: (o: Record<string, unknown>) => o.web ?? o.default },
}));
mock.module('expo-secure-store', () => ({ getItem: () => null, setItem: () => undefined, deleteItemAsync: async () => undefined }));

const store = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
};

const { envScopedStorageKey } = await import('@/config/app-environment');
const { createFirstAnswerHold, createKeystoreRegistriesRead, REGISTRIES_HOLD_MS } = await import('@/services/keystore-registries-read');
const hashes = await import('@/services/nullifying-key-hash-cache');
const { syncViewingKeys, getCachedViewingKey } = await import('@/services/viewing-key-cache');

const KEYSTORE = '0x6D264acb9c3a7a3105c29470afe2f5f1ec203c73';
const ALICE = '0x00000000000000000000000000000000000a11ce';
const BOB = '0x0000000000000000000000000000000000000b0b';
const HASH = `0x${'11'.repeat(32)}`;
const KEY = `0x${'cd'.repeat(32)}`;
const CHAINS = [1, 10, 56, 8453, 42161, 4114, 4663];

const entry = (chainId: number) => ({
  chainId: String(chainId),
  keystore: KEYSTORE.toLowerCase(),
  viewingKeys: {
    keys: [
      { id: '41', account: ALICE, viewingKey: KEY, lastUpdatedBlock: '0x1' },
      { id: '42', account: BOB, viewingKey: null, lastUpdatedBlock: '0x2' },
    ],
    lastSyncedId: '42',
  },
  nullifyingKeyHashes: { entries: [{ id: '40', account: ALICE, nullifyingKeyHash: HASH, lastUpdatedBlock: '0x1' }], lastSyncedId: '40' },
});

/** The chain's own route, which these tests expect to stay unused unless they say otherwise. */
function ownRoute() {
  const urls: string[] = [];
  const send = (async (_party: string, _base: string, url: string) => {
    urls.push(url);
    return new Response(JSON.stringify({ entries: [], lastSyncedId: '50', hasMore: false }));
  }) as never;
  return { urls, send };
}

describe('every keystore registry in one request', () => {
  beforeEach(() => {
    store.clear();
    hashes.resetNullifyingKeyHashCacheForTests();
  });

  test('an entry without one of its registries sends the chain to its own routes', async () => {
    const { nullifyingKeyHashes: _, ...half } = entry(1);
    const read = createKeystoreRegistriesRead(async () => [half as never, entry(10)]);
    expect(await read(1, KEYSTORE)).toBeNull();
    expect(await read(10, KEYSTORE)).not.toBeNull();
  });

  test('the 14 pulls of one grid instant share one request', async () => {
    let requests = 0;
    const read = createKeystoreRegistriesRead(async () => { requests += 1; return CHAINS.map(entry); });
    const { urls, send } = ownRoute();
    const outcomes = await Promise.all(CHAINS.flatMap((id) => [
      syncViewingKeys(id, KEYSTORE, true, read),
      hashes.syncNullifyingKeyHashes(id, KEYSTORE, send, async () => undefined, read),
    ]));
    expect(outcomes.every((o) => o.ok)).toBe(true);
    expect(requests).toBe(1);
    expect(urls).toEqual([]);
    for (const id of CHAINS) {
      expect(getCachedViewingKey(id, ALICE, KEYSTORE) as string | null).toBe(KEY);
      expect(hashes.getCachedNullifyingKeyHash(id, ALICE, KEYSTORE)).toBe(HASH);
      expect(hashes.isAspHashRegistryFresh(id, KEYSTORE)).toBe(true);
    }
  });

  test('a key revoked since the saved copy is dropped', async () => {
    store.set(envScopedStorageKey(`ppv2_viewing_keys_v1_1_${KEYSTORE.toLowerCase()}`),
      JSON.stringify({ byAccount: { [BOB]: KEY }, lastSyncedId: '9', lastSyncedAt: 1 }));
    expect(getCachedViewingKey(1, BOB, KEYSTORE) as string | null).toBe(KEY);
    await syncViewingKeys(1, KEYSTORE, true, createKeystoreRegistriesRead(async () => [entry(1)]));
    expect(getCachedViewingKey(1, BOB, KEYSTORE)).toBeNull();
  });

  test('a chain the answer leaves out, another keystore, or a failed request uses the chain\'s own route', async () => {
    const reads = [
      createKeystoreRegistriesRead(async () => [entry(10)]),
      createKeystoreRegistriesRead(async () => [{ ...entry(1), keystore: '0xother' }]),
      createKeystoreRegistriesRead(async () => { throw Object.assign(new Error('404'), { statusCode: 404 }); }),
    ];
    for (const read of reads) {
      hashes.resetNullifyingKeyHashCacheForTests();
      store.clear();
      const { urls, send } = ownRoute();
      const outcome = await hashes.syncNullifyingKeyHashes(1, KEYSTORE, send, async () => undefined, read);
      expect(outcome).toMatchObject({ ok: true, lastSyncedId: '50' });
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain('/1/public/nullifying-key-hashes?sinceId=0');
    }
  });
});

test('only the first answer of a page load holds other requests, and a failure passes through', async () => {
  const held: [Promise<unknown>, number][] = [];
  const first = createFirstAnswerHold((answer, maxMs) => { held.push([answer, maxMs]); });
  const failing = Promise.reject(new Error('404'));
  await expect(first(failing)).rejects.toThrow('404');
  expect(await first(Promise.resolve(7))).toBe(7);
  expect(held).toEqual([[failing, REGISTRIES_HOLD_MS]]);
});
