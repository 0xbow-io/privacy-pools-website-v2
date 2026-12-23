import { describe, expect, test } from 'bun:test';
import { createApiCache } from '../api-cache';

const URL_A = 'https://api-v2.0xbow.io/1/public/points/epochs';

/** A stand-in for the API: counts what reaches it, and answers when told to. */
function api(status = 200) {
  const state = { hits: 0, status, gate: Promise.resolve() as Promise<void>, fail: false };
  const request = (url = URL_A, { method = 'GET', asset }: { method?: string; asset?: string } = {}) => {
    const seen: { fulfilled?: any; aborted?: string; fellBack?: boolean } = {};
    const route = {
      request: () => ({ url: () => url, method: () => method, headers: () => (asset ? { 'x-asset': asset } : {}) }),
      fetch: async () => {
        state.hits += 1;
        const hit = state.hits;
        await state.gate;
        if (state.fail) throw new Error('socket closed');
        return {
          status: () => state.status,
          headers: () => ({ 'content-type': 'application/json', 'content-encoding': 'br', 'content-length': '9' }),
          body: async () => Buffer.from(`answer ${hit}`),
          dispose: async () => {},
        };
      },
      fulfill: async (answer: any) => { seen.fulfilled = answer; },
      abort: async (reason: string) => { seen.aborted = reason; },
      fallback: async () => { seen.fellBack = true; },
    };
    return { route: route as any, seen };
  };
  return { state, request };
}

describe('smoke API cache', () => {
  test('a repeated GET is answered from memory until it expires', async () => {
    let now = 0;
    const { state, request } = api();
    const cache = createApiCache(60_000, () => now);
    const ask = async () => { const r = request(); await cache.handle(r.route); return String(r.seen.fulfilled.body); };
    expect([await ask(), await ask()]).toEqual(['answer 1', 'answer 1']);
    now = 60_000;
    expect(await ask()).toBe('answer 2');
    expect(state.hits).toBe(2);
    expect(cache.counts).toEqual({ fetched: 2, fromMemory: 1, uncached: 0 });
  });

  test('requests for a URL that is still loading wait for that one fetch', async () => {
    const { state, request } = api();
    let open = () => {};
    state.gate = new Promise((resolve) => { open = resolve; });
    const cache = createApiCache();
    const asked = [request(), request(), request()];
    const done = asked.map((r) => cache.handle(r.route));
    open();
    await Promise.all(done);
    expect(state.hits).toBe(1);
    expect(asked.map((r) => String(r.seen.fulfilled.body))).toEqual(['answer 1', 'answer 1', 'answer 1']);
  });

  test('an error answer reaches the page and is not kept', async () => {
    const { state, request } = api(502);
    const cache = createApiCache();
    const first = request();
    await cache.handle(first.route);
    expect(first.seen.fulfilled.status).toBe(502);
    state.status = 200;
    const second = request();
    await cache.handle(second.route);
    expect(second.seen.fulfilled.status).toBe(200);
    expect(state.hits).toBe(2);
  });

  test('a failed fetch is a failed request, and the next one asks again', async () => {
    const { state, request } = api();
    state.fail = true;
    const cache = createApiCache();
    const first = request();
    await cache.handle(first.route);
    expect(first.seen.aborted).toBe('failed');
    state.fail = false;
    const second = request();
    await cache.handle(second.route);
    expect(second.seen.fulfilled.status).toBe(200);
  });

  test('the asset header and the query are part of the key', async () => {
    const { state, request } = api();
    const cache = createApiCache();
    for (const r of [request(URL_A, { asset: '0xa' }), request(URL_A, { asset: '0xb' }), request(`${URL_A}?page=2`)]) await cache.handle(r.route);
    expect(state.hits).toBe(3);
  });

  test('other methods are left alone', async () => {
    const { state, request } = api();
    const cache = createApiCache();
    const post = request(URL_A, { method: 'POST' });
    await cache.handle(post.route);
    expect(post.seen.fellBack).toBe(true);
    expect(state.hits).toBe(0);
  });

  test('the encoding headers of the decoded body are dropped', async () => {
    const { request } = api();
    const r = request();
    await createApiCache().handle(r.route);
    expect(r.seen.fulfilled.headers).toEqual({ 'content-type': 'application/json' });
  });
});
