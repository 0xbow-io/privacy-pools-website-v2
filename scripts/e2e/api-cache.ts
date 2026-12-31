// @ts-nocheck - drives a real browser with real playwright types.
//
// Browser smokes open many fresh pages, and every page load asks the prod API
// for the same start-up data. On 2026-12-23 five CI runs at once sent it 3,900
// requests a minute, 96% of them repeats (DEV-927).
//
// This is a small local server that fetches each URL once and answers repeats
// from memory for a minute. The first answer still comes from the real API, so a
// smoke keeps reading real prod data. run-all.ts starts one for all its smokes
// and names it in SMOKE_API_CACHE. A script run on its own starts its own.
import { createServer } from 'node:http';
import type { BrowserContext } from 'playwright';

const API = 'https://api-v2.0xbow.io';
const TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 60_000;
// All the API is told about the page's request. asset-statistics names its asset
// in a header, not in the URL, so that header is part of the key too.
const FORWARDED = ['accept', 'origin', 'user-agent', 'x-asset'];

type Answer = { status: number; headers: Record<string, string>; body: Buffer };

export async function startApiCache({ api = API, ttlMs = TTL_MS, now = Date.now } = {}) {
  const entries = new Map<string, { answer: Promise<Answer>; expires: number }>();
  const counts = { fetched: 0, fromMemory: 0 };

  async function read(path: string, headers: Record<string, string>): Promise<Answer> {
    const response = await fetch(`${api}${path}`, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    const kept = Object.fromEntries(response.headers);
    // The body is already decoded, and this connection is not the API's.
    for (const name of ['content-encoding', 'content-length', 'transfer-encoding', 'connection']) delete kept[name];
    return { status: response.status, headers: kept, body: Buffer.from(await response.arrayBuffer()) };
  }

  function answerFor(path: string, headers: Record<string, string>): Promise<Answer> {
    const key = `${path} ${headers['x-asset'] ?? ''}`;
    const known = entries.get(key);
    if (known && known.expires > now()) {
      counts.fromMemory += 1;
      return known.answer;
    }
    counts.fetched += 1;
    // No expiry while it loads: later requests for this URL wait for it.
    const entry = { answer: read(path, headers), expires: Infinity };
    entries.set(key, entry);
    const drop = () => { if (entries.get(key) === entry) entries.delete(key); };
    entry.answer.then(({ status }) => {
      if (status >= 200 && status < 300) entry.expires = now() + ttlMs;
      else drop();
    }, drop);
    return entry.answer;
  }

  const server = createServer(async (req, res) => {
    const headers = Object.fromEntries(FORWARDED.flatMap((name) => (req.headers[name] ? [[name, String(req.headers[name])]] : [])));
    try {
      const { status, headers: answered, body } = await answerFor(req.url, headers);
      res.writeHead(status, answered).end(body);
    } catch {
      // The page sees what it would without the cache: a failed request. Destroy
      // the socket, because bun answers an empty 200 when `res` is destroyed late.
      req.socket.destroy();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    counts,
    report: () => `API requests: ${counts.fetched} fetched, ${counts.fromMemory} from memory`,
    close: () => server.close(),
  };
}

let own: Promise<string> | undefined;
function cacheUrl(): Promise<string> {
  own ??= startApiCache().then((cache) => {
    process.on('exit', () => console.log(cache.report()));
    return cache.url;
  });
  return own;
}

/** Send this context's API reads through the cache. Other methods go out as before. */
export async function cacheApiReads(context: BrowserContext): Promise<void> {
  const cache = process.env.SMOKE_API_CACHE || (await cacheUrl());
  await context.route(`${API}/**`, async (route) => {
    const request = route.request();
    if (request.method() !== 'GET') return route.fallback();
    try {
      const response = await route.fetch({ url: cache + request.url().slice(API.length), timeout: FETCH_TIMEOUT_MS + 5_000 });
      await route.fulfill({ response });
    } catch {
      // A failed read, or a page that moved on meanwhile and has no route left.
      await route.abort('failed').catch(() => {});
    }
  });
}
