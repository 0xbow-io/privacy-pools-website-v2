/**
 * One request for every pool's answer, shared by the per-chain feeds that read
 * it. The grid fires each chain's feed at the same instant, so seven chains ask
 * within milliseconds and the first request answers them all. Pure module: bun
 * tests import it directly.
 */

export type PoolScoped = { chainId: string; entrypoint: string };

/** Reused this long after it lands: well inside one grid period, long enough to span one instant's chains. */
export const ALL_POOL_REUSE_MS = 15_000;

/** A gateway without the route answers 404; asked again only after this, so it costs one request an hour. */
export const ALL_POOL_UNSUPPORTED_MS = 60 * 60_000;

export function isNotFound(error: unknown): boolean {
  return (error as { statusCode?: unknown } | null)?.statusCode === 404;
}

/**
 * The shared read. Null when the request failed or the gateway lacks the route,
 * and the caller then asks for its own pool, as it did before the route existed.
 */
export function createAllPoolRead<T>(fetchAll: () => Promise<T>, now: () => number = Date.now) {
  let held: { at: number; value: T } | null = null;
  let inFlight: Promise<T | null> | null = null;
  let unsupportedUntil = 0;
  return function read(): Promise<T | null> {
    if (inFlight) return inFlight;
    if (held && now() - held.at < ALL_POOL_REUSE_MS) return Promise.resolve(held.value);
    if (now() < unsupportedUntil) return Promise.resolve(null);
    const flight: Promise<T | null> = fetchAll().then(
      (value) => {
        held = { at: now(), value };
        return value;
      },
      (error: unknown) => {
        if (isNotFound(error)) unsupportedUntil = now() + ALL_POOL_UNSUPPORTED_MS;
        return null;
      },
    ).finally(() => {
      if (inFlight === flight) inFlight = null;
    });
    inFlight = flight;
    return flight;
  };
}

/** The entries of one chain; none when the read failed, is not a list, or leaves the chain out. */
export function chainEntries<E extends { chainId: string }>(entries: readonly E[] | null, chainId: number): E[] {
  return Array.isArray(entries) ? entries.filter((e: E) => String(e.chainId) === String(chainId)) : [];
}

/** The entry for one pool. Entrypoints compare case-insensitively, chain ids as strings. */
export function findPool<E extends PoolScoped>(entries: readonly E[] | null, chainId: number, entrypoint: string): E | undefined {
  const ep = entrypoint.toLowerCase();
  if (!Array.isArray(entries)) return undefined;
  return entries.find((e: E) => String(e.chainId) === String(chainId) && String(e.entrypoint).toLowerCase() === ep);
}

/** One pool's root, or null when the answer has none for it, so the caller asks for that pool itself. */
export function findPoolRoot(entries: readonly (PoolScoped & { root?: unknown })[] | null, chainId: number, entrypoint: string): string | null {
  const root = findPool(entries, chainId, entrypoint)?.root;
  return root === undefined || root === null ? null : String(root);
}

export type PoolAssociationSet = PoolScoped & { root: string; leaves: string[] };

/**
 * Every pool's association set in one request, sent once per page load by every
 * client. Each pool takes its set from it once, for its first refresh. Later
 * refreshes ask for the roots, and for the leaves of a pool whose root moved. A
 * pool the answer leaves out, or a gateway without the route, makes its own
 * requests from the start. So does a pool that first refreshes more than
 * ALL_POOL_REUSE_MS after the answer, because a proof needs the latest root.
 */
export function createFirstAssociationSets(fetchAll: () => Promise<readonly PoolAssociationSet[]>, now: () => number = Date.now) {
  let answeredAt = 0;
  let sets: Promise<Map<string, PoolAssociationSet>> | null = null;
  const taken = new Map<string, string[]>();
  const keyOf = (chainId: number | string, entrypoint: string) => `${chainId}:${entrypoint.toLowerCase()}`;
  const start = () => (sets ??= fetchAll().then(
    (pools) => {
      answeredAt = now();
      return new Map(pools.map((pool) => [keyOf(pool.chainId, pool.entrypoint), pool]));
    },
    () => new Map<string, PoolAssociationSet>(),
  ));
  return {
    /** Sends the request if this page load has not. */
    start: () => { void start(); },
    /** The pool's root on its first call. Null afterwards, or when the answer lacks the pool. */
    async root(chainId: number, entrypoint: string): Promise<string | null> {
      const key = keyOf(chainId, entrypoint);
      // Leaves nobody took belong to an older root.
      taken.delete(key);
      const held = await start();
      const set = held.get(key);
      held.delete(key);
      if (!set || !Array.isArray(set.leaves) || now() - answeredAt >= ALL_POOL_REUSE_MS) return null;
      taken.set(key, set.leaves);
      return String(set.root);
    },
    /** The leaves under the root just answered, once. */
    leaves(chainId: number, entrypoint: string): string[] | null {
      const key = keyOf(chainId, entrypoint);
      const leaves = taken.get(key) ?? null;
      taken.delete(key);
      return leaves;
    },
  };
}
