// The app's wiring for services/v1-move/feed.ts, and the proving files. Every
// request goes through the egress policy (and anon-rpc when it is on).
import { createPublicClient, fallback, parseAbi, toHex, type Address } from 'viem';
import { getChainConfig } from '@/config/chains';
import {
  V1_ASP_URL, V1_BREVIS_URL, V1_CHAINS, V1_FILES_URL, V1_ONE_STEP_CHAIN_ID, V1_PROVING_FILES, v1PoolsOn, type V1BySymbol, type V1Chain, type V1Pool,
} from '@/config/v1-move';
import { getConfiguredNativeYieldDeployment, getConfiguredYieldDepositDeploymentForUnderlying } from '@/config/yield';
import { yieldDepositsPausedOnChain } from '@/config/yield-deposits-paused';
import { policedFetch } from '@/services/egress-fetch';
import { V1_LIST_SCOPE, type V1Party } from '@/services/egress-policy';
import { policedHttp } from '@/services/egress-transport';
import { resolveConfiguredEntrypoint } from '@/services/pool-entrypoint';
import { ENTRYPOINT_ASSETS_ABI, getMinimumDepositAmount, getVettingFeeBPS } from '@/services/entrypoint-assets';
import { createRangeWindow, sweepLogRange, type RangeWindow } from '@/services/rpc-log-chunking';
import { createV1Feed, joinV1Feeds, type V1Feed, type V1Feeds } from '@/services/v1-move/feed';
import { mergeLists, V1_EVENT_TOPICS, type RawLog } from '@/services/v1-move/history';
import { v1LogBudget, v1LogWindow } from '@/services/v1-move/log-window';
import { migratorDeployment } from '@/services/v1-move/migrator';
import type { V1ProvingFiles } from '@/services/v1-move/types';
import { V1MoveWorker } from '@/services/v1-move/worker-client';
import { PP_ROUTER_QUOTE_ABI } from '@/services/yield-deposit-for';

const POOL_ABI = parseAbi(['function currentRoot() view returns (uint256)']);
const ENTRYPOINT_ABI = parseAbi(['function latestRoot() view returns (uint256)']);

/** Where a v1 asset goes here: a yield pool through its router, or the ordinary pool. */
export type V1Route = { asset: Address; router: Address | null };

/** As configured for the pool's own chain. Undefined when this build has no way in. */
export function v1Route(pool: V1Pool): V1Route | undefined {
  if (pool.plain) return { asset: pool.asset, router: null };
  const deployment = pool.symbol === 'ETH'
    ? getConfiguredNativeYieldDeployment(pool.chainId)
    : getConfiguredYieldDepositDeploymentForUnderlying(pool.chainId, pool.asset);
  return deployment && { asset: deployment.ppUSDC as Address, router: deployment.ppRouter as Address };
}

/** Whether deposits of this asset are closed here for now. */
export const v1PoolPaused = (pool: V1Pool): boolean => !pool.plain && yieldDepositsPausedOnChain(pool.chainId);

let chains: readonly V1Chain[] | null = null;
/** The v1 chains this build has too, with a way in for each of their assets. */
export function v1MoveChains(): readonly V1Chain[] {
  chains ??= V1_CHAINS.filter(({ id }) => getChainConfig(id) !== undefined && v1PoolsOn(id).every((pool) => v1Route(pool) !== undefined));
  return chains;
}

/** False in a build or environment where there is nothing to move into. */
export const v1MoveAvailable = (): boolean => v1MoveChains().length > 0;

function createClients(chainId: number) {
  const config = getChainConfig(chainId);
  if (!config) throw new Error('Chain is not configured');
  const urls = config.rpcUrls ?? [config.rpcUrl];
  const transports = urls.map((url) => policedHttp(url, { timeout: 60_000 }));
  return {
    client: createPublicClient({ transport: fallback(transports) }),
    // One client and one window per endpoint for the logs. A client that falls over
    // on its own would hide "response too large" behind the next endpoint's error,
    // and that answer is what tells the sweep to ask for less.
    logClients: transports.map((transport, i): { client: ReturnType<typeof createPublicClient>; window: RangeWindow } => ({
      client: createPublicClient({ transport }),
      window: createRangeWindow(v1LogWindow(chainId, urls[i], config.logsMaxBlockRange, i === 0)),
    })),
  };
}

async function readList(party: V1Party, base: string, path: string, headers?: Record<string, string>): Promise<bigint[]> {
  const res = await policedFetch(party, base, `${base.replace(/\/+$/, '')}${path}`, { headers });
  if (!res.ok) throw new Error(`v1 approval list: ${res.status}`);
  const body = await res.json() as { aspLeaves?: string[]; err?: unknown };
  if (!Array.isArray(body.aspLeaves) || (body.err ?? null) !== null) throw new Error('v1 approval list: unexpected answer');
  return body.aspLeaves.map(BigInt);
}

let deployment: Promise<ReturnType<typeof migratorDeployment>> | null = null;
/** The one-transaction contract for this app's own mainnet vault. Its code loads only here. */
export function v1MigratorDeployment() {
  deployment ??= (async () => {
    const vault = getChainConfig(V1_ONE_STEP_CHAIN_ID)?.contracts?.poolAddress;
    if (!vault) throw new Error('Mainnet is not configured');
    const { V1_MIGRATOR_CREATION_CODE } = await import('@/services/v1-move/migrator-code');
    return migratorDeployment(vault as Address, V1_MIGRATOR_CREATION_CODE);
  })();
  deployment.catch(() => { deployment = null; });
  return deployment;
}

function createChainFeed({ id: chainId, entrypoint, brevis }: V1Chain): V1Feed {
  const pools = v1PoolsOn(chainId);
  const bySymbol = <T,>(values: readonly T[]) =>
    Object.fromEntries(pools.map((pool, i) => [pool.symbol, values[i]])) as V1BySymbol<T>;
  let clients: ReturnType<typeof createClients> | null = null;
  const chain = () => (clients ??= createClients(chainId));
  return createV1Feed({
    chainId,
    startBlock: pools.reduce((low, pool) => (pool.deploymentBlock < low ? pool.deploymentBlock : low), pools[0].deploymentBlock),
    head: () => chain().client.getBlockNumber({ cacheTime: 0 }),
    logs: async (from, to, rejected) => {
      let failure: unknown;
      const all = chain().logClients;
      for (let i = 0; i < all.length; i += 1) {
        const endpoint = all[(i + rejected) % all.length];
        try {
          const spend = v1LogBudget(from, to, endpoint.window.maxRange);
          return await sweepLogRange<RawLog>({
            from, to, window: endpoint.window,
            fetch: (start, end) => {
              spend();
              return endpoint.client.request({
                method: 'eth_getLogs',
                params: [{
                  address: pools.map((pool) => pool.pool), topics: [V1_EVENT_TOPICS], fromBlock: toHex(start), toBlock: toHex(end),
                }],
              }) as Promise<RawLog[]>;
            },
          });
        } catch (error) {
          failure = error;
        }
      }
      throw failure;
    },
    // Off the main thread: it hashes every leaf. This worker never gets a phrase.
    complete: async (trees) => {
      const worker = new V1MoveWorker();
      try { return await worker.call<'check'>({ type: 'check', trees }); } finally { worker.close(); }
    },
    roots: async (blockNumber) => {
      const { client: c } = chain();
      const [asp, ...state] = await Promise.all([
        c.readContract({ address: entrypoint, abi: ENTRYPOINT_ABI, functionName: 'latestRoot', blockNumber }),
        ...pools.map((pool) => c.readContract({ address: pool.pool, abi: POOL_ABI, functionName: 'currentRoot', blockNumber })),
      ]);
      return { asp, state: bySymbol(state) };
    },
    aspLeaves: async () => {
      const [own, theirs] = await Promise.all([
        readList('v1-asp', V1_ASP_URL, `/${chainId}/public/mt-leaves`, { 'x-pool-scope': V1_LIST_SCOPE }),
        brevis ? readList('v1-brevis', V1_BREVIS_URL, '/v1/asp/leaves') : null,
      ]);
      return theirs ? mergeLists(own, theirs) : own;
    },
    ...(chainId === V1_ONE_STEP_CHAIN_ID ? {
      migrator: async (blockNumber: bigint) => {
        const { address } = await v1MigratorDeployment();
        return { address, deployed: await chain().client.getCode({ address, blockNumber }) !== undefined };
      },
    } : {}),
    terms: async () => {
      const { client: c } = chain();
      const target = await resolveConfiguredEntrypoint(chainId);
      if (!target) throw new Error('No entrypoint');
      return bySymbol(await Promise.all(pools.map(async (pool) => {
        const route = v1Route(pool)!;
        const asset = await c.readContract({
          address: target as Address, abi: ENTRYPOINT_ASSETS_ABI, functionName: 'assets', args: [route.asset],
        });
        const vettingFeeBps = getVettingFeeBPS(asset);
        const least = getMinimumDepositAmount(asset);
        if (!route.router) return { minimum: least, vettingFeeBps };
        const [needed] = await c.readContract({
          address: route.router, abi: PP_ROUTER_QUOTE_ABI, functionName: 'quote', args: [least],
        });
        return { minimum: needed, vettingFeeBps };
      })));
    },
  });
}

/** What the router asks for `shares`, and the total with the vetting fee. */
export function quoteRouter(chainId: number, router: Address, shares: bigint): Promise<readonly [bigint, bigint]> {
  return createClients(chainId).client.readContract({ address: router, abi: PP_ROUTER_QUOTE_ABI, functionName: 'quote', args: [shares] });
}

let feeds: V1Feeds | null = null;
export function v1Feeds(): V1Feeds {
  feeds ??= joinV1Feeds(new Map(v1MoveChains().map((chain) => [chain.id, createChainFeed(chain)])));
  return feeds;
}

let files: Promise<V1ProvingFiles> | null = null;
/** The three public proving files, once per page. The worker checks their hashes. */
export function loadV1ProvingFiles(): Promise<V1ProvingFiles> {
  files ??= (async () => {
    const [wasm, vkey, zkey] = await Promise.all((['wasm', 'vkey', 'zkey'] as const).map(async (name) => {
      const res = await policedFetch('v1-files', V1_FILES_URL, `${V1_FILES_URL}${V1_PROVING_FILES[name].path}`);
      if (!res.ok) throw new Error(`v1 proving file: ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    }));
    return { wasm, vkey, zkey };
  })();
  files.catch(() => { files = null; });
  return files;
}
