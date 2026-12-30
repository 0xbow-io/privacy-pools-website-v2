import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { drainYieldFeedPages, loadYieldFeed } from '../yield-feeds';
import { chainEntries, createAllPoolRead } from '../all-pool-asp-read';
import { cursorWasInvalidated, EMPTY_YIELD_FEED_ACCUMULATOR, mergeYieldFeedRows, resumePoint } from '../yield-feed-accumulator';

const SHARE = '0xc246afb23482ff9596e9cee5f1f678efe0eb1ad6';

/** services/yield-feed-grid.ts with a stand-in API client, so no app module loads. */
function loadGrid(apiClient: unknown, yieldChains: number[] = []) {
  const path = 'services/yield-feed-grid.ts';
  const file = ts.createSourceFile(path, readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const code = file.statements.filter((n) => !ts.isImportDeclaration(n)).map((n) => n.getText(file)).join('\n')
    .replace(/^export /gm, '');
  const getPinnedYieldDeployments = (chainId: number) => (yieldChains.includes(chainId) ? [{}] : []);
  const env = { apiClient, getPinnedYieldDeployments, chainEntries, createAllPoolRead, drainYieldFeedPages, loadYieldFeed, cursorWasInvalidated, EMPTY_YIELD_FEED_ACCUMULATOR, mergeYieldFeedRows, resumePoint };
  return new Function(...Object.keys(env), `${ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText}; return { fetchYieldRateHistoryFeed, fetchYieldDepositsFeed, fetchPpUsdcVaultMetricsFeed };`)(...Object.values(env));
}

// A first page that is neither empty nor 1,000 rows long: only the page's
// hasMore can tell the grid to ask again.
test('the grid fetchers follow hasMore past a page of any length', async () => {
  const calls: string[] = [];
  const rate = (id: number) => ({ id: String(id), observationBlock: String(id), exchangeRate: '1', observationTimestamp: '2026-12-01T00:00:00Z' });
  const deposit = (id: number) => ({ id: String(id), txHash: `0x${id}`, logIndex: 0 });
  const grid = loadGrid({
    getPpUsdcRateHistory: async (_chain: number, cursor?: string, asset?: string) => {
      calls.push(`rate:${cursor ?? 'boot'}`);
      return cursor
        ? { snapshots: [rate(4)], lastSyncedId: '4', hasMore: false, ppUsdcAddress: asset }
        : { snapshots: [rate(1), rate(2), rate(3)], lastSyncedId: '3', hasMore: true, ppUsdcAddress: asset };
    },
    getYieldDeposits: async (_chain: number, cursor?: string) => {
      calls.push(`deposits:${cursor ?? 'boot'}`);
      return cursor
        ? { deposits: [deposit(3)], lastSyncedId: '3', hasMore: false }
        : { deposits: [deposit(1), deposit(2)], lastSyncedId: '2', hasMore: true };
    },
  });

  const history = await grid.fetchYieldRateHistoryFeed(1, SHARE, 0);
  const deposits = await grid.fetchYieldDepositsFeed(1, 0);
  expect(history.status === 'ok' && history.value.snapshots.map((r: { id: string }) => r.id)).toEqual(['1', '2', '3', '4']);
  expect(deposits.status === 'ok' && deposits.value.deposits.map((r: { id: string }) => r.id)).toEqual(['1', '2', '3']);
  expect(calls).toEqual(['rate:boot', 'rate:3', 'deposits:boot', 'deposits:2']);
});

const notFound = () => Object.assign(new Error('API request failed: 404'), { statusCode: 404 });

test("every chain's vault metrics come from one request, and only a chain with yield configured asks for itself", async () => {
  const calls: string[] = [];
  const grid = loadGrid({
    getAllChainsPpUsdcVaultMetrics: async (window: string) => { calls.push(`all:${window}`); return { chains: [{ chainId: '1' }, { chainId: '10' }] }; },
    getPpUsdcVaultMetrics: async (chain: number, window: string) => {
      calls.push(`${chain}:${window}`);
      return { chainId: String(chain) };
    },
  }, [1, 10, 8453]);
  const [one, ten, base, citrea] = await Promise.all([1, 10, 8453, 4114].map((c) => grid.fetchPpUsdcVaultMetricsFeed(c)));
  expect([one, ten, base].map((r) => r.value.chainId)).toEqual(['1', '10', '8453']);
  // No yield token there, so its absence is the answer.
  expect(citrea).toEqual({ status: 'unavailable' });
  expect(calls).toEqual(['all:30d', '8453:30d']);
});

test('a gateway without the all-chain route is asked per chain, as before', async () => {
  const calls: string[] = [];
  const grid = loadGrid({
    getAllChainsPpUsdcVaultMetrics: async () => { calls.push('all'); throw notFound(); },
    getPpUsdcVaultMetrics: async (chain: number) => { calls.push(String(chain)); return { chainId: String(chain) }; },
  });
  await Promise.all([1, 10].map((c) => grid.fetchPpUsdcVaultMetricsFeed(c)));
  await grid.fetchPpUsdcVaultMetricsFeed(1);
  expect(calls).toEqual(['all', '1', '10', '1']);
});
