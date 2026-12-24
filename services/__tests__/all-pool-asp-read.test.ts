import { describe, expect, test } from 'bun:test';

import { ALL_POOL_REUSE_MS, ALL_POOL_UNSUPPORTED_MS, chainEntries, createAllPoolRead, createFirstAssociationSets, findPool, findPoolRoot } from '../all-pool-asp-read';

const notFound = () => Object.assign(new Error('API request failed: 404'), { statusCode: 404 });

describe('createAllPoolRead', () => {
  test('chains asking at one grid instant share a single request', async () => {
    let calls = 0;
    let t = 0;
    const read = createAllPoolRead(async () => { calls += 1; return ['a']; }, () => t);
    const answers = await Promise.all([read(), read(), read()]);
    t += ALL_POOL_REUSE_MS - 1;
    expect(await read()).toEqual(['a']);
    expect(answers).toEqual([['a'], ['a'], ['a']]);
    expect(calls).toBe(1);
  });

  test('the next grid instant asks again', async () => {
    let calls = 0;
    let t = 0;
    const read = createAllPoolRead(async () => { calls += 1; return calls; }, () => t);
    await read();
    t += ALL_POOL_REUSE_MS;
    expect(await read()).toBe(2);
  });

  test('a failure answers null so each pool asks for itself, and is retried next time', async () => {
    let calls = 0;
    const read = createAllPoolRead(async () => { calls += 1; if (calls === 1) throw new Error('503'); return 'ok'; });
    expect(await read()).toBeNull();
    expect(await read()).toBe('ok');
  });

  test('a gateway without the route is not asked again for an hour', async () => {
    let calls = 0;
    let t = 0;
    const read = createAllPoolRead(async () => { calls += 1; throw notFound(); }, () => t);
    expect(await read()).toBeNull();
    t += ALL_POOL_UNSUPPORTED_MS - 1;
    expect(await read()).toBeNull();
    expect(calls).toBe(1);
    t += 1;
    await read();
    expect(calls).toBe(2);
  });
});

describe('findPool', () => {
  const entries = [
    { chainId: '1', entrypoint: '0xAbC', root: '5' },
    { chainId: '10', entrypoint: '0xabc', root: '6' },
  ];

  test('matches the chain and the entrypoint in any case', () => {
    expect(findPool(entries, 1, '0xabc')?.root).toBe('5');
    expect(findPool(entries, 10, '0xABC')?.root).toBe('6');
  });

  test('a pool the answer leaves out is unknown, not empty', () => {
    expect(findPool(entries, 1, '0xdef')).toBeUndefined();
    expect(findPool(entries, 56, '0xabc')).toBeUndefined();
    expect(findPool(null, 1, '0xabc')).toBeUndefined();
  });

  test('an answer that is not a list is unknown, so each pool asks for itself', () => {
    const wrong = { message: 'maintenance' } as never;
    expect(findPool(wrong, 1, '0xabc')).toBeUndefined();
    expect(chainEntries(wrong, 1)).toEqual([]);
  });
});

test('findPoolRoot answers only with a root the pool has, so a missing one is asked for again', () => {
  const entries = [
    { chainId: '1', entrypoint: '0xabc', root: '5' },
    { chainId: '10', entrypoint: '0xabc', root: null },
    { chainId: '56', entrypoint: '0xabc' },
  ];
  expect(findPoolRoot(entries, 1, '0xABC')).toBe('5');
  expect(findPoolRoot(entries, 10, '0xabc')).toBeNull();
  expect(findPoolRoot(entries, 56, '0xabc')).toBeNull();
  expect(findPoolRoot(entries, 8453, '0xabc')).toBeNull();
  expect(findPoolRoot(null, 1, '0xabc')).toBeNull();
});

test("chainEntries keeps one chain's entries, and none when the read failed", () => {
  const entries = [{ chainId: '1', asset: 'a' }, { chainId: '10', asset: 'b' }, { chainId: '1', asset: 'c' }];
  expect(chainEntries(entries, 1).map((e) => e.asset)).toEqual(['a', 'c']);
  expect(chainEntries(entries, 56)).toEqual([]);
  expect(chainEntries(null, 1)).toEqual([]);
});

describe('createFirstAssociationSets', () => {
  const A = '0xAAAA';
  const pool = (chainId: string, root: string, leaves: string[]) => ({ chainId, entrypoint: A.toLowerCase(), root, leaves });

  test('one request serves every pool its root and the leaves under it', async () => {
    let calls = 0;
    const sets = createFirstAssociationSets(async () => { calls += 1; return [pool('1', '7', ['a']), pool('10', '8', ['b'])]; });
    sets.start();
    expect(await Promise.all([sets.root(1, A), sets.root(10, A)])).toEqual(['7', '8']);
    expect([sets.leaves(1, A), sets.leaves(10, A)]).toEqual([['a'], ['b']]);
    expect(calls).toBe(1);
  });

  test('a later refresh gets nothing from it, so it reads the current root and leaves', async () => {
    let calls = 0;
    const sets = createFirstAssociationSets(async () => { calls += 1; return [pool('1', '7', ['a'])]; });
    // The first root was answered but its leaves never read.
    expect(await sets.root(1, A)).toBe('7');
    expect(await sets.root(1, A)).toBeNull();
    expect(sets.leaves(1, A)).toBeNull();
    expect(calls).toBe(1);
  });

  test('a pool that first refreshes late reads the current root instead', async () => {
    let t = 0;
    const sets = createFirstAssociationSets(async () => [pool('1', '7', ['a']), pool('10', '8', ['b'])], () => t);
    expect(await sets.root(1, A)).toBe('7');
    t += ALL_POOL_REUSE_MS;
    expect(await sets.root(10, A)).toBeNull();
    expect(sets.leaves(10, A)).toBeNull();
  });

  test('a missing pool or a failed request leaves the pool to its own requests, and is not repeated', async () => {
    let calls = 0;
    const failing = createFirstAssociationSets(async () => { calls += 1; throw notFound(); });
    expect([await failing.root(1, A), await failing.root(10, A)]).toEqual([null, null]);
    expect(calls).toBe(1);
    const partial = createFirstAssociationSets(async () => [pool('10', '8', [])]);
    expect(await partial.root(1, A)).toBeNull();
    expect(await partial.root(10, A)).toBe('8');
    expect(partial.leaves(10, A)).toEqual([]);
  });
});
