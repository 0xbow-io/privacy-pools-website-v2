import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { chainEntries, createAllPoolRead } from '../all-pool-asp-read';
import { readAssetStatistics } from '../asset-statistics-read';

const POOL = '0xeb3e3961008952348445513e418ad6f43c23ca9a';
const ETH = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';

/** services/asset-statistics-feed.ts with a stand-in API client and catalog, so no app module loads. */
function loadFeed(apiClient: unknown): (chainId: number) => Promise<Record<string, { chainId: string }>> {
  const path = 'services/asset-statistics-feed.ts';
  const file = ts.createSourceFile(path, readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
  const code = file.statements.filter((n) => !ts.isImportDeclaration(n) && !ts.isExportDeclaration(n))
    .map((n) => n.getText(file)).join('\n').replace(/^export /gm, '');
  const env = {
    apiClient, chainEntries, createAllPoolRead, readAssetStatistics,
    STELLAR_TESTNET_ID: 202, STELLAR_TESTNET_CONTRACTS: { nativeAssetContractId: 'C' },
    getActionableTokens: () => [{ address: ETH }],
    resolveConfiguredEntrypoint: async () => POOL,
  };
  return new Function(...Object.keys(env), `${ts.transpileModule(code, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText}; return fetchAssetStatisticsFeed;`)(...Object.values(env));
}

const entry = (chainId: string) => ({ asset: ETH, chainId, entrypoint: POOL });

test("the chains' feeds share one request, and each takes its own chain's entry", async () => {
  const calls: string[] = [];
  const feed = loadFeed({
    getAllChainsAssetStatistics: async () => { calls.push('all'); return { assets: [entry('1'), entry('10')], cacheTimestamp: 't' }; },
    getAllAssetStatistics: async (chain: number) => { calls.push(`chain:${chain}`); return { assets: [entry(String(chain))], cacheTimestamp: 't' }; },
  });
  const [one, ten, base] = await Promise.all([1, 10, 8453].map(feed));
  expect([one, ten, base].map((s) => s[ETH].chainId)).toEqual(['1', '10', '8453']);
  // The answer left Base out (its statistics failed), so Base asked for itself.
  expect(calls).toEqual(['all', 'chain:8453']);
});

test('a failed shared request leaves each chain its own', async () => {
  const calls: string[] = [];
  const feed = loadFeed({
    getAllChainsAssetStatistics: async () => { calls.push('all'); throw new Error('503'); },
    getAllAssetStatistics: async (chain: number) => { calls.push(`chain:${chain}`); return { assets: [entry(String(chain))], cacheTimestamp: 't' }; },
  });
  await Promise.all([1, 10].map(feed));
  expect(calls).toEqual(['all', 'chain:1', 'chain:10']);
});
