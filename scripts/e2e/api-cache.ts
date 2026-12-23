// @ts-nocheck - drives a real browser with real playwright types.
//
// Browser smokes open many fresh pages, and every page load asks the prod API
// for the same start-up data. On 2026-12-23 five CI runs at once sent it 3,900
// requests a minute, 96% of them repeats (DEV-927).
//
// This answers a repeated GET from memory for a minute. The first answer still
// comes from the real API, so a smoke keeps reading real prod data.
import type { BrowserContext, Route } from 'playwright';

const API = 'https://api-v2.0xbow.io';
const TTL_MS = 60_000;
const FETCH_TIMEOUT_MS = 60_000;

type Answer = { status: number; headers: Record<string, string>; body: Buffer };

export function createApiCache(ttlMs = TTL_MS, now: () => number = Date.now) {
  const entries = new Map<string, { answer: Promise<Answer>; expires: number }>();
  const counts = { fetched: 0, fromMemory: 0, uncached: 0 };

  async function read(route: Route): Promise<Answer> {
    const response = await route.fetch({ timeout: FETCH_TIMEOUT_MS });
    const body = await response.body();
    const headers = { ...response.headers() };
    // The body is already decoded.
    delete headers['content-encoding'];
    delete headers['content-length'];
    const answer = { status: response.status(), headers, body };
    await response.dispose().catch(() => {});
    return answer;
  }

  async function handle(route: Route): Promise<void> {
    const request = route.request();
    if (request.method() !== 'GET') {
      counts.uncached += 1;
      return route.fallback();
    }
    // asset-statistics names its asset in a header, not in the URL.
    const key = `${request.url()} ${request.headers()['x-asset'] ?? ''}`;
    let entry = entries.get(key);
    if (entry && entry.expires > now()) {
      counts.fromMemory += 1;
    } else {
      counts.fetched += 1;
      // No expiry while it loads: later requests for this URL wait for it.
      const loading = { answer: read(route), expires: Infinity };
      entry = loading;
      entries.set(key, loading);
      const drop = () => { if (entries.get(key) === loading) entries.delete(key); };
      loading.answer.then(({ status }) => {
        if (status >= 200 && status < 300) loading.expires = now() + ttlMs;
        else drop();
      }, drop);
    }
    let answer: Answer;
    try {
      answer = await entry.answer;
    } catch {
      // As the page would see it without the cache: a failed request.
      return route.abort('failed').catch(() => {});
    }
    // The page may have moved on while it waited.
    await route.fulfill(answer).catch(() => {});
  }

  return {
    counts,
    handle,
    install: (context: BrowserContext) => context.route(`${API}/**`, handle),
    report: () => `API requests: ${counts.fetched} fetched, ${counts.fromMemory} from memory, ${counts.uncached} not cacheable`,
  };
}

const shared = createApiCache();
let reporting = false;

/** Cache this context's API reads, and print the counts when the process ends. */
export async function cacheApiReads(context: BrowserContext): Promise<void> {
  if (!reporting) {
    reporting = true;
    process.on('exit', () => console.log(shared.report()));
  }
  await shared.install(context);
}
