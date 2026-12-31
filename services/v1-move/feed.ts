// The public v1 data the move screen needs, read on its own clock.
//
// It starts when the screen opens and repeats at a fixed interval until the
// screen closes. Every chain is read, for every visitor, whatever they hold.
// Nothing here takes an argument from the user, so a request can never say which
// deposit, pool, chain or phrase they are looking at, and pressing a button never
// causes one: the screen works from the latest copy.
import { alignLogScanStart } from '@/services/log-scan-alignment';
import { appendLogs, emptyHistory, type RawLog } from '@/services/v1-move/history';
import type { V1MigratorState } from '@/services/v1-move/migrator';
import type { V1PoolHistory, V1Trees } from '@/services/v1-move/types';
import type { V1BySymbol } from '@/config/v1-move';

export const V1_FEED_INTERVAL_MS = 24_000;

/** `minimum` is in the asset itself. */
export type V1DepositTerms = { minimum: bigint; vettingFeeBps: bigint };

/** One chain's copy. The records hold the pools of that chain only. */
export type V1PublicState = {
  pools: V1PoolHistory[];
  /** The last block `pools` covers. */
  block: bigint;
  stateRoots: V1BySymbol<bigint>;
  aspRoot: bigint;
  aspLeaves: bigint[];
  /** When this copy was read. */
  readAt: number;
  /** What this app's own pools ask of a deposit now. Null when unread. */
  terms: V1BySymbol<V1DepositTerms> | null;
  /** The one-transaction contract, and whether it is on chain. Null when unread, and on a chain without it. */
  migrator: V1MigratorState | null;
};

export type V1FeedDeps = {
  chainId: number;
  head: () => Promise<bigint>;
  /**
   * Every v1 pool's events in the inclusive range, never filtered further.
   * `rejected` counts the copies found incomplete so far, so the next one can
   * be asked of another endpoint.
   */
  logs: (from: bigint, to: bigint, rejected: number) => Promise<RawLog[]>;
  /** Whether every pool's leaves rebuild the root the pool has at the same block. */
  complete: (trees: V1Trees) => Promise<boolean>;
  /** All pools' roots and the approval root, as of `block`. */
  roots: (block: bigint) => Promise<{ state: V1BySymbol<bigint>; asp: bigint }>;
  aspLeaves: () => Promise<bigint[]>;
  terms: () => Promise<V1BySymbol<V1DepositTerms>>;
  /** Only where one transaction is offered. */
  migrator?: (block: bigint) => Promise<V1MigratorState>;
  startBlock: bigint;
  setTimer?: (run: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
};

export type V1FeedView = { data: V1PublicState | null; failed: boolean };

export type V1Feed = {
  start: () => () => void;
  snapshot: () => V1FeedView;
  subscribe: (listener: () => void) => () => void;
  /** The next state read after this call. Causes no request. */
  next: () => Promise<V1PublicState>;
  /** The approval list did not match the chain: read it again on the next tick. */
  distrustList: () => void;
};

export function createV1Feed(deps: V1FeedDeps): V1Feed {
  const setTimer = deps.setTimer ?? ((run, ms) => setTimeout(run, ms));
  const clearTimer = deps.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const listeners = new Set<() => void>();
  let state: V1FeedView = { data: null, failed: false };
  let waiters: ((data: V1PublicState) => void)[] = [];
  let users = 0;
  let timer: unknown = null;
  let running = false;
  let staleList = false;
  /** Copies thrown away because they did not rebuild the pools' roots. */
  let rejected = 0;
  /** The last copy was one of them, so the next is read from the start. */
  let startOver = false;
  /** It cannot be undone, so one good answer outlives a failed or late one. */
  let deployed = false;

  function publish(next: typeof state) {
    state = next;
    for (const listener of listeners) listener();
  }

  async function read(): Promise<V1PublicState> {
    const previous = state.data;
    const block = await deps.head();
    if (previous && block <= previous.block) return state.data!;
    const base = startOver ? null : previous;
    // On a shared grid, so the range is not this browser's own progress.
    const from = base ? alignLogScanStart(base.block + 1n, deps.startBlock) : deps.startBlock;
    const logs = await deps.logs(from, block, rejected);
    const fresh = base ? logs.filter((log) => BigInt(log.blockNumber) > base.block) : logs;
    const [roots, terms, migrator] = await Promise.all([
      deps.roots(block), deps.terms().catch(() => previous?.terms ?? null), deps.migrator?.(block).catch(() => null) ?? null,
    ]);
    const pools = appendLogs(base?.pools ?? emptyHistory(deps.chainId), fresh);
    // Roots and logs are of the same block, so a difference is a missing event,
    // and one missing in the middle would stay missing in every later copy.
    // Checked again only when either side changed: it hashes every leaf.
    const unchanged = base !== null && fresh.length === 0
      && pools.every(({ symbol }) => base.stateRoots[symbol] === roots.state[symbol]);
    if (!unchanged && !await deps.complete(pools.map((pool) => ({ leaves: pool.leaves, root: roots.state[pool.symbol]! })))) {
      rejected += 1;
      startOver = true;
      throw new Error('v1 history is incomplete');
    }
    startOver = false;
    const keepList = previous !== null && !staleList && previous.aspRoot === roots.asp;
    const aspLeaves = keepList ? previous.aspLeaves : await deps.aspLeaves();
    staleList = false;
    deployed ||= migrator?.deployed === true;
    return {
      pools, block, stateRoots: roots.state, aspRoot: roots.asp, aspLeaves, terms, readAt: Date.now(),
      migrator: deployed ? { ...(migrator ?? state.data!.migrator!), deployed } : migrator,
    };
  }

  async function tick() {
    if (running) return;
    running = true;
    try {
      const data = await read();
      publish({ data, failed: false });
      const ready = waiters;
      waiters = [];
      for (const resolve of ready) resolve(data);
    } catch {
      publish({ data: state.data, failed: true });
    } finally {
      running = false;
      if (users > 0) timer = setTimer(() => { void tick(); }, V1_FEED_INTERVAL_MS);
    }
  }

  return {
    start() {
      users += 1;
      if (users === 1) {
        if (timer !== null) clearTimer(timer);
        timer = null;
        void tick();
      }
      let stopped = false;
      return () => {
        if (stopped) return;
        stopped = true;
        users -= 1;
        if (users === 0 && timer !== null) { clearTimer(timer); timer = null; }
      };
    },
    snapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    next: () => new Promise((resolve) => { waiters.push(resolve); }),
    distrustList: () => { staleList = true; },
  };
}

export type V1Feeds = {
  start: () => () => void;
  /** By chain id. The same object until a chain was read again. */
  snapshot: () => Readonly<Record<number, V1FeedView>>;
  subscribe: (listener: () => void) => () => void;
  /** The next copy of one chain read after this call. Causes no request. */
  next: (chainId: number) => Promise<V1PublicState>;
  /**
   * A list did not match its chain. Every chain's is read again on its next tick:
   * reading one alone would say which chain the deposit being moved is on.
   */
  distrustLists: () => void;
};

/** All chains as one: started and stopped together, each failing on its own. */
export function joinV1Feeds(feeds: ReadonlyMap<number, V1Feed>): V1Feeds {
  const listeners = new Set<() => void>();
  const read = () => Object.fromEntries([...feeds].map(([chainId, feed]) => [chainId, feed.snapshot()]));
  let views = read();
  for (const feed of feeds.values()) {
    feed.subscribe(() => {
      views = read();
      for (const listener of listeners) listener();
    });
  }
  return {
    start() {
      const stops = [...feeds.values()].map((feed) => feed.start());
      return () => { for (const stop of stops) stop(); };
    },
    snapshot: () => views,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    next: (chainId) => feeds.get(chainId)?.next() ?? Promise.reject(new Error('Unknown v1 chain')),
    distrustLists: () => { for (const feed of feeds.values()) feed.distrustList(); },
  };
}
