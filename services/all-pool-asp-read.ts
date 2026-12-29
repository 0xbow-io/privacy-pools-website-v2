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
