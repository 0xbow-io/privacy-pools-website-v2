import { afterEach, describe, expect, test } from 'bun:test';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { startApiCache } from '../api-cache';

const PATH = '/1/public/points/epochs';
const open: { close: () => unknown }[] = [];
afterEach(() => { open.splice(0).forEach((s) => s.close()); });

/** A local stand-in for the API that counts what reaches it, and a cache in front of it. */
async function setup() {
  const state = { hits: 0, status: 200, gate: Promise.resolve() as Promise<void>, drop: false, now: 0 };
  const server = createServer(async (req, res) => {
    state.hits += 1;
    const body = gzipSync(`answer ${state.hits} ${req.headers['x-asset'] ?? ''}`.trim());
    await state.gate;
    if (state.drop) return void res.destroy();
    res.writeHead(state.status, { 'content-encoding': 'gzip', 'access-control-allow-origin': '*' }).end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const cache = await startApiCache({ api: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ttlMs: 60_000, now: () => state.now });
  open.push(server, cache);
  const get = async (path = PATH, asset?: string) => {
    const res = await fetch(cache.url + path, { headers: asset ? { 'x-asset': asset } : {} });
    return { status: res.status, cors: res.headers.get('access-control-allow-origin'), text: await res.text() };
  };
  return { state, cache, get };
}

describe('smoke API cache', () => {
  test('a repeated GET is answered from memory until it expires', async () => {
    const { state, cache, get } = await setup();
    expect(await get()).toEqual({ status: 200, cors: '*', text: 'answer 1' });
    expect((await get()).text).toBe('answer 1');
    state.now = 60_000;
    expect((await get()).text).toBe('answer 2');
    expect(cache.counts).toEqual({ fetched: 2, fromMemory: 1 });
  });

  test('requests for a URL that is still loading wait for that one fetch', async () => {
    const { state, get } = await setup();
    let release = () => {};
    state.gate = new Promise((resolve) => { release = resolve; });
    const asked = [get(), get(), get()];
    setTimeout(release, 50);
    expect((await Promise.all(asked)).map((a) => a.text)).toEqual(['answer 1', 'answer 1', 'answer 1']);
    expect(state.hits).toBe(1);
  });

  test('an error answer reaches the page and is not kept', async () => {
    const { state, get } = await setup();
    state.status = 502;
    expect((await get()).status).toBe(502);
    state.status = 200;
    expect(await get()).toMatchObject({ status: 200, text: 'answer 2' });
  });

  test('a failed fetch is a failed request, and the next one asks again', async () => {
    const { state, get } = await setup();
    state.drop = true;
    expect(await get().then(() => 'answered', () => 'failed')).toBe('failed');
    state.drop = false;
    expect((await get()).status).toBe(200);
  });

  test('the asset header and the query are part of the key', async () => {
    const { cache, get } = await setup();
    expect((await get(PATH, '0xa')).text).toBe('answer 1 0xa');
    expect((await get(PATH, '0xb')).text).toBe('answer 2 0xb');
    expect((await get(`${PATH}?page=2`)).text).toBe('answer 3');
    expect(cache.counts.fetched).toBe(3);
  });
});
