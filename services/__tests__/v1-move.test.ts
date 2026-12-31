import { afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { generateMerkleProof } from '@0xbow/privacy-pools-core-sdk';
import { encodeAbiParameters, encodeEventTopics, encodeFunctionData, parseAbi, keccak256, zeroAddress, type Hex } from 'viem';
import {
  MOVE_FROM_V1_ENABLED, V1_ASP_URL, V1_BREVIS_URL, V1_CHAINS, V1_FILES_URL, V1_MIGRATOR, V1_POOLS, V1_PROVING_FILES, V1_RELAYER_URL, v1PoolOf, v1PoolsOn,
} from '@/config/v1-move';
import { checkEgress, setEgressMode, V1_LIST_SCOPE, V1_ROUTES } from '@/services/egress-policy';
import { createV1Feed, joinV1Feeds, V1_FEED_INTERVAL_MS, type V1FeedDeps } from '@/services/v1-move/feed';
import { appendLogs, emptyHistory, mergeLists, V1_EVENT_TOPICS, withdrawalOf, type RawLog } from '@/services/v1-move/history';
import { v1LogBudget, v1LogWindow } from '@/services/v1-move/log-window';
import {
  CREATE2_FACTORY, migratorDeployment, V1_MIGRATOR_SALT,
} from '@/services/v1-move/migrator';
import { V1_MIGRATOR_BUILD, V1_MIGRATOR_CREATION_CODE } from '@/services/v1-move/migrator-code';
import {
  checkOneStepFee, maxOneStepFee, OneStepUnavailable, oneStepWithdrawal, quoteOneStep, readMigrationData, readOneStepQuote, sendOneStep, toCalldataProof,
} from '@/services/v1-move/one-step';
import { keepOneStepNote } from '@/services/v1-move/one-step-note';
import { migrateCallData, OwnMoveNotSent, ownMoveQuote, sendOwnMove, type OwnMoveDeps } from '@/services/v1-move/own-send';
import { decodePendingMoves, encodePendingMoves, isUnderWay, oneTimeShare, PENDING_MOVE_LIMIT_MS, type PendingMove } from '@/services/v1-move/pending';
import { moveSteps, type MoveProgress } from '@/services/v1-move/steps';
import { quoteV1Withdrawal, readV1Quote, sendV1Withdrawal, V1RelayerError, type V1Quote } from '@/services/v1-move/relayer';
import { treesMatch } from '@/services/v1-move/roots';
import { PP_ROUTER_DEPOSIT_ABI, PP_ROUTER_DEPOSIT_NATIVE_ABI } from '@/services/yield-native-deposit';

const ABI = parseAbi([
  'event Deposited(address indexed _depositor, uint256 _commitment, uint256 _label, uint256 _value, uint256 _precommitmentHash)',
  'event Withdrawn(address indexed _processooor, uint256 _value, uint256 _spentNullifier, uint256 _newCommitment)',
  'event Ragequit(address indexed _ragequitter, uint256 _commitment, uint256 _label, uint256 _value)',
]);
const WHO = '0x1111111111111111111111111111111111111111' as const;
const OTHER = '0x2222222222222222222222222222222222222222' as const;
const ETH = V1_POOLS[0];

function log(eventName: 'Deposited' | 'Withdrawn' | 'Ragequit', values: bigint[], block: bigint, index = 0, pool = ETH.pool): RawLog {
  return {
    address: pool,
    topics: [encodeEventTopics({ abi: ABI, eventName })[0]!, `0x${WHO.slice(2).padStart(64, '0')}`],
    data: encodeAbiParameters(values.map(() => ({ type: 'uint256' as const })), values),
    blockNumber: `0x${block.toString(16)}`, logIndex: `0x${index.toString(16)}`, transactionHash: `0x${'ab'.repeat(32)}`,
  };
}

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
beforeAll(() => setEgressMode('enforce'));

test('the feature is off unless the build turns it on', () => {
  expect(process.env.EXPO_PUBLIC_MOVE_FROM_V1).toBeUndefined();
  expect(MOVE_FROM_V1_ENABLED).toBe(true);
});

describe('v1 history', () => {
  test('leaves follow block and log order, and an exit adds none', () => {
    const usdc = V1_POOLS.find((p) => p.symbol === 'USDC')!;
    const pools = appendLogs(emptyHistory(1), [
      log('Withdrawn', [5n, 77n, 12n], 9n, 4),
      log('Deposited', [10n, 1n, 100n, 3n], 9n, 2),
      log('Ragequit', [10n, 1n, 100n], 10n),
      log('Deposited', [11n, 2n, 50n, 4n], 8n, 9),
      log('Deposited', [99n, 5n, 7n, 6n], 8n, 1, usdc.pool),
    ]);
    const eth = pools.find((p) => p.symbol === 'ETH')!;
    expect(eth.leaves).toEqual([11n, 10n, 12n]);
    expect(eth.deposits[1]).toMatchObject({ commitment: 10n, label: 1n, value: 100n, precommitment: 3n, logIndex: 2 });
    expect(eth.withdrawals[0]).toMatchObject({ withdrawn: 5n, spentNullifier: 77n, newCommitment: 12n });
    expect(eth.ragequits).toHaveLength(1);
    expect(pools.find((p) => p.symbol === 'USDC')!.leaves).toEqual([99n]);
  });

  test('one address is a pool on three chains, and each keeps its own events and its own asset', () => {
    const shared = '0x4626A182030D9e98b13f690FFF3C443191a918ff';
    expect(V1_POOLS.filter((p) => p.pool === shared).map((p) => [p.chainId, p.symbol])).toEqual([[42161, 'ETH'], [10, 'ETH'], [56, 'BNB']]);
    for (const [chainId, symbol] of [[42161, 'ETH'], [10, 'ETH'], [56, 'BNB']] as const) {
      const pools = appendLogs(emptyHistory(chainId), [log('Deposited', [10n, 1n, 100n, 3n], 9n, 0, shared)]);
      expect(pools.map((p) => [p.chainId, p.symbol, p.leaves.length])).toEqual([[chainId, symbol, 1], [chainId, chainId === 56 ? 'USDT' : 'USDC', 0]]);
    }
  });

  test('two approval lists become one in ascending order, each label once', () => {
    expect(mergeLists([5n, 1n, 9n], [7n, 5n])).toEqual([1n, 5n, 7n, 9n]);
  });
});

describe('v1 chains', () => {
  test('every pool has its own scope and a chain, and every chain has pools', () => {
    expect(new Set(V1_POOLS.map((p) => p.scope)).size).toBe(V1_POOLS.length);
    expect([...new Set(V1_POOLS.map((p) => p.chainId))].sort()).toEqual(V1_CHAINS.map((c) => c.id).sort());
  });

  test('USDT has 18 decimals on BNB Chain and 6 on Ethereum', () => {
    expect(v1PoolOf({ chainId: 56, symbol: 'USDT' }).decimals).toBe(18);
    expect(v1PoolOf({ chainId: 1, symbol: 'USDT' }).decimals).toBe(6);
    expect(() => v1PoolOf({ chainId: 10, symbol: 'USDT' })).toThrow();
  });

  test('an endpoint is asked for as much as it takes, and one that takes too little is not tried', () => {
    const alchemy = 'https://arb-mainnet.g.alchemy.com/v2/x';
    expect(v1LogWindow(1, alchemy, 2_000_000n, true)).toBe(500_000n);
    expect(v1LogWindow(42161, alchemy, 2_000_000n, true)).toBe(50_000_000n);
    expect(v1LogWindow(42161, 'https://arb1.arbitrum.io/rpc', 2_000_000n, false)).toBe(10_000_000n);
    expect(v1LogWindow(56, 'https://rpc.example', 1000n, true)).toBe(1000n);
    expect(v1LogWindow(56, 'https://rpc.example', 2_000_000n, false)).toBeUndefined();
    expect(() => v1LogBudget(69_568_985n, 141_533_424n, 1000n)).toThrow();
    const spend = v1LogBudget(0n, 100n, 100n);
    for (let i = 0; i < 500; i += 1) spend();
    expect(spend).toThrow();
  });
});

function fakeFeed(over: Partial<V1FeedDeps> = {}) {
  const calls: string[] = [];
  let run: (() => void) | null = null;
  let head = 100_000n;
  let aspRoot = 1n;
  const deps: V1FeedDeps = {
    chainId: 1,
    startBlock: 50_000n,
    head: async () => head,
    complete: async () => true,
    logs: async (from, to) => {
      calls.push(`logs ${from}-${to}`);
      return [log('Deposited', [1n, 1n, 1n, 1n], 60_000n), log('Deposited', [2n, 2n, 2n, 2n], 100_003n)]
        .filter((l) => BigInt(l.blockNumber) >= from && BigInt(l.blockNumber) <= to);
    },
    roots: async () => { calls.push('roots'); return { asp: aspRoot, state: { ETH: 1n, USDC: 2n, USDT: 3n } }; },
    aspLeaves: async () => { calls.push('list'); return [7n]; },
    terms: async () => { throw new Error('unread'); },
    migrator: async () => { throw new Error('unread'); },
    setTimer: (fn, ms) => { expect(ms).toBe(V1_FEED_INTERVAL_MS); run = fn; return 1; },
    clearTimer: () => { run = null; },
    ...over,
  };
  const feed = createV1Feed(deps);
  const settle = () => new Promise((r) => setTimeout(r, 5));
  return {
    feed, calls, settle,
    tick: async () => { const fn = run; run = null; fn?.(); await settle(); },
    scheduled: () => run !== null,
    set: (next: { head?: bigint; aspRoot?: bigint }) => { head = next.head ?? head; aspRoot = next.aspRoot ?? aspRoot; },
  };
}

describe('v1 feeds of all chains', () => {
  test('all of them start and stop together, and one that fails does not hide the others', async () => {
    const good = fakeFeed();
    const bad = fakeFeed({ chainId: 10, head: async () => { throw new Error('down'); } });
    const feeds = joinV1Feeds(new Map([[1, good.feed], [10, bad.feed]]));
    let published = 0;
    feeds.subscribe(() => { published += 1; });
    const stop = feeds.start();
    await good.settle();
    expect(published).toBe(2);
    expect(feeds.snapshot()).toBe(feeds.snapshot());
    expect(feeds.snapshot()[1].data!.pools[0].leaves).toEqual([1n]);
    expect(feeds.snapshot()[10]).toEqual({ data: null, failed: true });
    expect([good.scheduled(), bad.scheduled()]).toEqual([true, true]);
    stop();
    expect([good.scheduled(), bad.scheduled()]).toEqual([false, false]);
  });

  test('a stale list reads every chain again, so it does not say which one is in use', async () => {
    const all = [fakeFeed(), fakeFeed({ chainId: 10 })];
    const feeds = joinV1Feeds(new Map([[1, all[0].feed], [10, all[1].feed]]));
    feeds.start();
    await all[0].settle();
    feeds.distrustLists();
    for (const t of all) { t.set({ head: 100_001n }); await t.tick(); }
    expect(all.map((t) => t.calls.filter((c) => c === 'list').length)).toEqual([2, 2]);
  });
});

describe('v1 public feed', () => {
  test('reads the whole history once, then an aligned tail without counting an event twice', async () => {
    const t = fakeFeed();
    t.feed.start();
    await t.settle();
    expect(t.calls).toContain('logs 50000-100000');
    t.set({ head: 100_005n });
    await t.tick();
    expect(t.calls).toContain('logs 100000-100005');
    expect(t.feed.snapshot().data!.pools[0].leaves).toEqual([1n, 2n]);
    expect(t.feed.snapshot().data!.terms).toBeNull();
  });

  test('the list is read again only when its root moved or a proof found it stale', async () => {
    const t = fakeFeed();
    const lists = () => t.calls.filter((c) => c === 'list').length;
    t.feed.start();
    await t.settle();
    t.set({ head: 100_001n });
    await t.tick();
    expect(lists()).toBe(1);
    t.set({ head: 100_002n, aspRoot: 9n });
    await t.tick();
    expect(lists()).toBe(2);
    t.feed.distrustList();
    t.set({ head: 100_003n });
    await t.tick();
    expect(lists()).toBe(3);
  });

  test('waiting for the next read sends nothing, and closing the screen stops the clock', async () => {
    const t = fakeFeed();
    const stop = t.feed.start();
    await t.settle();
    const before = t.calls.length;
    let got = false;
    void t.feed.next().then(() => { got = true; });
    t.feed.distrustList();
    await t.settle();
    expect(t.calls.length).toBe(before);
    expect(got).toBe(false);
    await t.tick();
    expect(got).toBe(true);
    stop();
    expect(t.scheduled()).toBe(false);
  });

  // Real trees, and the check the worker runs.
  const leafLog = (leaf: bigint, block: bigint) => log('Deposited', [leaf, leaf, 1n, leaf], block);
  const rootOf = (leaves: bigint[]) => generateMerkleProof(leaves, leaves[0]).root;
  const chainOf = (logs: RawLog[], miss: (rejected: number, l: RawLog) => boolean, asked: string[]): Partial<V1FeedDeps> => ({
    logs: async (from, to, rejected) => {
      asked.push(`${from} ${rejected}`);
      return logs.filter((l) => BigInt(l.blockNumber) >= from && BigInt(l.blockNumber) <= to && !miss(rejected, l));
    },
    roots: async (block) => ({
      asp: 1n,
      state: { ETH: rootOf(logs.filter((l) => BigInt(l.blockNumber) <= block).map((l) => BigInt(l.data.slice(0, 66)))), USDC: 0n, USDT: 0n },
    }),
    complete: async (trees) => treesMatch(trees),
  });

  test('one missing event is an error, never a shorter or empty history', async () => {
    const logs = [leafLog(11n, 60_000n), leafLog(12n, 70_000n), leafLog(13n, 80_000n)];
    for (const gone of [[0], [1], [2], [0, 1, 2]]) {
      const asked: string[] = [];
      const t = fakeFeed(chainOf(logs, (rejected, l) => rejected === 0 && gone.includes(logs.indexOf(l)), asked));
      t.feed.start();
      await t.settle();
      expect(t.feed.snapshot()).toEqual({ data: null, failed: true });
      // The next copy is read from the start again, and told to look elsewhere.
      await t.tick();
      expect(asked).toEqual(['50000 0', '50000 1']);
      expect(t.feed.snapshot().data!.pools[0].leaves).toEqual([11n, 12n, 13n]);
    }
  });

  test('an event missed in a later read does not stay missing', async () => {
    const logs = [leafLog(11n, 60_000n), leafLog(12n, 100_001n), leafLog(13n, 100_003n)];
    const asked: string[] = [];
    const t = fakeFeed(chainOf(logs, (rejected, l) => rejected === 0 && l === logs[1], asked));
    t.feed.start();
    await t.settle();
    expect(t.feed.snapshot().data!.pools[0].leaves).toEqual([11n]);
    t.set({ head: 100_005n });
    await t.tick();
    // The last whole copy stays on screen, marked as failing.
    expect(t.feed.snapshot().failed).toBe(true);
    expect(t.feed.snapshot().data!.pools[0].leaves).toEqual([11n]);
    await t.tick();
    expect(asked).toEqual(['50000 0', '100000 0', '50000 1']);
    expect(t.feed.snapshot().failed).toBe(false);
    expect(t.feed.snapshot().data!.pools[0].leaves).toEqual([11n, 12n, 13n]);
  });

  test('a failed read keeps the last copy and tries again', async () => {
    let fail = true;
    const t = fakeFeed({ aspLeaves: async () => { if (fail) throw new Error('down'); return [7n]; } });
    t.feed.start();
    await t.settle();
    expect(t.feed.snapshot()).toEqual({ data: null, failed: true });
    fail = false;
    await t.tick();
    expect(t.feed.snapshot().failed).toBe(false);
    expect(t.feed.snapshot().data!.aspLeaves).toEqual([7n]);
  });
});

function quoteBody(to: string, bps: bigint) {
  return {
    feeBPS: bps.toString(),
    feeCommitment: {
      expiration: 1, asset: ETH.asset, amount: '1', extraGas: false, signedRelayerCommitment: '0x00',
      withdrawalData: encodeAbiParameters([{ type: 'address' }, { type: 'address' }, { type: 'uint256' }], [to as Hex, OTHER, bps]),
    },
  };
}

const refuses = (run: () => unknown) => {
  try { run(); return false; } catch (error) { return error instanceof V1RelayerError || error instanceof OneStepUnavailable; }
};

describe('v1 relayer', () => {
  test('a good quote is priced from the signed data, not the loose figure beside it', () => {
    const quote = readV1Quote({ ...quoteBody(WHO, 50n), feeBPS: '1' }, ETH, 10_000n, WHO);
    expect(quote.feeBps).toBe(50n);
    expect(quote.received).toBe(9_950n);
  });

  test('a quote for another address, over the limit, unsigned or unreadable is refused', () => {
    expect(refuses(() => readV1Quote(quoteBody(OTHER, 50n), ETH, 1n, WHO))).toBe(true);
    expect(refuses(() => readV1Quote(quoteBody(WHO, 1001n), ETH, 1n, WHO))).toBe(true);
    expect(refuses(() => readV1Quote(quoteBody(zeroAddress, 50n), ETH, 1n, zeroAddress))).toBe(true);
    expect(refuses(() => readV1Quote({ feeBPS: '1' }, ETH, 1n, WHO))).toBe(true);
    expect(refuses(() => readV1Quote({ feeCommitment: { withdrawalData: '0x12' } }, ETH, 1n, WHO))).toBe(true);
  });

  test('the withdrawal is made out to the entrypoint of the deposit\'s own chain', () => {
    for (const pool of V1_POOLS) {
      const { withdrawal } = readV1Quote(quoteBody(WHO, 50n), pool, 1n, WHO);
      expect(withdrawal.processooor).toBe(V1_CHAINS.find((c) => c.id === pool.chainId)!.entrypoint);
    }
  });

  const quote = { feeBps: 50n, received: 1n, withdrawal: { processooor: WHO, data: '0x' }, feeCommitment: { withdrawalData: '0x' } } as V1Quote;
  const proof = { proof: { pi_a: [], pi_b: [], pi_c: [] }, publicSignals: ['1'] };
  const answer = (make: () => Promise<Response>) => { globalThis.fetch = make as unknown as typeof fetch; };
  const outcome = () => sendV1Withdrawal(ETH, quote, proof).then(() => 'ok', (e: V1RelayerError) => (e.sent ? 'maybe sent' : 'refused'));

  test('only a clear refusal counts as not sent', async () => {
    answer(async () => Response.json({ success: true, txHash: '0x1' }));
    expect(await outcome()).toBe('ok');
    answer(async () => Response.json({ success: false, error: 'x' }));
    expect(await outcome()).toBe('refused');
    answer(async () => new Response('bad', { status: 400 }));
    expect(await outcome()).toBe('refused');
    answer(async () => new Response('gateway', { status: 502 }));
    expect(await outcome()).toBe('maybe sent');
    answer(async () => { throw new TypeError('network'); });
    expect(await outcome()).toBe('maybe sent');
  });

  test('every request this screen builds passes the enforced policy, field for field', async () => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    answer((async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(init.body as string) });
      return Response.json({ success: true, ...quoteBody(WHO, 1n) });
    }) as never);
    for (const pool of V1_POOLS) {
      sent.length = 0;
      await quoteV1Withdrawal(pool, 5n, WHO);
      await sendV1Withdrawal(pool, quote, proof);
      expect(sent.map((s) => s.body.chainId)).toEqual([pool.chainId, pool.chainId]);
    }
    expect(sent.map((s) => new URL(s.url).pathname)).toEqual(['/relayer/quote', '/relayer/request']);
    V1_ROUTES['v1-relayer'].forEach((route, i) => {
      expect(Object.keys(sent[i].body).sort()).toEqual([...route.bodyKeys!].sort());
    });
  });
});

describe('v1 egress', () => {
  const list = (scope: string, chainId = 1) => checkEgress('v1-asp', { method: 'GET', url: `${V1_ASP_URL}/${chainId}/public/mt-leaves`, headers: { 'x-pool-scope': scope } });

  test('the approval list is asked for under one fixed scope, never the pool in use', () => {
    expect(V1_LIST_SCOPE).toBe(ETH.scope.toString());
    expect(list(V1_LIST_SCOPE).allowed).toBe(true);
    for (const pool of V1_POOLS.slice(1)) expect(list(pool.scope.toString(), pool.chainId).allowed).toBe(false);
  });

  test('every chain\'s list may be read, and no other chain\'s', () => {
    for (const { id } of V1_CHAINS) expect(list(V1_LIST_SCOPE, id).allowed).toBe(true);
    for (const id of [8453, 100, 5, 0]) expect(list(V1_LIST_SCOPE, id).allowed).toBe(false);
  });

  test('Brevis is asked for its whole list and nothing else', () => {
    const ask = (path: string) => checkEgress('v1-brevis', { method: 'GET', url: `${V1_BREVIS_URL}${path}` }).allowed;
    expect(ask('/v1/asp/leaves')).toBe(true);
    for (const path of ['/v1/asp/leaves?label=1', '/v1/asp/deposits_by_label', '/v1/asp/all_deposits', '/1/public/mt-leaves']) expect(ask(path)).toBe(false);
  });

  test('the proving files are the only files', () => {
    for (const { path } of Object.values(V1_PROVING_FILES)) {
      expect(checkEgress('v1-files', { method: 'GET', url: `${V1_FILES_URL}${path}` }).allowed).toBe(true);
    }
    expect(checkEgress('v1-files', { method: 'GET', url: `${V1_FILES_URL}/artifacts/commitment.wasm` }).allowed).toBe(false);
  });

  test('a party cannot use another one\'s route, a query or an extra field', () => {
    const url = `${V1_RELAYER_URL}/relayer/quote`;
    const body = (extra: object) => JSON.stringify({ chainId: 1, amount: '1', asset: ETH.asset, extraGas: false, recipient: WHO, ...extra });
    expect(checkEgress('v1-relayer', { method: 'POST', url, body: body({}) }).allowed).toBe(true);
    expect(checkEgress('v1-relayer', { method: 'POST', url, body: body({ label: '1' }) }).allowed).toBe(false);
    expect(checkEgress('v1-relayer', { method: 'POST', url: `${url}?a=1`, body: body({}) }).allowed).toBe(false);
    expect(checkEgress('v1-asp', { method: 'POST', url, body: body({}) }).allowed).toBe(false);
    expect(checkEgress('relayer', { method: 'POST', url, body: body({}) }).allowed).toBe(false);
  });

  test('the history filter names event kinds only', () => {
    expect(V1_EVENT_TOPICS).toHaveLength(3);
    const body = JSON.stringify({ method: 'eth_getLogs', params: [{ address: v1PoolsOn(1).map((p) => p.pool), topics: [V1_EVENT_TOPICS] }] });
    expect(checkEgress('rpc', { method: 'POST', url: 'https://rpc.example', body }).allowed).toBe(true);
  });
});

describe('what a reload keeps', () => {
  const move: PendingMove = { chainId: 56, symbol: 'USDT', received: 5n, recipient: WHO, published: 9n, startedAt: 3 };
  const other: PendingMove = { chainId: 1, symbol: 'ETH', received: 7n, recipient: WHO, published: 11n, startedAt: 4, shielded: true };

  test('every move round-trips, and holds only what its withdrawal itself publishes', () => {
    expect(decodePendingMoves(encodePendingMoves([move, other]))).toEqual([move, other]);
    expect(Object.keys(JSON.parse(encodePendingMoves([move]))[0]).sort()).toEqual(['chainId', 'published', 'received', 'recipient', 'startedAt', 'symbol']);
  });

  test('a record from before there could be several, or other chains, still counts', () => {
    const [stored] = JSON.parse(encodePendingMoves([move]));
    expect(decodePendingMoves(JSON.stringify(stored))).toEqual([move]);
    expect(decodePendingMoves(JSON.stringify({ ...stored, chainId: undefined }))).toEqual([{ ...move, chainId: 1 }]);
  });

  test('a withdrawal that never landed can be tried again', () => {
    expect(isUnderWay(move, move.startedAt + PENDING_MOVE_LIMIT_MS)).toBe(true);
    expect(isUnderWay(move, move.startedAt + PENDING_MOVE_LIMIT_MS + 1)).toBe(false);
  });

  test('a move sent by the own wallet keeps that wallet and its transaction, never the note', () => {
    const back = (one: PendingMove) => decodePendingMoves(encodePendingMoves([one]))[0] ?? null;
    const relayed: PendingMove = { ...move, chainId: 1 };
    const own: PendingMove = { ...relayed, recipient: null, sender: WHO, hash: `0x${'ab'.repeat(32)}` };
    expect(back(own)).toEqual(own);
    expect(back({ ...own, hash: undefined })).toEqual({ ...relayed, recipient: null, sender: WHO });
    for (const one of [own, move]) {
      expect(encodePendingMoves([{ ...one, note: { commitment: '0x7', noteSecret: '0xabc' } }])).toBe(encodePendingMoves([one]));
    }
    expect(back({ ...own, sender: undefined })).toBeNull();
    expect(back({ ...own, hash: '0x12' })).toBeNull();
    // Only Ethereum has the contract for it.
    expect(back({ ...own, chainId: 56 })).toBeNull();
    // A prompt that was never answered does not block another try.
    expect(isUnderWay(own, own.startedAt)).toBe(true);
    expect(isUnderWay({ ...own, hash: undefined }, own.startedAt)).toBe(false);
  });

  test('two parts at one one-time address each take only their own', () => {
    const first: PendingMove = { ...move, signer: WHO };
    const rest: PendingMove = { ...first, published: 10n, received: 6n };
    expect([oneTimeShare([first, rest], first), oneTimeShare([first, rest], rest)]).toEqual([5n, 6n]);
    // The last one there takes everything, so nothing is left behind.
    expect(oneTimeShare([{ ...first, shielded: true }, rest], rest)).toBeNull();
    expect(oneTimeShare([first], first)).toBeNull();
    expect(oneTimeShare([first, { ...rest, chainId: 10 }], first)).toBeNull();
    expect(oneTimeShare([first, { ...rest, recipient: ROUTER }], first)).toBeNull();
  });

  test('one that cannot be read does not take the others with it', () => {
    for (const bad of [{ ...move, chainId: 10 }, { ...move, chainId: 8453 }, { ...move, recipient: '0x1' as `0x${string}` }]) {
      expect(decodePendingMoves(encodePendingMoves([bad, other]))).toEqual([other]);
    }
    for (const raw of [null, '', '{', '[]', '{}', '[null,1,"a"]']) expect(decodePendingMoves(raw)).toEqual([]);
  });
});

describe('the step list', () => {
  const at = (progress: Partial<MoveProgress>) => {
    const { steps } = moveSteps({ phase: 'phrase', sending: false, stages: [], ...progress });
    const now = steps.find((step) => step.state !== 'done') ?? steps[steps.length - 1];
    return `${now.key} ${now.state}`;
  };

  test('it follows one move from sign-in to approval', () => {
    expect([
      at({}), at({ phase: 'opening' }), at({ phase: 'list' }), at({ phase: 'quoting' }), at({ phase: 'review' }),
      at({ phase: 'moving' }), at({ phase: 'moving', sending: true }),
      at({ phase: 'list', stages: ['waiting'] }), at({ phase: 'list', stages: ['landed'] }), at({ phase: 'list', stages: ['shielded'] }),
      at({ phase: 'list', stages: ['approved'] }), at({ phase: 'list', stages: ['approved', 'shielded'] }),
    ]).toEqual([
      'sign-in yours', 'sign-in active', 'review yours', 'review active', 'review yours',
      'prove active', 'send active', 'arrive active', 'shield yours', 'approval active', 'done done', 'approval active',
    ]);
  });

  test('a reload lands on the same step, with no v1 account open', () => {
    expect(at({ stages: ['waiting'] })).toBe('arrive active');
    expect(at({ stages: ['landed'] })).toBe('shield yours');
    expect(at({ stages: ['expired'] })).toBe('arrive failed');
  });

  test('money waiting in a wallet outranks every other move', () => {
    expect(at({ phase: 'review', stages: ['shielded', 'waiting', 'expired', 'landed'] })).toBe('shield yours');
  });

  test('a one-step move has no wallet or shield step', () => {
    const { steps } = moveSteps({ phase: 'list', sending: false, stages: ['waiting'], direct: true });
    expect(steps.map((step) => step.key)).toEqual(['sign-in', 'review', 'prove', 'send', 'approval', 'done']);
    expect(at({ phase: 'moving', sending: true, direct: true })).toBe('send active');
    expect(at({ phase: 'moving', sending: true, direct: true, wallet: true })).toBe('send yours');
    expect(at({ stages: ['waiting'], direct: true })).toBe('send active');
    expect(at({ stages: ['waiting'], direct: true, wallet: true })).toBe('send yours');
    expect(at({ stages: ['expired'], direct: true })).toBe('send failed');
    expect(at({ stages: ['shielded'], direct: true })).toBe('approval active');
  });

  test('exactly one step is current', () => {
    const { steps, detail } = moveSteps({ phase: 'moving', sending: false, stages: ['landed'] });
    expect(steps.filter((step) => step.state !== 'done' && step.state !== 'todo')).toHaveLength(1);
    expect(detail).not.toBe('');
  });
});

const MIGRATOR = '0x3333333333333333333333333333333333333333' as const;
const ROUTER = '0x4444444444444444444444444444444444444444' as const;
const answer = (feeAmount: string, over: object = {}) => ({ migrator: MIGRATOR, feeRecipient: OTHER, feeAmount, gasPrice: '1', txCost: '1', ...over });

describe('one transaction', () => {
  const RELAYER = 'https://relayer.example';

  test('an attempt that landed after all is found by the commitment it published', () => {
    const pools = appendLogs(emptyHistory(1), [log('Withdrawn', [5n, 8n, 77n], 100n)]);
    expect(withdrawalOf(pools, 77n)).toMatchObject({ newCommitment: 77n });
    expect(withdrawalOf(pools, 78n)).toBeNull();
  });

  test('the new note goes to its owner once, with no time and no request', () => {
    const kept = new Map<string, Record<string, unknown>>();
    const store = {
      getNote: (c: string) => { if (!kept.has(c)) throw new Error('not found'); return kept.get(c); },
      addNote: (n: unknown) => { const row = n as Record<string, unknown>; kept.set(row.commitment as string, row); },
    };
    const note = { commitment: '0x7' as const, noteSecret: '0xabc', ownerAddress: WHO, isOwned: true, value: '5' };
    globalThis.fetch = (() => { throw new Error('no request expected'); }) as unknown as typeof fetch;
    expect(keepOneStepNote(store, note, '0xfeed', OTHER)).toBe(false);
    expect(keepOneStepNote(store, { ...note, isOwned: false }, '0xfeed', WHO)).toBe(false);
    expect(kept.size).toBe(0);
    expect(keepOneStepNote(store, note, '0xfeed', WHO.toUpperCase().replace('0X', '0x'))).toBe(true);
    expect(kept.get('0x7')).toMatchObject({ status: 'PENDING', createdAtBlock: '0x0', spentAtBlock: null, txHash: '0xfeed', value: '5' });
    // Found by the scan first: left as the scan wrote it.
    kept.set('0x7', { found: true });
    expect(keepOneStepNote(store, note, '0xfeed', WHO)).toBe(true);
    expect(kept.get('0x7')).toEqual({ found: true });
  });

  test('the fee is capped here, because the contract has no cap', () => {
    const amount = 10_000n;
    expect(maxOneStepFee(amount)).toBe(1_000n);
    expect(readOneStepQuote(answer('1000'), amount, MIGRATOR)).toEqual({ fee: 1_000n, received: 9_000n, feeRecipient: OTHER });
    expect(refuses(() => readOneStepQuote(answer('1001'), amount, MIGRATOR))).toBe(true);
  });

  test('a quote for another contract, or paying nobody, or unreadable, is refused', () => {
    for (const bad of [
      answer('1', { migrator: ROUTER }), answer('1', { feeRecipient: MIGRATOR }),
      answer('1', { feeRecipient: '0x' + '0'.repeat(40) }), answer('-1'), answer('0x1'), null, {},
    ]) {
      expect(refuses(() => readOneStepQuote(bad, 10_000n, MIGRATOR))).toBe(true);
    }
  });

  test('the deposit really built must leave the shown fee and nothing more', () => {
    const amount = 1_000_000_000n;
    const quote = { fee: 5_000_000n, received: 995_000_000n, feeRecipient: OTHER };
    expect(() => checkOneStepFee(amount, 995_000_000n, quote)).not.toThrow();
    expect(() => checkOneStepFee(amount, 994_999_000n, quote)).not.toThrow();
    // Too little for the relayer, which would refuse it.
    expect(() => checkOneStepFee(amount, 995_000_001n, quote)).toThrow();
    // Too much: the rest would silently be a fee.
    expect(() => checkOneStepFee(amount, 994_000_000n, quote)).toThrow();
    expect(() => checkOneStepFee(amount, 0n, quote)).toThrow();
  });

  const args = [
    { pA: [1n, 2n], pB: [[3n, 4n], [5n, 6n]], pC: [7n, 8n], pubSignals: [9n, 10n, 11n, 12n] },
    { hint: `0x${'ab'.repeat(32)}`, data: '0x1234' }, '0x5678',
  ] as const;
  const erc20 = encodeFunctionData({ abi: PP_ROUTER_DEPOSIT_ABI, args: [...args, 99n] });
  const native = encodeFunctionData({ abi: PP_ROUTER_DEPOSIT_NATIVE_ABI, args });

  test('the v1 withdrawal carries the deposit unchanged, on this app\'s router and contract', () => {
    for (const data of [erc20, native]) {
      const withdrawal = oneStepWithdrawal({ to: ROUTER, data }, ROUTER, MIGRATOR, OTHER);
      expect(withdrawal.processooor).toBe(MIGRATOR);
      expect(readMigrationData(withdrawal.data)).toEqual({
        router: ROUTER, depositProof: args[0], noteData: args[1], aspCiphertext: args[2], feeRecipient: OTHER,
      } as never);
    }
  });

  test('a deposit prepared for any other router is refused', () => {
    expect(() => oneStepWithdrawal({ to: OTHER, data: erc20 }, ROUTER, MIGRATOR, OTHER)).toThrow('another router');
  });

  const v1Proof = {
    proof: { pi_a: ['1', '2', '1'], pi_b: [['3', '4'], ['5', '6'], ['1', '0']], pi_c: ['7', '8', '1'] },
    publicSignals: ['1', '2', '3', '4', '5', '6', '7', '8'],
  };

  test('the proof is sent as the contract takes it', () => {
    expect(toCalldataProof(v1Proof)).toEqual({
      pA: ['1', '2'], pB: [['4', '3'], ['6', '5']], pC: ['7', '8'], pubSignals: v1Proof.publicSignals,
    });
  });

  // The hash of what `cast calldata` prints for the same arguments and the contract's signature.
  test('the own wallet makes the call the contract declares, with no minimum fee', () => {
    const data = migrateCallData({ processooor: MIGRATOR, data: '0x1234' }, v1Proof, 77n);
    expect(keccak256(data)).toBe('0xb94c97cd94177692fe1a761aa76313139affb2d33b650fe49d53a13336e58821');
  });

  test('sent from the own wallet, the leftover is its own and never above the slack', () => {
    for (const amount of [1n, 99_999n, 10_000_000n, 10n ** 17n, 10n ** 24n]) {
      const quote = ownMoveQuote(amount, WHO);
      expect(quote).toMatchObject({ fee: 0n, feeRecipient: WHO });
      expect(() => checkOneStepFee(amount, amount, quote)).not.toThrow();
      expect(() => checkOneStepFee(amount, quote.received, quote)).not.toThrow();
    }
    expect(() => checkOneStepFee(10n ** 17n, 10n ** 17n - 10n ** 14n, ownMoveQuote(10n ** 17n, WHO))).toThrow();
  });

  test('the own wallet is asked only for a call that works and that it can pay', async () => {
    const plan = { gas: 2_100_000n, fees: { maxFeePerGas: 2n, maxPriorityFeePerGas: 1n }, costWei: 123_456_789_012_345n };
    const run = async (over: Partial<OwnMoveDeps>) => {
      const asked: string[] = [];
      const result = await sendOwnMove({
        simulate: async () => { asked.push('simulate'); }, price: async () => plan, balance: async () => 10n ** 18n, smartWallet: false,
        send: async () => { asked.push('send'); return '0x01'; }, ...over,
      }).catch((error: Error) => error);
      return { asked, result, notSent: result instanceof OwnMoveNotSent };
    };
    const fails = (message: string) => async () => { throw new Error(message); };
    expect(await run({})).toEqual({ asked: ['simulate', 'send'], result: '0x01', notSent: false });
    expect(await run({ simulate: fails('execution reverted') })).toMatchObject({ asked: [], notSent: true });
    expect(await run({ price: async () => ({ ...plan, gas: undefined, costWei: null }) })).toMatchObject({ asked: ['simulate'], notSent: true });
    const poor = await run({ balance: async () => 5n });
    expect(poor).toMatchObject({ asked: ['simulate'], notSent: true });
    expect((poor.result as Error).message).toBe('This wallet needs 0.00013 ETH for gas.');
    expect((await run({ balance: async () => 5n, smartWallet: true })).result).toBe('0x01');
    expect((await run({ send: fails('User rejected the request.') })).notSent).toBe(true);
    // The wallet may have sent this one, so nobody says it did not.
    expect((await run({ send: fails('Request expired') })).notSent).toBe(false);
  });

  test('both requests pass the enforced policy with exactly the declared fields', async () => {
    const sent: { path: string; body: Record<string, unknown> }[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      sent.push({ path: new URL(url).pathname, body: JSON.parse(init.body as string) });
      return Response.json(answer('1'));
    }) as never;
    await quoteOneStep(RELAYER, 1, ETH, 100n, MIGRATOR);
    await sendOneStep(RELAYER, 1, ETH, { processooor: MIGRATOR, data: '0x' }, v1Proof);
    expect(sent.map((s) => s.path)).toEqual(['/v1/quote/evm/1/v1-migration', '/v1/relay/evm/1/v1-migration']);
    expect(sent[0].body).toEqual({ asset: ETH.asset, amount: '100' });
    expect(Object.keys(sent[1].body).sort()).toEqual(['proof', 'scope', 'withdrawal']);
    const url = `${RELAYER}${sent[0].path}`;
    expect(checkEgress('relayer', { method: 'POST', url, body: JSON.stringify({ ...sent[0].body, recipient: WHO }) }).allowed).toBe(false);
  });

  test('a refusal means nothing was sent, a lost answer does not', async () => {
    const outcome = (make: () => Promise<Response>) => {
      globalThis.fetch = make as never;
      return sendOneStep(RELAYER, 1, ETH, { processooor: MIGRATOR, data: '0x' }, v1Proof)
        .then(() => 'ok', (e: V1RelayerError) => (e.sent ? 'maybe sent' : 'refused'));
    };
    expect(await outcome(async () => Response.json({ txHash: '0x1' }, { status: 202 }))).toBe('ok');
    expect(await outcome(async () => new Response('fee too low', { status: 400 }))).toBe('refused');
    expect(await outcome(async () => new Response('', { status: 502 }))).toBe('maybe sent');
    expect(await outcome(async () => { throw new TypeError('network'); })).toBe('maybe sent');
  });
});

describe('the one-transaction contract', () => {
  // config/prod-deployments.ts, which bun cannot import whole.
  const VAULT = '0x0Eb42804BF897662aF851370eaeAdcDBEC1b97ed';

  test('the committed code is the one its record describes', () => {
    expect(keccak256(V1_MIGRATOR_CREATION_CODE)).toBe(V1_MIGRATOR_BUILD.codeHash);
    expect(V1_MIGRATOR_BUILD.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  // EIP-1014 written out, and its fourth example, so viem is not checked by itself.
  test('the address is the factory hash of the code and this app\'s own arguments', () => {
    const create2 = (from: string, salt: string, code: string) =>
      `0x${keccak256(`0xff${from.slice(2)}${salt.slice(2)}${keccak256(code as Hex).slice(2)}`.toLowerCase() as Hex).slice(26)}`;
    expect(create2('0x00000000000000000000000000000000deadbeef', `0x${'cafebabe'.padStart(64, '0')}`, '0xdeadbeef'))
      .toBe('0x60f3f640a8508fc6a86d45df051962668e1e8ac7');
    const { address, data } = migratorDeployment(VAULT, V1_MIGRATOR_CREATION_CODE);
    const word = (a: string) => a.slice(2).toLowerCase().padStart(64, '0');
    const code = `${V1_MIGRATOR_CREATION_CODE}${word('0x6818809EefCe719E480a7526D76bD3e561526b46')}${word(VAULT)}`;
    expect(data as string).toBe(V1_MIGRATOR_SALT + code.slice(2));
    expect(address.toLowerCase()).toBe(create2(CREATE2_FACTORY, V1_MIGRATOR_SALT, code));
    expect(migratorDeployment(OTHER, V1_MIGRATOR_CREATION_CODE).address).not.toBe(address);
    // The address the activity list knows a move by.
    expect(address).toBe(V1_MIGRATOR);
  });

  test('unread, missing and deployed are three different answers, and deployed stays', async () => {
    let answer: boolean | null = null;
    const t = fakeFeed({
      migrator: async () => { if (answer === null) throw new Error('down'); return { address: MIGRATOR, deployed: answer }; },
    });
    const seen = () => t.feed.snapshot().data!.migrator;
    let head = 100_000n;
    const next = async (value: boolean | null) => { answer = value; head += 1n; t.set({ head }); await t.tick(); return seen(); };
    t.feed.start();
    await t.settle();
    expect(seen()).toBeNull();
    expect(await next(false)).toEqual({ address: MIGRATOR, deployed: false });
    expect(await next(null)).toBeNull();
    expect(await next(true)).toEqual({ address: MIGRATOR, deployed: true });
    expect(await next(null)).toEqual({ address: MIGRATOR, deployed: true });
    expect(await next(false)).toEqual({ address: MIGRATOR, deployed: true });
  });

  test('a chain without the contract never says it has one', async () => {
    const t = fakeFeed({ chainId: 10, migrator: undefined });
    const feeds = joinV1Feeds(new Map([[10, t.feed]]));
    feeds.start();
    await t.settle();
    expect(feeds.snapshot()[10].data!.migrator).toBeNull();
  });

  test('a relayer without the route, or with another contract, is not a try-again', async () => {
    const quote = (status: number, body: unknown) => {
      globalThis.fetch = (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
      return quoteOneStep('https://v2.fastrelay.xyz', 1, ETH, 10_000n, MIGRATOR).then(() => null, (error) => error);
    };
    for (const status of [400, 404, 501]) expect(await quote(status, {})).toBeInstanceOf(OneStepUnavailable);
    expect(await quote(200, answer('1', { migrator: ROUTER }))).toBeInstanceOf(OneStepUnavailable);
    for (const status of [429, 500, 503]) expect(await quote(status, {})).toBeInstanceOf(V1RelayerError);
  });
});
