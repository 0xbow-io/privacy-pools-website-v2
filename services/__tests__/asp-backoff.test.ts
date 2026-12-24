import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

import * as backoffModule from '@/services/asp-backoff';
import * as egressFetch from '@/services/egress-fetch';
import * as policy from '@/services/egress-policy';
import * as entrypointsNormalize from '@/services/entrypoints-normalize';
import * as torFetch from '@/services/tor-fetch';

import {
  ASP_BACKOFF_BASE_MS,
  ASP_BACKOFF_MAX_MS,
  AspBackoffError,
  aspBusyMessage,
  createAspBackoff,
  createAspPacer,
  ASP_MAX_PER_SECOND,
  ASP_PACE_MS,
  ASP_MAX_PENDING,
  isAspRateLimitResponse,
} from '@/services/asp-backoff';
import { aspBackoff, aspPacer, aspRequestRank, policedFetch, createEgressFetch } from '@/services/egress-fetch';
import { getEgressMode, setEgressMode } from '@/services/egress-policy';
import { isRateLimitError } from '@/services/rpc-log-chunking';
import { LABEL_DECISIONS_INTERVAL_MS, LABEL_DECISIONS_MAX_AGE_MS } from '@/services/label-decision-feed';

const ASP = 'https://asp.example';

/** React Native's abort-controller 3.0.0 signal: no throwIfAborted() and no reason. */
function nativeSignal() {
  const target = new EventTarget();
  const signal = Object.assign(target, { aborted: false }) as unknown as AbortSignal;
  const abort = () => {
    (signal as { aborted: boolean }).aborted = true;
    target.dispatchEvent(new Event('abort'));
  };
  return { signal, abort };
}

// The real APIClient, with only its native config module replaced (same
// approach as egress-policy-coverage.test.ts; config/env cannot load in bun).
function loadApi(tor: Pick<typeof torFetch, 'rpcTimeoutMs'> = torFetch) {
  const exports: Record<string, unknown> = {};
  const source = readFileSync(join(new URL('.', import.meta.url).pathname, '..', 'api-client.ts'), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const modules: Record<string, unknown> = {
    '@/config/env': { ASP_URL: ASP, LEGACY_CONFIG: undefined },
    '@/services/egress-policy': policy,
    '@/services/egress-fetch': egressFetch,
    '@/services/asp-backoff': backoffModule,
    '@/services/entrypoints-normalize': entrypointsNormalize,
    '@/services/tor-fetch': tor,
  };
  const require = (name: string) => {
    if (!(name in modules)) throw new Error(`Unexpected APIClient dependency: ${name}`);
    return modules[name];
  };
  new Function('require', 'exports', code)(require, exports);
  return exports as {
    APIClient: typeof import('@/services/api-client').APIClient;
    ENTRYPOINTS_GRID_MS: number;
    ENTRYPOINTS_TTL_MS: number;
  };
}
const THROTTLE = () => new Response(JSON.stringify({ message: 'Rate limit exceeded', error: 'Forbidden', statusCode: 403 }), { status: 403 });

describe('the backoff window', () => {
  test('a rate limit opens a 60s window, doubling per repeat up to the cap', () => {
    let now = 1_000_000;
    const b = createAspBackoff({ now: () => now });
    expect(b.blockedForMs()).toBe(0);

    b.recordRateLimited(now);
    expect(b.blockedForMs()).toBe(ASP_BACKOFF_BASE_MS);
    expect(() => b.assertOpen()).toThrow('ASP rate limit exceeded');

    const windows: number[] = [ASP_BACKOFF_BASE_MS];
    for (let i = 0; i < 6; i += 1) {
      now += b.blockedForMs();
      expect(b.blockedForMs()).toBe(0);
      // The first request after the window is throttled again.
      b.recordRateLimited(now);
      windows.push(b.blockedForMs());
    }
    // Capped at 110s so the label decisions cannot go stale from the backoff alone.
    expect(windows).toEqual([60_000, 110_000, 110_000, 110_000, 110_000, 110_000, 110_000]);
    expect(Math.max(...windows)).toBe(ASP_BACKOFF_MAX_MS);
  });

  test('the first success closes the window and resets the doubling', () => {
    let now = 0;
    const b = createAspBackoff({ now: () => now });
    b.recordRateLimited(now);
    now += 60_000;
    b.recordRateLimited(now); // 110s
    now += 110_000;
    b.recordSuccess(now);
    expect(b.blockedForMs()).toBe(0);
    b.recordRateLimited(now);
    expect(b.blockedForMs()).toBe(60_000);
  });

  test('answers to requests sent before the window opened do not move it', () => {
    let now = 0;
    const b = createAspBackoff({ now: () => now });
    const burstSentAt = now;
    b.recordRateLimited(burstSentAt);
    now += 200;
    // Twenty in-flight 403s from the same burst are one strike, not twenty.
    for (let i = 0; i < 20; i += 1) b.recordRateLimited(burstSentAt);
    expect(b.blockedForMs()).toBe(60_000 - 200);
    // And a late success from before the throttle does not reopen the gate.
    b.recordSuccess(burstSentAt);
    expect(b.blockedForMs()).toBe(60_000 - 200);
  });

  test('a window that runs out tells its listeners once; a cancelled one does not', () => {
    let now = 0;
    const timers: { at: number; fn: () => void; live: boolean }[] = [];
    const b = createAspBackoff({
      now: () => now,
      setTimeout: (fn, ms) => { const t = { at: now + ms, fn, live: true }; timers.push(t); return t; },
      clearTimeout: (t) => { (t as { live: boolean }).live = false; },
    });
    let ends = 0;
    b.onWindowEnd(() => { ends += 1; });
    const fire = () => { for (const t of timers) if (t.live && t.at <= now) { t.live = false; t.fn(); } };

    b.recordRateLimited(now);
    now += 59_999; fire();
    expect(ends).toBe(0);
    now += 1; fire();
    expect(ends).toBe(1);

    b.recordRateLimited(now); // 110s window
    now += 109_999; fire();
    expect(ends).toBe(1);
    now += 1; fire();
    expect(ends).toBe(2);

    // A reset (or an early close) cancels the pending notice.
    b.recordRateLimited(now);
    b.reset();
    now += 600_000; fire();
    expect(ends).toBe(2);
  });

  test('the longest window cannot age the label decisions past their bound', () => {
    expect(LABEL_DECISIONS_INTERVAL_MS + ASP_BACKOFF_MAX_MS).toBeLessThan(LABEL_DECISIONS_MAX_AGE_MS);
  });

  test('withdraw copy: the ASP throttle reads as busy with the wait; the relayer 429 does not', () => {
    expect(aspBusyMessage(new AspBackoffError(42_100).message)).toBe('The ASP is busy. Try again in 43s.');
    expect(aspBusyMessage('API request failed: 429 Rate limit exceeded, retrying in 30s (https://api-v2.0xbow.io/association-set/leaves)'))
      .toBe('The ASP is busy. Try again in 30s.');
    expect(aspBusyMessage('API request failed: 403 Forbidden: Rate limit exceeded (https://api-v2.0xbow.io/labels/rejected)', 12_000))
      .toBe('The ASP is busy. Try again in 12s.');
    expect(aspBusyMessage('HTTP 403: Forbidden: {"message":"Rate limit exceeded","statusCode":403}'))
      .toBe('The ASP is busy. Try again in a minute.');
    expect(aspBusyMessage('Fast Relay: HTTP 429: {"statusCode":429,"message":"ThrottlerException: Too Many Requests"}')).toBeNull();
    expect(aspBusyMessage('API request failed: 403 Forbidden (https://api-v2.0xbow.io/x)')).toBeNull();
  });

  test('the error it throws is a rate limit to the rest of the app', () => {
    expect(isRateLimitError(new AspBackoffError(30_000))).toBe(true);
    expect(new AspBackoffError(30_000).message).toContain('30s');
  });

  test('a 403 is the throttle only when its body says so', () => {
    expect(isAspRateLimitResponse(429, null)).toBe(true);
    expect(isAspRateLimitResponse(403, '{"message":"Rate limit exceeded","statusCode":403}')).toBe(true);
    // The ASP's stricter limit on its heavier routes.
    expect(isAspRateLimitResponse(403, '{"message":"Rate limit exceeded for intensive operations"}')).toBe(true);
    expect(isAspRateLimitResponse(403, '{"message":"Forbidden"}')).toBe(false);
    // A 401 is the strict guard refusing for another reason, never the throttle.
    expect(isAspRateLimitResponse(401, '{"message":"Unauthorized","statusCode":401}')).toBe(false);
    expect(isAspRateLimitResponse(403, null)).toBe(false);
    expect(isAspRateLimitResponse(500, 'rate limit')).toBe(false);
  });
});

describe('policedFetch: no ASP request leaves during the window', () => {
  let previousMode: ReturnType<typeof getEgressMode>;
  beforeAll(() => { previousMode = getEgressMode(); setEgressMode('enforce'); });
  afterAll(() => setEgressMode(previousMode));
  afterEach(() => { aspBackoff.reset(); aspPacer.reset(); });

  test('after one throttle answer, every ASP call fails at once and nothing is sent', async () => {
    let sent = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => { sent += 1; return THROTTLE(); }) as typeof fetch;
    try {
      const first = await policedFetch('asp', ASP, `${ASP}/public-key`);
      // The caller still gets the server's own answer for the request that went out.
      expect(first.status).toBe(403);
      expect(await first.json()).toEqual({ message: 'Rate limit exceeded', error: 'Forbidden', statusCode: 403 });
      expect(sent).toBe(1);
      for (let i = 0; i < 10; i += 1) {
        const err = await policedFetch('asp', ASP, `${ASP}/public-key`).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(AspBackoffError);
        expect(isRateLimitError(err)).toBe(true);
      }
      expect(sent).toBe(1);
    } finally {
      globalThis.fetch = original;
    }
  });

  test('a request carrying React Native\'s AbortSignal (no throwIfAborted, no reason) is sent', async () => {
    let sent = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => { sent += 1; return Response.json({}); }) as typeof fetch;
    try {
      const { signal } = nativeSignal();
      expect((await policedFetch('asp', ASP, `${ASP}/public-key`, { signal })).status).toBe(200);
      expect(sent).toBe(1);
    } finally {
      globalThis.fetch = original;
    }
  });

  test('the relayer is not affected by the ASP window', async () => {
    let sent = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => { sent += 1; return THROTTLE(); }) as typeof fetch;
    try {
      await policedFetch('asp', ASP, `${ASP}/public-key`);
      globalThis.fetch = (async () => { sent += 1; return Response.json({}); }) as typeof fetch;
      await policedFetch('relayer', 'https://relayer.example', 'https://relayer.example/v1/details');
      expect(sent).toBe(2);
    } finally {
      globalThis.fetch = original;
    }
  });

  test('APIClient: a throttle fails every later call as a 429 without sending, and entrypoints remember their last answer', async () => {
    const api = new (loadApi().APIClient)();
    const ENTRYPOINTS = { pools: [{ poolId: 'p', chainId: '1', entrypoint: '0xCA1E072236D231130059eeA6Bfceb7F4e9a1F0C3' }] };
    const sent: string[] = [];
    let throttle = false;
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
      sent.push(String(input));
      return throttle ? THROTTLE() : Response.json(String(input).includes('entrypoints') ? ENTRYPOINTS : { labels: [] });
    }) as typeof fetch;
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      expect((await api.getEntrypoints()).pools).toHaveLength(1);
      // The entrypoint goes out in one spelling, lowercase.
      await api.getRejectedLabels('1', ENTRYPOINTS.pools[0].entrypoint);
      expect(sent[1]).toContain('entrypoint=0xca1e072236d231130059eea6bfceb7f4e9a1f0c3');

      throttle = true;
      now += 6 * 60_000; // past the entrypoints TTL
      // The refresh is throttled; the caller still gets the last good answer.
      expect((await api.getEntrypoints()).pools).toHaveLength(1);
      expect(sent).toHaveLength(3);
      // Inside the window: refused locally, as a rate limit, nothing sent.
      const err = await api.getRejectedLabels('1').catch((e: unknown) => e);
      expect(isRateLimitError(err)).toBe(true);
      expect((err as { statusCode?: number }).statusCode).toBe(429);
      expect((await api.getEntrypoints()).pools).toHaveLength(1);
      expect(sent).toHaveLength(3);
    } finally {
      globalThis.fetch = original;
      Date.now = realNow;
    }
  });

  test('APIClient: entrypoints are fetched on the grid only, every other caller reads the copy (PR #254 e2e)', async () => {
    const mod = loadApi();
    const api = new mod.APIClient();
    // The copy outlives the grid period, or a tick can find it still fresh,
    // skip, and leave the fetch to the next caller (a discovery pass, a form).
    expect(mod.ENTRYPOINTS_TTL_MS).toBeGreaterThan(mod.ENTRYPOINTS_GRID_MS);
    const ENTRYPOINTS = { pools: [{ poolId: 'p', chainId: '1', entrypoint: '0xCA1E072236D231130059eeA6Bfceb7F4e9a1F0C3' }] };
    let sent = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => { sent += 1; return Response.json(ENTRYPOINTS); }) as typeof fetch;
    const realNow = Date.now;
    let now = realNow();
    Date.now = () => now;
    try {
      await api.getEntrypoints({ refresh: true });
      expect(sent).toBe(1);
      for (let tick = 1; tick <= 3; tick += 1) {
        // Just before the next tick, the copy is a hair under the period old,
        // and a caller off the grid still reads it.
        now += mod.ENTRYPOINTS_GRID_MS - 5;
        await api.getEntrypoints();
        // A late timer: the tick lands just after a full period.
        now += 10;
        await api.getEntrypoints();
        expect(sent).toBe(tick);
        await api.getEntrypoints({ refresh: true });
        expect(sent).toBe(tick + 1);
        now -= 5;
      }
    } finally {
      globalThis.fetch = original;
      Date.now = realNow;
    }
  });

  test('a plain 403 does not open the window', async () => {
    let sent = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => { sent += 1; return new Response('{"message":"Forbidden"}', { status: 403 }); }) as typeof fetch;
    try {
      await policedFetch('asp', ASP, `${ASP}/public-key`);
      await policedFetch('asp', ASP, `${ASP}/public-key`);
      expect(sent).toBe(2);
      expect(aspBackoff.blockedForMs()).toBe(0);
    } finally {
      globalThis.fetch = original;
    }
  });
});

async function settle() {
  for (let i = 0; i < 30; i++) await Promise.resolve();
}

function fakeClock() {
  let time = 0;
  let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => time,
    setTimeout: (fn: () => void, ms: number) => { timers.set(++id, { at: time + ms, fn }); return id; },
    clearTimeout: (handle: unknown) => { timers.delete(handle as number); },
    pending: () => timers.size,
    async advance(ms: number, late = false) {
      const end = time + ms;
      if (late) time = end;
      await settle();
      while (true) {
        const first = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
        if (!first || first[1].at > end) break;
        time = Math.max(time, first[1].at);
        timers.delete(first[0]);
        first[1].fn();
        await settle();
      }
      time = end;
      await settle();
    },
  };
}

describe('production ASP pacing and fixed-grid recovery', () => {
  test('the lowest rank leaves first, in arrival order within a rank', async () => {
    const clock = fakeClock();
    const pacer = createAspPacer({ ...clock, firstGroup: 0 });
    const released: string[] = [];
    const requests = ([['first', 5], ['a', 5], ['history', 6], ['b', 5], ['snapshot', 1], ['leaves', 2], ['snapshot2', 1]] as const)
      .map(([name, rank]) => pacer.run(() => released.push(name), undefined, rank));
    await clock.advance(requests.length * ASP_PACE_MS);
    await Promise.all(requests);
    expect(released).toEqual(['first', 'snapshot', 'snapshot2', 'leaves', 'a', 'b', 'history']);
  });

  /** Runs one arrival plan through a pacer and returns every release time. */
  async function releaseTimes(plan: readonly { at: number; rank: number }[], firstGroup?: number) {
    const clock = fakeClock();
    const pacer = createAspPacer({ ...clock, firstGroup });
    const times: number[] = [];
    const runs: Promise<unknown>[] = [];
    for (const { at, rank } of plan) {
      await clock.advance(at - clock.now());
      runs.push(pacer.run(() => { times.push(clock.now()); }, undefined, rank));
    }
    await clock.advance(plan.length * ASP_PACE_MS + 1_000);
    await Promise.all(runs);
    return times;
  }
  const mostInOneSecond = (times: readonly number[]) =>
    Math.max(...times.map((from) => times.filter((t) => t >= from && t < from + 1_000).length));
  /** Deterministic, so a failure repeats. */
  const plans = Array.from({ length: 60 }, (_, seed) => {
    let state = seed + 1;
    const next = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
    return Array.from({ length: 70 }, () => ({ at: Math.floor(next() * 2_500), rank: Math.floor(next() * 7) }))
      .sort((x, y) => x.at - y.at);
  });

  test('the first group leaves at once, and the next request waits a full second', async () => {
    const times = await releaseTimes(Array.from({ length: 30 }, () => ({ at: 0, rank: 0 })));
    expect(times.slice(0, 20)).toEqual(Array(20).fill(0));
    expect(times.slice(20, 23)).toEqual([1_000, 1_050, 1_100]);
  });

  test('the large downloads and everything after them never skip the spacing', async () => {
    for (const rank of [1, 2, 5]) {
      const times = await releaseTimes(Array.from({ length: 5 }, () => ({ at: 0, rank })));
      expect(times).toEqual([0, 50, 100, 150, 200]);
    }
  });

  test('no one-second window exceeds the cap, whatever arrives when, for one tab or several on one address', async () => {
    const loads = await Promise.all(plans.map((plan) => releaseTimes(plan)));
    for (const times of loads) expect(mostInOneSecond(times)).toBeLessThanOrEqual(ASP_MAX_PER_SECOND);
    // Three tabs or people behind one address, loading together: still the ASP's 60 a second.
    for (let i = 0; i + 2 < loads.length; i += 3) {
      expect(mostInOneSecond([...loads[i], ...loads[i + 1], ...loads[i + 2]])).toBeLessThanOrEqual(60);
    }
  });

  test('the first group never delays a request: every release is as early as with spacing alone', async () => {
    for (const plan of plans) {
      const [grouped, spaced] = await Promise.all([releaseTimes(plan), releaseTimes(plan, 0)]);
      grouped.forEach((t, i) => expect(t).toBeLessThanOrEqual(spaced[i]));
    }
  });

  test('polls keep the spacing: tabs that fire at the same grid instant send 20 a second each', async () => {
    const load = Array.from({ length: 40 }, () => ({ at: 0, rank: 0 }));
    const poll = Array.from({ length: 40 }, () => ({ at: 120_000, rank: 0 }));
    const times = (await releaseTimes([...load, ...poll])).slice(40);
    expect(times.slice(0, 3)).toEqual([120_000, 120_050, 120_100]);
    expect(mostInOneSecond([...times, ...times, ...times])).toBeLessThanOrEqual(60);
  });

  test('a page load asks for notes and balances before charts, in the same order for every chain', () => {
    const pool = `entrypoint=${'0x'.padEnd(42, '1')}`;
    const share = 'asset=0xc246afb23482ff9596e9cee5f1f678efe0eb1ad6';
    const perChain = (id: number) => [
      `/global/public/events?page=1&perPage=1000&chainId=${id}`,
      `/${id}/public/event-snapshot/payload?include=deposits%2Ctransacts%2Cragequits%2Cnotes&${pool}`,
      `/${id}/public/event-snapshot/payload?include=leaves%2CkeystoreLeaves&${pool}`,
      `/${id}/public/event-snapshot/payload?include=leaves%2CkeystoreLeaves&sinceBlock=26553949&${pool}`,
      `/association-set/root?chainId=${id}&${pool}`,
      `/labels/rejected?chainId=${id}&${pool}`,
      `/association-set/leaves?chainId=${id}&${pool}`,
      `/${id}/public/nullifying-key-hashes?sinceId=0&${pool}`,
      `/${id}/public/viewing-keys?sinceId=0&${pool}`,
      `/${id}/public/yield-deposits?limit=5000`,
      `/${id}/public/ppusdc-rate-history?${share}&limit=5000`,
      `/global/public/events?page=2&perPage=1000&chainId=${id}`,
      `/${id}/public/asset-statistics`,
      `/${id}/public/ppusdc-rate-history?${share}&sinceId=1000&limit=5000`,
    ];
    for (const id of [1, 10, 56, 8453, 42161, 4114, 4663]) {
      expect(perChain(id).map(aspRequestRank)).toEqual([1, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 3, 6, 7]);
    }
    expect(['/global/public/entrypoints', '/global/public/token-prices', '/global/public/events?page=1&perPage=100',
      '/1/public/points/cohorts?limit=200', '/association-set/roots', '/association-set/all',
      '/global/public/keystore-registries', '/labels/decisions', '/public-key']
      .map(aspRequestRank)).toEqual([0, 0, 0, 2, 3, 3, 0, 3, 5]);
  });

  test('the second page of the state leaves goes ahead of work queued before it', async () => {
    const clock = fakeClock();
    const b = createAspBackoff(clock);
    const pacer = createAspPacer(clock);
    const transport = createEgressFetch(b, pacer);
    const original = globalThis.fetch;
    const sent: string[] = [];
    const get = (path: string) => transport.policedFetch('asp', ASP, `${ASP}${path}`);
    globalThis.fetch = (async (url) => { sent.push(String(url).slice(ASP.length)); return Response.json({}); }) as typeof fetch;
    const second = '/1/public/event-snapshot/payload?include=leaves%2CkeystoreLeaves&sinceBlock=26553949';
    try {
      const queued = [10, 56, 8453, 42161, 4114, 4663].flatMap((id) => [
        get(`/association-set/leaves?chainId=${id}`),
        get(`/${id}/public/viewing-keys?sinceId=0`),
        get(`/${id}/public/asset-statistics/all`),
      ]);
      await clock.advance(2 * ASP_PACE_MS);
      const before = sent.length;
      queued.push(get(second));
      await clock.advance(30 * ASP_PACE_MS);
      await Promise.all(queued);
      expect(sent.indexOf(second)).toBe(before);
    } finally {
      transport.stopAspRequests(); b.reset(); globalThis.fetch = original;
    }
  });

  test('a hold keeps back the large downloads until the answer settles', async () => {
    for (const settleAnswer of ['resolve', 'reject'] as const) {
      const clock = fakeClock();
      const pacer = createAspPacer({ ...clock, firstGroup: 2 });
      const released: [string, number][] = [];
      const send = (name: string, rank: number) => pacer.run(() => { released.push([name, clock.now()]); }, undefined, rank);
      let end = { resolve: () => {}, reject: () => {} };
      pacer.holdUntil(new Promise<void>((resolve, reject) => { end = { resolve, reject: () => reject(new Error('404')) }; }), 5_000);
      const runs = [send('registries', 0), send('prices', 0), send('events', 1), send('snapshot', 2), send('history', 7)];
      await clock.advance(1_500);
      expect(released).toEqual([['registries', 0], ['prices', 0], ['events', 2 * ASP_PACE_MS]]);
      // A user's own request never waits for the hold.
      runs.push(send('user', 0));
      await clock.advance(ASP_PACE_MS);
      expect(released.map(([name]) => name)).toEqual(['registries', 'prices', 'events', 'user']);
      end[settleAnswer]();
      await settle();
      await clock.advance(2 * ASP_PACE_MS);
      await Promise.all(runs);
      expect(released.slice(4).map(([name]) => name)).toEqual(['snapshot', 'history']);
      expect(released[5][1] - released[4][1]).toBeGreaterThanOrEqual(ASP_PACE_MS);
      expect(clock.pending()).toBe(0);
    }
  });

  test('a hold ends after its limit, and a reset ends it at once', async () => {
    const clock = fakeClock();
    const pacer = createAspPacer({ ...clock, firstGroup: 0 });
    const never = new Promise<void>(() => {});
    const released: number[] = [];
    pacer.holdUntil(never, 5_000);
    const held = pacer.run(() => { released.push(clock.now()); }, undefined, 2);
    await clock.advance(4_999);
    expect(released).toEqual([]);
    await clock.advance(1);
    await held;
    expect(released).toEqual([5_000]);
    pacer.holdUntil(never, 5_000);
    pacer.reset();
    await pacer.run(() => { released.push(clock.now()); }, undefined, 2);
    expect(released).toEqual([5_000, 5_000]);
    expect(clock.pending()).toBe(0);
  });

  test('63 concurrent releases are FIFO; late timers cannot create a burst', async () => {
    const clock = fakeClock();
    const pacer = createAspPacer(clock);
    const released: [number, number][] = [];
    const pending = Array.from({ length: 63 }, (_, i) => pacer.wait().then(() => { released.push([i, clock.now()]); }));
    await settle();
    await clock.advance(1_000, true);
    expect(released).toHaveLength(2);
    await clock.advance(63 * ASP_PACE_MS);
    await Promise.all(pending);
    expect(released.map(([i]) => i)).toEqual(Array.from({ length: 63 }, (_, i) => i));
    for (let i = 1; i < released.length; i++) expect(released[i][1] - released[i - 1][1]).toBeGreaterThanOrEqual(ASP_PACE_MS);
    expect(clock.pending()).toBe(0);
  });

  test('aborts remove queued work immediately, reset cancels sleepers, and the queue is bounded', async () => {
    const clock = fakeClock();
    const pacer = createAspPacer(clock);
    await pacer.wait();
    const abort = new AbortController();
    const waiting = pacer.wait(abort.signal).catch(e => e);
    abort.abort();
    expect((await waiting).name).toBe('AbortError');
    expect(clock.pending()).toBe(0);
    const pending = Array.from({ length: ASP_MAX_PENDING }, () => pacer.wait().catch(e => e));
    await expect(pacer.wait()).rejects.toThrow('queue is full');
    pacer.reset();
    expect((await Promise.all(pending)).every(e => e instanceof Error)).toBe(true);
    expect(clock.pending()).toBe(0);
    await pacer.wait();
  });

  test('with React Native\'s AbortSignal, an abort still rejects as an AbortError, queued or before queueing', async () => {
    const clock = fakeClock();
    const pacer = createAspPacer(clock);
    await pacer.wait();
    const queued = nativeSignal();
    const waiting = pacer.wait(queued.signal).catch(e => e);
    queued.abort();
    expect((await waiting).name).toBe('AbortError');
    const early = nativeSignal();
    early.abort();
    expect((await pacer.wait(early.signal).catch(e => e)).name).toBe('AbortError');
    expect(clock.pending()).toBe(0);
  });

  test('only one probe is in flight; a slow current probe succeeds and an old-window probe cannot close a new window', async () => {
    const clock = fakeClock();
    const b = createAspBackoff(clock);
    let ended = 0;
    b.onWindowEnd(() => { ended++; });
    b.recordRateLimited(0);
    const first = b.beginProbe()!;
    expect(first).toBeDefined();
    await clock.advance(30_000);
    expect(b.beginProbe()).toBeUndefined();
    b.finishProbe(first, true);
    expect(b.blockedForMs()).toBe(0);
    expect(ended).toBe(1);
    b.recordRateLimited(clock.now());
    const old = b.beginProbe()!;
    await clock.advance(60_000);
    b.recordRateLimited(clock.now());
    b.finishProbe(old, true);
    expect(b.blockedForMs()).toBe(110_000);
    b.reset();
    expect(clock.pending()).toBe(0);
  });

  test('a throttled probe does not add a strike or allow ordinary calls through', async () => {
    const clock = fakeClock();
    const b = createAspBackoff(clock);
    b.recordRateLimited(0);
    const ticket = b.beginProbe()!;
    b.finishProbe(ticket, false);
    expect(b.beginProbe()).toBeUndefined();
    expect(() => b.assertOpen()).toThrow('ASP rate limit exceeded');
    await clock.advance(15_000);
    expect(b.beginProbe()).toBeDefined();
    expect(b.blockedForMs()).toBe(45_000);
    b.reset();
  });

  test('real transport handles 403, flushes a grid burst, refuses user calls, and recovers via its dedicated probe', async () => {
    const clock = fakeClock();
    const b = createAspBackoff(clock);
    const pacer = createAspPacer(clock);
    const transport = createEgressFetch(b, pacer);
    const original = globalThis.fetch;
    let throttle = true;
    const sent: { url: string; at: number }[] = [];
    let ends = 0;
    b.onWindowEnd(() => { ends++; });
    globalThis.fetch = (async (url) => {
      sent.push({ url: String(url), at: clock.now() });
      return throttle ? THROTTLE() : Response.json({ publicKey: 'public' });
    }) as typeof fetch;
    try {
      const pending = Array.from({ length: 63 }, () => transport.policedFetch('asp', ASP, `${ASP}/public-key`).catch(e => e));
      const responses = await Promise.all(pending);
      expect(responses[0].status).toBe(403);
      expect(responses.slice(1).every(e => e instanceof AspBackoffError)).toBe(true);
      expect(sent).toHaveLength(1);
      await clock.advance(15_000);
      // Even at a probe-eligible instant the user's call cannot schedule traffic.
      await expect(transport.policedFetch('asp', ASP, `${ASP}/public-key`)).rejects.toBeInstanceOf(AspBackoffError);
      await transport.probeAsp(ASP);
      expect(b.blockedForMs()).toBe(45_000);
      throttle = false;
      await clock.advance(15_000);
      await transport.probeAsp(ASP);
      expect(ends).toBe(1);
      expect(b.blockedForMs()).toBe(0);
      const next = transport.policedFetch('asp', ASP, `${ASP}/public-key`);
      await clock.advance(ASP_PACE_MS);
      expect((await next).ok).toBe(true);
      expect(sent.map(s => s.at)).toEqual([0, 15_000, 30_000, 30_050]);
    } finally {
      transport.stopAspRequests(); b.reset(); globalThis.fetch = original;
    }
  });

  test('transport stop cancels queued work and timers; restarting preserves the release gap and server backoff', async () => {
    const clock = fakeClock();
    const b = createAspBackoff(clock);
    const pacer = createAspPacer(clock);
    const transport = createEgressFetch(b, pacer);
    const original = globalThis.fetch;
    let sent = 0;
    globalThis.fetch = (async () => { sent++; return Response.json({}); }) as typeof fetch;
    try {
      await transport.policedFetch('asp', ASP, `${ASP}/public-key`);
      const queued = transport.policedFetch('asp', ASP, `${ASP}/public-key`).catch(e => e);
      transport.stopAspRequests();
      expect(await queued).toBeInstanceOf(Error);
      expect(clock.pending()).toBe(0);
      transport.startAspRequests();
      const next = transport.policedFetch('asp', ASP, `${ASP}/public-key`);
      await clock.advance(ASP_PACE_MS - 1);
      expect(sent).toBe(1);
      await clock.advance(1);
      await next;
      b.recordRateLimited(clock.now());
      transport.stopAspRequests();
      expect(clock.pending()).toBe(0);
      transport.startAspRequests();
      await expect(transport.policedFetch('asp', ASP, `${ASP}/public-key`)).rejects.toBeInstanceOf(AspBackoffError);
    } finally {
      transport.stopAspRequests(); b.reset(); globalThis.fetch = original;
    }
  });
});

describe('the ASP request deadline over Tor', () => {
  // The deadline starts when the request is made, and the page's first
  // requests wait for the Tor client to start: over Tor it is an RPC call's.
  async function deadlines(tor: Pick<typeof torFetch, 'rpcTimeoutMs'>): Promise<number[]> {
    const delays: number[] = [];
    const realSetTimeout = globalThis.setTimeout;
    const realFetch = globalThis.fetch;
    // Only a request deadline is recorded and held back; the pacer's own
    // short timers run as usual.
    globalThis.setTimeout = ((handler: () => void, ms?: number) => {
      if ((ms ?? 0) < 45_000) return realSetTimeout(handler, ms);
      delays.push(ms ?? 0);
      return realSetTimeout(() => {}, 0);
    }) as typeof setTimeout;
    globalThis.fetch = (async () => Response.json({})) as typeof fetch;
    try {
      await new (loadApi(tor).APIClient)().getGlobalStatistics().catch(() => undefined);
    } finally {
      globalThis.setTimeout = realSetTimeout;
      globalThis.fetch = realFetch;
    }
    return delays;
  }

  test('is 45 s direct and the raised RPC deadline while Tor is in force', async () => {
    expect(await deadlines(torFetch)).toContain(45_000);
    const raised = await deadlines({ rpcTimeoutMs: (ms) => Math.max(ms ?? 0, torFetch.TOR_RPC_TIMEOUT_MS) });
    expect(raised).toContain(torFetch.TOR_RPC_TIMEOUT_MS);
    expect(raised).not.toContain(45_000);
  });
});

// The device's HTTP cache outlives the page, and the ASP's ETags carry a feed's last row id: a stored one sent
// after a reload tells the ASP when this device last synced. The ASP's feeds also allow
// `stale-while-revalidate=300`, which would serve a poll the previous poll's body.
describe('the HTTP cache never links a page load to an earlier one', () => {
  const RELAYER = 'https://relayer.example';
  const FEED = `${ASP}/1/public/viewing-keys?sinceId=0`;
  const realFetch = globalThis.fetch;
  const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let sent: { cache?: RequestCache; headers: Record<string, string> }[] = [];
  let answer: () => Response = () => Response.json({});
  /** A new transport is what a page load starts with. */
  const pageLoad = () => createEgressFetch(createAspBackoff(), createAspPacer({ paceMs: 0 }));
  beforeAll(() => {
    globalThis.fetch = (async (_url, init) => {
      sent.push({ cache: init?.cache, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
      return answer();
    }) as typeof fetch;
  });
  afterEach(() => {
    sent = [];
    answer = () => Response.json({});
    if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
    else delete (globalThis as { navigator?: unknown }).navigator;
  });
  afterAll(() => { globalThis.fetch = realFetch; });

  test('each page load reads a URL past the cache once, then asks the server every time', async () => {
    for (let load = 0; load < 2; load += 1) {
      const page = pageLoad();
      await page.policedFetch('asp', ASP, FEED);
      await page.policedFetch('asp', ASP, FEED);
      await page.policedFetch('asp', ASP, `${ASP}/global/public/statistics`);
    }
    expect(sent.map((s) => s.cache)).toEqual(['reload', 'no-cache', 'reload', 'reload', 'no-cache', 'reload']);
    // A header here would cost every read a CORS preflight.
    for (const { headers } of sent) expect(headers).toEqual({});
  });

  test('a failed first read leaves the older copy in the cache, so the next read still ignores it', async () => {
    const page = pageLoad();
    answer = () => new Response('', { status: 503 });
    await page.policedFetch('asp', ASP, FEED);
    answer = () => Response.json({});
    await page.policedFetch('asp', ASP, FEED);
    await page.policedFetch('asp', ASP, FEED);
    expect(sent.map((s) => s.cache)).toEqual(['reload', 'reload', 'no-cache']);
  });

  test('native fetch, which ignores `cache`, gets the same rule as headers', async () => {
    Object.defineProperty(globalThis, 'navigator', { value: { product: 'ReactNative' }, configurable: true });
    const page = pageLoad();
    await page.policedFetch('asp', ASP, FEED);
    await page.policedFetch('asp', ASP, FEED);
    expect(sent).toEqual([
      { cache: undefined, headers: { 'cache-control': 'no-cache', 'if-none-match': '"0"' } },
      { cache: undefined, headers: { 'cache-control': 'max-age=0' } },
    ]);
  });

  test('relayer requests keep the default mode', async () => {
    const page = pageLoad();
    await page.policedFetch('relayer', RELAYER, `${RELAYER}/v1/details`);
    expect(sent).toEqual([{ cache: undefined, headers: {} }]);
  });
});
