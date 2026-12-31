import { describe, expect, test } from 'bun:test';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import * as viem from 'viem';
import * as abortSignal from '../abort-signal';
import * as policy from '../egress-policy';
import * as settings from '../../config/tor';
import * as harness from '@0xbow/anon-rpc-rs-browser-harness';

const MAINNET = 'https://mainnet.example/';
const ENV_MAINNET = 'https://env-mainnet.example/';
const ENV_SEPOLIA = 'https://env-sepolia.example/';
const GATEWAY = `127.0.0.1:12298:u${Buffer.from([0x12, 0x20, ...new Array(32).fill(0)]).toString('base64url')}`;
const root = new URL('../../', import.meta.url);
const source = (path: string) => readFileSync(new URL(path, root), 'utf8');
function load(path: string, env: Record<string, unknown>) {
  const exports: Record<string, unknown> = {};
  const code = ts.transpileModule(source(path), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('exports', ...Object.keys(env), code)(exports, ...Object.values(env));
  return exports;
}
function storage() {
  const entries = new Map<string, string>();
  return { entries, getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); } };
}
function config(gateway: string, store = storage()) {
  return load('config/tor.ts', { process: { env: { EXPO_PUBLIC_TOR_GATEWAY: gateway } }, window: { localStorage: store } }) as typeof settings;
}

// Compile isolated modules so neither browser globals nor module mocks leak into other tests.
function transport(active: boolean, importer: () => unknown, options: {
  timeoutSignal?: (ms: number) => AbortSignal;
  mainnetInChainList?: boolean;
  chainUrls?: Record<number, string>;
  customRpcUrls?: Record<number, string>;
  cores?: number;
  device?: boolean;
  provider?: settings.TorProviderId;
} = {}) {
  let imports = 0;
  const errors = load('services/tor-errors.ts', {});
  const groups = load('services/tor-groups.ts', { require: (name: string) => { if (name === 'viem') return viem; throw new Error(`Unexpected dependency ${name}`); } }) as typeof import('../tor-groups');
  const tor = load('services/tor-fetch.ts', { navigator: { hardwareConcurrency: options.cores ?? 4 }, require(name: string) {
    if (name === '@/services/tor-errors') return errors;
    if (name === '@/services/tor-groups') return groups;
    if (name === '@0xbow/anon-rpc-rs-react-native') { imports++; return { isTorExitFailure: harness.isTorExitFailure, ...importer() as object }; }
    if (name === '@/services/abort-signal') return options.timeoutSignal ? { ...abortSignal, timeoutSignal: options.timeoutSignal } : abortSignal;
    if (name === '@/config/tor') return { ...settings, TOR_IN_FORCE: active, TOR_ON_DEVICE: options.device ?? false, ACTIVE_TOR_SETTINGS: { enabled: active, gatewayUrl: GATEWAY, provider: options.provider ?? 'tor' } };
    if (name === '@/services/egress-policy') return policy;
    if (name === '@/config/chains') return { getChainConfig: (id: number) => options.chainUrls?.[id] ? { rpcUrl: options.chainUrls[id] }
      : id === 1 && options.mainnetInChainList !== false ? { rpcUrl: MAINNET } : undefined };
    if (name === '@/config/custom-rpc') return { activeCustomRpcUrl: (id: number) => options.customRpcUrls?.[id] };
    if (name === '@/config/env') return { MAINNET_RPC_URL: ENV_MAINNET, SEPOLIA_RPC_URL: ENV_SEPOLIA };
    if (name === '@0xbow/anon-rpc-rs-browser-harness') { imports++; return { ...harness, ...importer() as object }; }
    throw new Error(`Unexpected dependency ${name}`);
  } }) as typeof import('../tor-fetch');
  const { policedHttp, policedFallback } = load('services/egress-transport.ts', { require(name: string) {
    if (name === 'viem') return viem;
    if (name === '@/services/egress-policy') return policy;
    if (name === '@/services/tor-fetch') return tor;
    if (name === '@/services/tor-groups') return groups;
    throw new Error(`Unexpected dependency ${name}`);
  } }) as typeof import('../egress-transport');
  return { tor, groups, policedHttp, policedFallback, imports: () => imports };
}

describe('Tor configuration', () => {
  test('suggestion initializes after validation dependencies, even for invalid deployment values', () => {
    expect(config('').SUGGESTED_TOR_GATEWAY).toBe('');
    expect(config('bad').SUGGESTED_TOR_GATEWAY).toBe('');
    expect(config(` ${GATEWAY} `).SUGGESTED_TOR_GATEWAY).toBe(GATEWAY);
  });

  test('invalid stored gateways cannot activate Tor or be written as enabled', () => {
    for (const gatewayUrl of ['', 'https://example.com', GATEWAY.replace('12298', '65536'), GATEWAY.replace('127.0.0.1', '999.0.0.1'), GATEWAY.replace('uEi', 'uAA')]) {
      const store = storage();
      store.setItem(settings.TOR_STORAGE_KEY, JSON.stringify({ enabled: true, gatewayUrl, provider: 'tor' as const }));
      const loaded = config('', store);
      expect(loaded.ACTIVE_TOR_SETTINGS).toEqual(loaded.TOR_OFF);
      expect(loaded.TOR_IN_FORCE).toBe(false);
      expect(settings.torActive({ enabled: true, gatewayUrl, provider: 'tor' as const })).toBe(false);
      expect(settings.writeTorSettings(store, { enabled: true, gatewayUrl, provider: 'tor' as const })).toBe(false);
    }
    for (const raw of [null, 'bad', '[]', 'null', '{"enabled":true}']) expect(settings.parseTorSettings(raw)).toEqual(settings.TOR_OFF);
  });

  test('valid KPS settings round-trip and disabled settings remove the key', () => {
    const store = storage();
    expect(settings.validateTorGateway(GATEWAY.replace('127.0.0.1', '[::1]')).ok).toBe(true);
    expect(settings.writeTorSettings(store, { enabled: true, gatewayUrl: GATEWAY, provider: 'tor' })).toBe(true);
    expect(config('', store).TOR_IN_FORCE).toBe(true);
    expect(settings.readTorSettings(store)).toEqual({ enabled: true, gatewayUrl: GATEWAY, provider: 'tor' });
    expect(settings.writeTorSettings(store, settings.TOR_OFF)).toBe(true);
    expect(store.entries.size).toBe(0);
    expect(settings.writeTorSettings(null, settings.TOR_OFF)).toBe(false);
    const refusing = { getItem: () => null, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
    expect(settings.writeTorSettings(refusing, { enabled: true, gatewayUrl: GATEWAY, provider: 'tor' })).toBe(false);
    expect(settings.writeTorSettings(refusing, settings.TOR_OFF)).toBe(false);
  });

  test('an entry an earlier build saved for Tor keeps Tor on, with its gateway; an unknown provider turns Tor off', () => {
    for (const saved of [{}, { provider: 'tor-js' }]) {
      const legacy = storage();
      legacy.setItem(settings.TOR_STORAGE_KEY, JSON.stringify({ enabled: true, gatewayUrl: GATEWAY, ...saved }));
      expect(config('', legacy).ACTIVE_TOR_SETTINGS).toEqual({ enabled: true, gatewayUrl: GATEWAY, provider: 'tor' });
      expect(config('', legacy).TOR_IN_FORCE).toBe(true);
      // A gateway this build would refuse still turns it off.
      legacy.setItem(settings.TOR_STORAGE_KEY, JSON.stringify({ enabled: true, gatewayUrl: '', ...saved }));
      expect(config('', legacy).TOR_IN_FORCE).toBe(false);
    }
    for (const provider of ['i2p', 1, null, '']) {
      const store = storage();
      store.setItem(settings.TOR_STORAGE_KEY, JSON.stringify({ enabled: true, gatewayUrl: GATEWAY, provider }));
      expect(config('', store).TOR_IN_FORCE).toBe(false);
    }
    expect(settings.torActive({ enabled: true, gatewayUrl: GATEWAY, provider: 'i2p' as never })).toBe(false);
  });

  test('saving Tor off removes an entry this build cannot read, so a later build cannot revive it', () => {
    const store = storage();
    store.setItem(settings.TOR_STORAGE_KEY, JSON.stringify({ enabled: true, gatewayUrl: GATEWAY, provider: 'i2p' }));
    const loaded = config('', store);
    expect(loaded.ACTIVE_TOR_SETTINGS).toEqual(loaded.TOR_OFF);
    expect(loaded.saveTorSettings(settings.TOR_OFF)).toBe(true);
    expect(store.entries.size).toBe(0);
    // Nothing stored and nothing active: still no write needed.
    const empty = storage();
    const refusing = { ...empty, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
    expect(config('', refusing).saveTorSettings(settings.TOR_OFF)).toBe(true);
  });

  test('with no valid gateway to suggest, the web picker starts on Nym', () => {
    expect(config('').TOR_OFF.provider).toBe('nym');
    expect(config('bad').TOR_OFF.provider).toBe('nym');
    expect(config(GATEWAY).TOR_OFF.provider).toBe('tor');
  });

  test('the Tor provider takes the gateway as its config, as the harness requires', () => {
    const provider = settings.torProvider('tor')!;
    expect(provider.workerConfig(GATEWAY)).toEqual({ gateways: [GATEWAY] });
    expect(harness.knownWorker('tor').requiredConfig).toEqual(['gateways']);
  });

  test('the provider list is the harness\'s anonymizing workers: Tor, Nym and Nox', () => {
    expect(settings.TOR_PROVIDERS.map(p => [p.id, p.needsGateway])).toEqual([['tor', true], ['nym', false], ['nox', false]]);
    // The passthrough reference worker sends with a plain fetch.
    expect(harness.KNOWN_WORKERS.filter(w => w.kind === 'network').map(w => w.id)).toEqual(settings.TOR_PROVIDERS.map(p => p.id));
    for (const p of settings.TOR_PROVIDERS) expect(harness.knownWorker(p.id).requiredConfig.length > 0).toBe(p.needsGateway);
    expect(settings.TOR_PROVIDERS.map(p => [p.id, p.workerHash])).toEqual([
      ['tor', '0xd5cdf8fce9b25a0799e69d57806fdcf0363407fad30452b99a2e1457398df327'],
      ['nym', '0x35255b1e54ab32f29d988d56f2741a1baafdc0e27d23029869721a2b754a3485'],
      ['nox', '0x86e3a3c944cf3a27a8cfe97cd9845ff41bb4e54c78f4511ec0812a3435941cf1'],
    ]);
    for (const p of settings.TOR_PROVIDERS) {
      expect(p.hint).not.toContain('\u2014');
    }
    expect(settings.torProvider('nym')!.workerConfig(GATEWAY)).toBeUndefined();
    expect(settings.torProvider('nox')!.workerConfig('')).toEqual({ tlsOpenTimeoutMs: 10_000 });
    expect(settings.DEFAULT_TOR_PROVIDER).toBe('tor');
    expect(settings.TOR_OFF.enabled).toBe(false);
  });

  test('Nym and Nox need no gateway; a stray gateway on them is dropped, not required', () => {
    for (const provider of ['nym', 'nox'] as const) {
      expect(settings.torNeedsGateway(provider)).toBe(false);
      expect(settings.validateTorGatewayFor(provider, '')).toEqual({ ok: true, url: '' });
      expect(settings.torActive({ enabled: true, gatewayUrl: '', provider })).toBe(true);
      const store = storage();
      expect(settings.writeTorSettings(store, { enabled: true, gatewayUrl: '', provider })).toBe(true);
      expect(config('', store).ACTIVE_TOR_SETTINGS).toEqual({ enabled: true, gatewayUrl: '', provider });
      expect(config('', store).TOR_IN_FORCE).toBe(true);
      expect(settings.parseTorSettings(JSON.stringify({ enabled: true, gatewayUrl: 'junk', provider })))
        .toEqual({ enabled: true, gatewayUrl: '', provider });
    }
    // Tor still requires one.
    expect(settings.torNeedsGateway('tor')).toBe(true);
    expect(settings.validateTorGatewayFor('tor', '').ok).toBe(false);
    expect(settings.parseTorSettings(JSON.stringify({ enabled: true, gatewayUrl: '', provider: 'tor' }))).toEqual(settings.TOR_OFF);
    // Unknown ids take the strict side.
    expect(settings.torNeedsGateway('i2p')).toBe(true);
  });

  test('retry after an RPC storage failure can undo the already-written Tor choice', () => {
    const store = storage();
    const loaded = config('', store);
    expect(loaded.saveTorSettings({ enabled: true, gatewayUrl: GATEWAY, provider: 'tor' })).toBe(true);
    expect(loaded.ACTIVE_TOR_SETTINGS.enabled).toBe(false); // no reload yet
    expect(loaded.saveTorSettings(settings.TOR_OFF)).toBe(true);
    expect(config('', store).TOR_IN_FORCE).toBe(false);
  });
});

describe('Tor sender under the egress policy', () => {
  const RPC = 'https://rpc.example';
  test('inactive Tor preserves the supplied sender and never loads the client', async () => {
    const loaded = transport(false, () => { throw new Error('must stay lazy'); });
    let direct = 0;
    const client = viem.createPublicClient({ transport: loaded.policedHttp(RPC, { retryCount: 0,
      fetchFn: async () => { direct++; return Response.json({ result: '0x1' }); } }) });
    expect(await client.getChainId()).toBe(1);
    expect(direct).toBe(1);
    expect(loaded.imports()).toBe(0);
  });

  test('both policy checks precede lazy loading and Tor sending, including hook mutations', async () => {
    policy.setEgressMode('enforce');
    let sent = 0;
    const loaded = transport(true, () => ({ AnonRpcWorker: class {
      ready = Promise.resolve();
      close() {}
      fetch = async () => { sent++; return Response.json({ result: '0x1' }); };
    } }));
    const forbidden = { method: 'eth_call', params: [{ data: `0x811608fd${'1'.repeat(64)}` }] };
    const client = viem.createPublicClient({ transport: loaded.policedHttp(RPC, { retryCount: 0 }) });
    await expect(client.request(forbidden as never)).rejects.toBeInstanceOf(policy.EgressRefusedError);
    const mutated = viem.createPublicClient({ transport: loaded.policedHttp(RPC, { retryCount: 0,
      onFetchRequest: (_req, init) => ({ ...init, body: JSON.stringify(forbidden) }) }) });
    await expect(mutated.getChainId()).rejects.toThrow();
    expect(loaded.imports()).toBe(0);
    expect(sent).toBe(0);
    expect(await client.getChainId()).toBe(1);
    expect(sent).toBe(1);
    expect(loaded.imports()).toBe(1);
  });

  for (const failure of ['import', 'ready', 'fetch']) test(`${failure} failure rejects without a direct fallback`, async () => {
    let direct = 0;
    const loaded = transport(true, () => {
      if (failure === 'import') throw new Error('load failed');
      return { AnonRpcWorker: class {
        ready = failure === 'ready' ? Promise.reject(new Error('gateway offline')) : Promise.resolve();
        close() {}
        fetch = async () => { throw new Error('circuit failed'); };
      } };
    });
    const client = viem.createPublicClient({ transport: loaded.policedHttp(RPC, { retryCount: 0,
      fetchFn: async () => { direct++; return Response.json({ result: '0x1' }); } }) });
    await expect(client.getChainId()).rejects.toThrow();
    expect(direct).toBe(0);
  });

  test('aborting during bootstrap cannot send the canceled RPC later', async () => {
    let ready!: () => void;
    let sent = 0;
    const loaded = transport(true, () => ({ AnonRpcWorker: class {
      ready = new Promise<void>(resolve => { ready = resolve; });
      close() {}
      fetch = async () => { sent++; return Response.json({}); };
    } }));
    const abort = new AbortController();
    const pending = loaded.tor.torFetchIfActive()!(RPC, { signal: abort.signal });
    // Wait for bootstrap with a bounded macrotask, leaving test timeouts runnable.
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(typeof ready).toBe('function');
    abort.abort(new Error('cancelled'));
    await expect(pending).rejects.toThrow('cancelled');
    ready();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(sent).toBe(0);
  });
});

// Each fetch takes the next outcome: 'ok', a status to answer with, 'fail', 'hang' (never settles), or a pending response.
function scriptedWorkers(outcomes: (string | number | Promise<Response>)[]) {
  const workers: { id: number; calls: number; closed: boolean }[] = [];
  const loaded = transport(true, () => ({ AnonRpcWorker: class {
    readonly me = { id: workers.length + 1, calls: 0, closed: false };
    constructor() { workers.push(this.me); }
    ready = Promise.resolve();
    close() { this.me.closed = true; }
    fetch = async () => {
      this.me.calls++;
      const next = outcomes.shift();
      if (next === 'fail') throw new Error('operation timed out');
      if (next === 'hang') return new Promise<Response>(() => {});
      if (next instanceof Promise) return next;
      return new Response('{}', { status: typeof next === 'number' ? next : 200 });
    };
  } }));
  return { send: loaded.tor.createTorFetch(GATEWAY, 'nym'), workers, tor: loaded.tor };
}

test('a client that fails before it has ever answered is replaced by the next call', async () => {
  const { send, workers } = scriptedWorkers(['fail', 'ok', 'ok']);
  await expect(send('https://rpc.example')).rejects.toThrow('operation timed out');
  expect(workers.map(w => w.closed)).toEqual([true]);
  expect((await send('https://rpc.example')).status).toBe(200);
  expect((await send('https://rpc.example')).status).toBe(200);
  expect(workers.map(w => [w.calls, w.closed])).toEqual([[1, true], [2, false]]);
});

// Holds back every timer of `ms`, the route deadline, until the test fires it.
function heldDeadlines(ms: number) {
  const realSet = globalThis.setTimeout;
  const realClear = globalThis.clearTimeout;
  const held: (() => void)[] = [];
  const ids = new Set<unknown>();
  globalThis.setTimeout = ((fn: () => void, delay?: number, ...args: unknown[]) => {
    if (delay !== ms) return realSet(fn, delay, ...args);
    const id = { held: held.length };
    ids.add(id);
    held.push(fn);
    return id;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id?: unknown) => { if (!ids.has(id)) realClear(id as number); }) as typeof clearTimeout;
  return { held, restore() { globalThis.setTimeout = realSet; globalThis.clearTimeout = realClear; } };
}

test('an answered client survives one failure and is replaced at the second in a row; the route deadline counts, an error status and a caller\'s abort do not', async () => {
  const { send, workers, tor } = scriptedWorkers(['ok', 'fail', 500, 'hang', 'fail', 'hang', 'ok']);
  const deadlines = heldDeadlines(tor.TOR_ROUTE_DEADLINE_MS);
  try {
    const outcome = (p: Promise<Response>) => p.then(r => r.status, () => 'failed');
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));
    expect(await outcome(send('https://rpc.example'))).toBe(200);
    expect(await outcome(send('https://rpc.example'))).toBe('failed');
    expect(await outcome(send('https://rpc.example'))).toBe(500);
    const caller = new AbortController();
    const abandoned = outcome(send('https://rpc.example', { signal: caller.signal }));
    await tick();
    caller.abort();
    expect(await abandoned).toBe('failed');
    expect(await outcome(send('https://rpc.example'))).toBe('failed');
    expect(workers.map(w => w.closed)).toEqual([false]);
    const hung = outcome(send('https://rpc.example'));
    await tick();
    deadlines.held.at(-1)!();
    expect(await hung).toBe('failed');
    expect(workers.map(w => w.closed)).toEqual([true]);
    expect(await outcome(send('https://rpc.example'))).toBe(200);
    expect(workers.map(w => [w.calls, w.closed])).toEqual([[6, true], [1, false]]);
  } finally {
    deadlines.restore();
  }
});

test('a failing host leaves the client in place while a call to another host may still answer', async () => {
  let answer!: (response: Response) => void;
  const { send, workers } = scriptedWorkers([new Promise<Response>(resolve => { answer = resolve; }), 'fail']);
  const healthy = send('https://healthy.example');
  await new Promise(resolve => setTimeout(resolve, 0));
  await expect(send('https://broken.example')).rejects.toThrow('operation timed out');
  expect(workers.map(w => w.closed)).toEqual([false]);
  answer(new Response('{}'));
  expect((await healthy).status).toBe(200);
  expect(workers.map(w => [w.calls, w.closed])).toEqual([[2, false]]);
});

test('a call keeps its redirect mode over anon-rpc', async () => {
  const modes: (string | undefined)[] = [];
  const loaded = transport(true, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    close() {}
    fetch = async (_url: string, init?: RequestInit) => { modes.push(init?.redirect); return new Response('{}'); };
  } }));
  const send = loaded.tor.createTorFetch(GATEWAY, 'tor');
  await send('https://rpc.example', { redirect: 'error' });
  await send('https://rpc.example');
  expect(modes).toEqual(['error', 'follow']);
});

test('an RPC body still arrives when Request has no .body (React Native whatwg-fetch)', async () => {
  const RealRequest = globalThis.Request;
  class PolyfillRequest extends RealRequest {
    // whatwg-fetch keeps the body in _bodyInit and never defines `.body`.
    override get body() { return null; }
  }
  globalThis.Request = PolyfillRequest as typeof Request;
  try {
    const received: (string | null)[] = [];
    const loaded = transport(true, () => ({ AnonRpcWorker: class {
      ready = Promise.resolve();
      close() {}
      fetch = async (_url: string, init?: RequestInit) => {
        received.push(init?.body ? new TextDecoder().decode(init.body as Uint8Array) : null);
        return Response.json({ result: '0x1' });
      };
    } }));
    const send = loaded.tor.torFetchIfActive()!;
    await send(MAINNET, { method: 'POST', body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId"}' });
    await send(MAINNET, { method: 'GET' });
    expect(received).toEqual(['{"jsonrpc":"2.0","id":1,"method":"eth_chainId"}', null]);
  } finally {
    globalThis.Request = RealRequest;
  }
});

test('the worker gets the specifier, the gateway config, and a direct bootstrap read that passes the allowlist', async () => {
  policy.setEgressMode('enforce');
  let init!: { address: string; specifierChainId: number; config: unknown; preExisting: { rpcProvider: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } } };
  const loaded = transport(true, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    constructor(value: typeof init) { init = value; }
    close() {}
    fetch = async (_url: string, request?: RequestInit) => Response.json({ result: new TextDecoder().decode(request?.body as Uint8Array) });
  } }));
  const reply = await loaded.tor.torFetchIfActive()!(MAINNET, { method: 'POST', body: '{"id":1}' });
  expect(await reply.json()).toEqual({ result: '{"id":1}' });
  expect(init.address).toBe('0x46c385EC40C59E97F52F9D9DC192A4d7fb392c7d');
  expect(init.specifierChainId).toBe(1);
  expect(init.config).toEqual({ gateways: [GATEWAY] });

  const realFetch = globalThis.fetch;
  const sent: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, request?: RequestInit) => {
    sent.push({ url, init: request });
    return Response.json({ jsonrpc: '2.0', id: 1, result: '0xabc' });
  }) as typeof fetch;
  try {
    const call = { method: 'eth_call', params: [{ to: init.address, data: '0x9a1a3c5e' }, 'latest'] };
    expect(await init.preExisting.rpcProvider.request(call)).toBe('0xabc');
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe(MAINNET);
    expect(sent[0].init?.credentials).toBe('omit');
    // A note-keyed read is refused before anything leaves.
    await expect(init.preExisting.rpcProvider.request({ method: 'eth_call', params: [{ data: `0x811608fd${'1'.repeat(64)}` }, 'latest'] }))
      .rejects.toBeInstanceOf(policy.EgressRefusedError);
    expect(sent).toHaveLength(1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('a chain list without mainnet (plain staging) still reads the specifier from mainnet', async () => {
  let init!: { preExisting: { rpcProvider: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } } };
  const loaded = transport(true, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    constructor(value: typeof init) { init = value; }
    close() {}
    fetch = async () => Response.json({});
  } }), { mainnetInChainList: false });
  await loaded.tor.torFetchIfActive()!(MAINNET, { method: 'POST', body: '{}' });
  const realFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => { urls.push(url); return Response.json({ result: '0x' }); }) as typeof fetch;
  try {
    await init.preExisting.rpcProvider.request({ method: 'eth_call', params: [{ data: '0x9a1a3c5e' }, 'latest'] });
  } finally {
    globalThis.fetch = realFetch;
  }
  expect(urls).toEqual([ENV_MAINNET]);
});

test('every client reads the specifier through one provider per endpoint, each read under its own deadline', async () => {
  type Init = { preExisting: { rpcProvider: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } } };
  const inits: Init[] = [];
  const deadlines: AbortController[] = [];
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    constructor(value: Init) { inits.push(value); }
    close() {}
    fetch = async () => Response.json({});
  } }), { timeoutSignal: () => { const deadline = new AbortController(); deadlines.push(deadline); return deadline.signal; } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((_url: string, request?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    request!.signal!.addEventListener('abort', () => reject(new Error('read ended')), { once: true });
  })) as typeof fetch;
  try {
    const first = loaded.tor.createTorFetch(GATEWAY);
    const second = loaded.tor.createTorFetch(GATEWAY);
    await first(MAINNET);
    await second(MAINNET);
    expect(inits).toHaveLength(2);
    // The harness shares boot reads by provider: one provider, one set of reads.
    expect(inits[1].preExisting.rpcProvider).toBe(inits[0].preExisting.rpcProvider);
    first.close();
    second.close();
    const before = deadlines.length;
    const read = inits[0].preExisting.rpcProvider.request({ method: 'eth_chainId' }).then(() => null, (error: unknown) => error);
    expect(deadlines.length).toBe(before + 1);
    deadlines[before].abort();
    expect(await read).toBeInstanceOf(Error);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('app RPC timeouts allow for building a route only while Tor is in force', () => {
  const on = transport(true, () => ({}));
  const off = transport(false, () => ({}));
  const timeoutOf = (loaded: typeof on, config?: { timeout?: number }, params: { timeout?: number } = {}) =>
    loaded.policedHttp(MAINNET, config)(params).config.timeout;
  expect(timeoutOf(on, { timeout: 5_000 })).toBe(90_000);
  expect(timeoutOf(on)).toBe(90_000);
  expect(timeoutOf(on, undefined, { timeout: 5_000 })).toBe(90_000);
  expect(timeoutOf(on, { timeout: 300_000 })).toBe(300_000);
  expect(timeoutOf(off, { timeout: 5_000 })).toBe(5_000);
  expect(timeoutOf(off, undefined, { timeout: 7_000 })).toBe(7_000);
  expect(timeoutOf(off)).toBe(10_000);
});

test('a Test retries transport failures on a new client within its deadline, never an answer', async () => {
  let calls = 0;
  let started = 0;
  let failures = 0;
  let answer: unknown = { jsonrpc: '2.0', id: 1, result: '0x1' };
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    constructor() { started++; }
    ready = Promise.resolve();
    close() {}
    fetch = async () => {
      calls++;
      if (failures-- > 0) throw new Error('IO error: tls handshake eof');
      return Response.json(answer);
    };
  } }));
  failures = 2;
  expect(await loaded.tor.probeTorGateway('', 5_000, 'nym')).toEqual({ ok: true });
  expect([calls, started]).toEqual([3, 3]);
  calls = started = 0;
  failures = 3;
  expect(await loaded.tor.probeTorGateway('', 5_000, 'nym')).toEqual({ ok: false, message: 'Could not reach the anon-rpc network.' });
  expect([calls, started]).toEqual([3, 3]);
  calls = started = 0;
  failures = 0;
  answer = { jsonrpc: '2.0', id: 1, result: '0xaa36a7' };
  expect((await loaded.tor.probeTorGateway('', 5_000, 'nym')).ok).toBe(false);
  expect([calls, started]).toEqual([1, 1]);
});

test('a Test gives an attempt unanswered for the route deadline up for a new client', async () => {
  let started = 0;
  let waiting!: () => void;
  const firstWaiting = new Promise<void>(resolve => { waiting = resolve; });
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    readonly first = ++started === 1;
    ready = Promise.resolve();
    close() {}
    fetch = async () => {
      if (!this.first) return Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' });
      waiting();
      return new Promise<Response>(() => {});
    };
  } }));
  const deadlines = heldDeadlines(loaded.tor.TOR_ROUTE_DEADLINE_MS);
  try {
    const result = loaded.tor.probeTorGateway('', 5_000, 'nym');
    await firstWaiting;
    deadlines.held[0]();
    expect(await result).toEqual({ ok: true });
    expect([started, deadlines.held.length]).toEqual([2, 2]);
  } finally {
    deadlines.restore();
  }
});

test('an answer that arrives before the attempt deadline keeps its body past it', async () => {
  const deadline = new AbortController();
  let finish!: () => void;
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    close() {}
    // As the harness does, a streamed body ends when the call's signal aborts.
    fetch = async (_url: string, init?: RequestInit) => new Response(new ReadableStream({
      start(controller) {
        init?.signal?.addEventListener('abort', () => controller.error(init.signal!.reason));
        finish = () => { controller.enqueue(new TextEncoder().encode('{"jsonrpc":"2.0","id":1,"result":"0x1"}')); controller.close(); };
      },
    }));
  } }), { timeoutSignal: (ms) => ms === loaded.tor.TOR_RPC_TIMEOUT_MS ? deadline.signal : AbortSignal.timeout(ms) });
  const result = loaded.tor.probeTorGateway('', 5_000, 'nym');
  while (!finish) await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));
  deadline.abort();
  finish();
  expect(await result).toEqual({ ok: true });
});

test('a Test canceled during a failing attempt starts no further attempt', async () => {
  const controller = new AbortController();
  let calls = 0;
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    close() {}
    fetch = async () => {
      calls++;
      controller.abort();
      throw new Error('IO error: tls handshake eof');
    };
  } }));
  expect((await loaded.tor.probeTorGateway('', 5_000, 'nym', undefined, controller.signal)).ok).toBe(false);
  expect(calls).toBe(1);
});

test('Nox: no gateway, a tunnel open timeout for config, specifier read on Sepolia, and the Test is an eth_chainId over the mixnet', async () => {
  let init!: { address: string; specifierChainId: number; config: unknown; preExisting: { rpcProvider: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } } };
  const sent: { url: string; body: unknown }[] = [];
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    constructor(value: typeof init) { init = value; }
    close() {}
    fetch = async (url: string, req?: RequestInit) => { sent.push({ url, body: req?.body }); return Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' }); };
  } }), { mainnetInChainList: false });
  expect(await loaded.tor.probeTorGateway('', 5_000, 'nox')).toEqual({ ok: true });
  expect(init.address).toBe('0x35133267A8F7EC35046a83DCA0f4Ca8A6e1b7A9A');
  expect(init.specifierChainId).toBe(11155111);
  expect(init.config).toEqual({ tlsOpenTimeoutMs: 10_000 });
  expect(sent).toEqual([{ url: loaded.tor.MIXNET_PROBE_URL, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }) }]);
  const realFetch = globalThis.fetch;
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => { urls.push(url); return Response.json({ result: '0x' }); }) as typeof fetch;
  try {
    await init.preExisting.rpcProvider.request({ method: 'eth_call', params: [{ data: '0x9a1a3c5e' }, 'latest'] }).catch(() => {});
  } finally {
    globalThis.fetch = realFetch;
  }
  expect(urls).toEqual([ENV_SEPOLIA]);
});

test('a mixnet Test fails when the answer is not mainnet', async () => {
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    close() {}
    fetch = async () => Response.json({ IsTor: true });
  } }));
  const result = await loaded.tor.probeTorGateway('', 5_000, 'nym');
  expect(result.ok).toBe(false);
});

for (const provider of settings.TOR_PROVIDERS) test(`${provider.id}: each worker requires this build's pinned hash, and specifier reads pass through`, async () => {
  let init!: { address: string; expectedWorkerHash?: string; preExisting: { rpcProvider: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } } };
  const loaded = transport(true, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    constructor(value: typeof init) { init = value; }
    close() {}
    fetch = async () => Response.json({});
  } }));
  const send = loaded.tor.createTorFetch(GATEWAY, provider.id);
  await send(MAINNET, { method: 'POST', body: '{}' });
  expect(init.expectedWorkerHash).toBe(provider.workerHash);
  const realFetch = globalThis.fetch;
  const other = `0x${'ab'.repeat(32)}`;
  globalThis.fetch = (async () => Response.json({ result: other })) as typeof fetch;
  try {
    // The harness compares the answer with expectedWorkerHash; the provider
    // only carries it.
    expect(await init.preExisting.rpcProvider.request({ method: 'eth_call', params: [{ to: init.address, data: '0x3898587d' }, 'latest'] })).toBe(other);
  } finally {
    globalThis.fetch = realFetch;
    send.close();
  }
});

for (const provider of settings.TOR_PROVIDERS) test(`${provider.id}: a rejected pin fails startup without sending the RPC and explains why`, async () => {
  const calls: string[] = [];
  let closed = 0;
  let relayed = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    return Response.json({ result: `0x${'ab'.repeat(32)}` });
  }) as typeof fetch;
  try {
    const loaded = transport(false, () => ({ AnonRpcWorker: class {
      ready: Promise<void>;
      constructor(init: { address: string; preExisting: { rpcProvider: { request: (args: unknown) => Promise<unknown> } } }) {
        // As the harness does: read workerHash(), then refuse the mismatch
        // before fetching any bundle.
        this.ready = init.preExisting.rpcProvider.request({ method: 'eth_call', params: [{ to: init.address, data: '0x3898587d' }, 'latest'] })
          .then(() => { throw new harness.WorkerHashMismatchError(`0x${'cd'.repeat(32)}`, `0x${'ab'.repeat(32)}`); });
      }
      close() { closed++; }
      fetch = async () => { relayed++; return Response.json({}); };
    } }));
    const result = await loaded.tor.probeTorGateway(GATEWAY, 5_000, provider.id);
    expect(result).toEqual({ ok: false, message: 'The anon-rpc client named on-chain is not the one this build accepts.' });
    expect(calls).toEqual([harness.knownWorker(provider.id).specifierChainId === 1 ? MAINNET : ENV_SEPOLIA]);
    expect(relayed).toBe(0);
    expect(closed).toBe(1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

for (const provider of ['tor', 'nym'] as const) test(`${provider}: a rejected pin is final for the session: later calls fail at once without reading the specifier again`, async () => {
  const calls: string[] = [];
  let started = 0;
  const warn = console.warn;
  const warnings: unknown[] = [];
  console.warn = (...args: unknown[]) => { warnings.push(args[0]); };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    return Response.json({ result: `0x${'ab'.repeat(32)}` });
  }) as typeof fetch;
  try {
    const loaded = transport(true, () => ({ AnonRpcWorker: class {
      ready: Promise<void>;
      constructor(init: { address: string; preExisting: { rpcProvider: { request: (args: unknown) => Promise<unknown> } } }) {
        started++;
        this.ready = init.preExisting.rpcProvider.request({ method: 'eth_call', params: [{ to: init.address, data: '0x3898587d' }, 'latest'] })
          .then(() => { throw new harness.WorkerHashMismatchError(`0x${'cd'.repeat(32)}`, `0x${'ab'.repeat(32)}`); });
      }
      close() {}
      fetch = async () => Response.json({});
    } }), { provider, cores: 2 });
    const send = loaded.tor.torFetchIfActive()!;
    const message = 'The anon-rpc client named on-chain is not the one this build accepts.';
    await expect(send(MAINNET, { method: 'POST', body: '{}' })).rejects.toThrow(message);
    const read = calls.length;
    for (let i = 0; i < 3; i++) {
      await expect(send(MAINNET, { method: 'POST', body: '{}' })).rejects.toThrow(message);
      await expect(loaded.tor.torFetchFor('relayer', `x${i}`)!(MAINNET, { method: 'POST', body: '{}' })).rejects.toThrow(message);
    }
    expect(started).toBe(1);
    expect(calls.length).toBe(read);
    expect(warnings).toHaveLength(1);
  } finally {
    globalThis.fetch = realFetch;
    console.warn = warn;
  }
});

for (const from of ['registry', 'override'] as const) test(`Nox bootstraps from the Sepolia ${from}`, async () => {
  const url = 'https://sepolia.example/';
  const options = from === 'registry' ? { chainUrls: { 11155111: url } } : { customRpcUrls: { 11155111: url } };
  const realFetch = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = (async (endpoint: string) => { calls.push(endpoint); return Response.json({ result: settings.torProvider('nox')!.workerHash }); }) as typeof fetch;
  try {
    const loaded = transport(false, () => ({ AnonRpcWorker: class {
      ready: Promise<void>;
      constructor(init: { address: string; preExisting: { rpcProvider: { request: (args: unknown) => Promise<unknown> } } }) {
        this.ready = init.preExisting.rpcProvider.request({ method: 'eth_call', params: [{ to: init.address, data: '0x3898587d' }, 'latest'] }).then(() => {});
      }
      close() {}
      fetch = async () => Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' });
    } }), options);
    expect(await loaded.tor.probeTorGateway('', 5_000, 'nox')).toEqual({ ok: true });
    expect(calls).toEqual([url]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

for (const provider of ['nym', 'nox'] as const) {
  test(`${provider}: a failed probe does not ask for a gateway, and closes every client it started`, async () => {
    let started = 0;
    let closed = 0;
    const loaded = transport(false, () => ({ AnonRpcWorker: class {
      constructor() { started++; }
      ready = Promise.resolve();
      close() { closed++; }
      fetch = async () => { throw new Error('offline'); };
    } }));
    expect(await loaded.tor.probeTorGateway('', 5_000, provider)).toEqual({ ok: false, message: 'Could not reach the anon-rpc network.' });
    expect(started).toBe(3);
    expect(closed).toBe(3);
  });

  test(`${provider}: only a valid JSON-RPC probe response succeeds in enforce mode`, async () => {
    const previous = policy.getEgressMode();
    policy.setEgressMode('enforce');
    let answer: unknown;
    const loaded = transport(false, () => ({ AnonRpcWorker: class {
      ready = Promise.resolve();
      close() {}
      fetch = async () => Response.json(answer);
    } }));
    try {
      for (const invalid of [null, { result: '0x1' }, { jsonrpc: '2.0', id: 2, result: '0x1' }, { jsonrpc: '2.0', id: 1, result: '0x1', error: { code: -1 } }]) {
        answer = invalid;
        expect((await loaded.tor.probeTorGateway('', 5_000, provider)).ok).toBe(false);
      }
      answer = { jsonrpc: '2.0', id: 1, result: '0x1' };
      expect(await loaded.tor.probeTorGateway('', 5_000, provider)).toEqual({ ok: true });
    } finally {
      policy.setEgressMode(previous);
    }
  });
}

test('canceling a connection Test during startup closes its worker and sends no late probe', async () => {
  let ready!: () => void;
  let started!: () => void;
  const startup = new Promise<void>(resolve => { started = resolve; });
  let closed = 0;
  let sent = 0;
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = new Promise<void>(resolve => { ready = resolve; });
    constructor() { started(); }
    close() { closed++; }
    fetch = async () => { sent++; return Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' }); };
  } }));
  const controller = new AbortController();
  const pending = loaded.tor.probeTorGateway('', 5_000, 'nym', undefined, controller.signal);
  await startup;
  controller.abort();
  expect((await pending).ok).toBe(false);
  ready();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(sent).toBe(0);
  expect(closed).toBe(1);
});

test('canceling a Test when ready cannot start its outbound probe', async () => {
  let sent = 0;
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    close() {}
    fetch = async () => { sent++; return Response.json({}); };
  } }));
  const controller = new AbortController();
  const result = await loaded.tor.probeTorGateway('', 5_000, 'nox', (step) => {
    if (step === 'checking') controller.abort();
  }, controller.signal);
  expect(result.ok).toBe(false);
  expect(sent).toBe(0);
});

test('a pending request body cannot block an abort', async () => {
  const loaded = transport(true, () => ({ AnonRpcWorker: class {
    ready = Promise.resolve();
    close() {}
    fetch = async () => Response.json({});
  } }));
  const send = loaded.tor.torFetchIfActive()!;
  const stalled = new AbortController();
  const neverEnds = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array([1])); } });
  const blocked = send(MAINNET, { method: 'POST', body: neverEnds, signal: stalled.signal, duplex: 'half' } as RequestInit);
  await new Promise(resolve => setTimeout(resolve, 0));
  stalled.abort(new Error('closed'));
  await expect(blocked).rejects.toThrow('closed');
});

// A worker whose acceptLog() hands over `lines` in order, then waits for the
// caller's signal; `ready` resolves once every line has been taken.
function loggingWorker(lines: string[], reads = { calls: 0, stopped: 0 }) {
  return class {
    #queue = [...lines];
    #drained!: () => void;
    ready = new Promise<void>((resolve) => { this.#drained = resolve; });
    close() {}
    fetch = async () => Response.json({ IsTor: true });
    acceptLog({ signal }: { signal: AbortSignal }): Promise<{ args: unknown[] }> {
      reads.calls++;
      const line = this.#queue.shift();
      if (line !== undefined) return Promise.resolve({ args: [line] });
      this.#drained();
      return new Promise((_, reject) => signal.addEventListener('abort', () => { reads.stopped++; reject(signal.reason); }, { once: true }));
    }
  };
}

test('a Test reports its steps in order, from our phases and the worker log, and stops reading it after', async () => {
  const reads = { calls: 0, stopped: 0 };
  const loaded = transport(false, () => ({ AnonRpcWorker: loggingWorker([
    'tor gateway: gateway 0 served /metadata.json (212 bytes) in 86 ms',
    'tor progress: 0%: connecting to the internet; directory is fetching microdescriptors (0/9421)',
    'tor gateway: gateway 0 served /metadata.json (212 bytes) in 90 ms', // late: must not rewind
    'tor progress: 15%: connecting to the internet; directory is usable, fresh until 2026-12-30 21:00:00 UTC, and valid until 2026-12-31 00:00:00 UTC',
  ], reads) }));
  const steps: string[] = [];
  const result = await loaded.tor.probeTorGateway(GATEWAY, 5_000, 'tor', (step) => steps.push(step));
  expect(result).toEqual({ ok: true });
  expect(steps).toEqual(['loading', 'specifier', 'starting', 'directory', 'relays', 'circuit', 'checking']);
  expect(reads.stopped).toBe(1);
  for (const step of steps) expect(loaded.tor.TOR_PROBE_STEP_TEXT[step as keyof typeof loaded.tor.TOR_PROBE_STEP_TEXT]).toBeTruthy();
});

test('the provider is named Tor on a device and on the web', () => {
  const device = load('config/tor.ts', {
    process: { env: {} },
    navigator: { product: 'ReactNative' },
    require(name: string) {
      if (name === 'react-native') return { Platform: { OS: 'ios' } };
      throw new Error(`Unexpected dependency ${name}`);
    },
  }) as typeof settings;
  expect(device.TOR_ON_DEVICE).toBe(true);
  expect(device.TOR_OFF.provider).toBe('tor');
  expect(device.TOR_PROVIDERS.map(p => [p.id, p.label])).toEqual([['tor', 'Tor']]);
  expect(settings.TOR_PROVIDERS.map(p => [p.id, p.label])).toEqual([['tor', 'Tor'], ['nym', 'Nym'], ['nox', 'Nox (demo)']]);
  // Nym and Nox are anon-rpc workers; a device runs Arti, so a saved choice
  // naming either reads as off there rather than running something else.
  for (const provider of ['nym', 'nox']) {
    expect(device.torProvider(provider)).toBeUndefined();
    expect(device.parseTorSettings(JSON.stringify({ enabled: true, gatewayUrl: '', provider }))).toEqual(device.TOR_OFF);
  }
  const deviceTor = load('services/tor-fetch.ts', { require(name: string) {
    if (name === '@/config/tor') return device;
    if (name === '@/services/tor-errors') return load('services/tor-errors.ts', {});
    if (name === '@/services/tor-groups') return load('services/tor-groups.ts', { require: () => viem });
    if (name === '@/services/abort-signal') return abortSignal;
    if (name === '@/services/egress-policy') return policy;
    throw new Error(`Unexpected dependency ${name}`);
  } }) as typeof import('../tor-fetch');
  expect(deviceTor.TOR_PROBE_STEP_TEXT.starting).toBe('Starting Tor');
  expect(transport(false, () => ({})).tor.TOR_PROBE_STEP_TEXT.starting).toBe('Starting the client');
});

test('overlapping Tests each follow only their own worker log', async () => {
  const workers = [
    loggingWorker(['tor progress: 0%: connecting to the internet; directory is fetching microdescriptors (0/1)']),
    loggingWorker(['tor progress: 15%: connecting to the internet; directory is usable']),
  ];
  const loaded = transport(false, () => ({ AnonRpcWorker: workers.shift() }));
  const a: string[] = [];
  const b: string[] = [];
  await Promise.all([
    loaded.tor.probeTorGateway(GATEWAY, 5_000, 'tor', (s) => a.push(s)),
    loaded.tor.probeTorGateway(GATEWAY, 5_000, 'tor', (s) => b.push(s)),
  ]);
  expect({ a, b }).toEqual({
    a: ['loading', 'specifier', 'starting', 'relays', 'checking'],
    b: ['loading', 'specifier', 'starting', 'circuit', 'checking'],
  });
});

test('the app client (no Test) never reads the worker log', async () => {
  const reads = { calls: 0, stopped: 0 };
  const Worker = loggingWorker([], reads);
  const loaded = transport(true, () => ({ AnonRpcWorker: class extends Worker {
    ready = Promise.resolve();
    fetch = async () => Response.json({ result: '0x1' });
  } }));
  await loaded.tor.torFetchIfActive()!(MAINNET, { method: 'POST', body: '{}' });
  expect(reads.calls).toBe(0);
});

test('no Tor client package is a dependency; anon-rpc fetches the client by hash instead', () => {
  const pkg = JSON.parse(source('package.json')) as { dependencies: Record<string, string> };
  expect(pkg.dependencies['tor-js']).toBeUndefined();
  expect(pkg.dependencies['@0xbow/anon-rpc-rs-browser-harness']).toBeDefined();
});

test('the anon-rpc harness is reachable only through the transport dynamic import', () => {
  const references: string[] = [];
  function walk(dir: string) {
    for (const entry of readdirSync(new URL(`${dir}/`, root), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) { if (!entry.name.startsWith('__')) walk(path); continue; }
      if (!/\.[jt]sx?$/.test(entry.name)) continue;
      const ast = ts.createSourceFile(path, source(path), ts.ScriptTarget.Latest, true, path.endsWith('tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      function visit(node: ts.Node) {
        if (ts.isStringLiteral(node) && /^(?:@0xbow\/anon-rpc-rs-browser-harness|@0xbow\/anon-rpc-rs-react-native)(?:\/|$)/.test(node.text)) {
          // A type-only import is erased from the build, so it loads nothing.
          if (ts.isImportDeclaration(node.parent) && node.parent.importClause?.isTypeOnly) return;
          references.push(path);
          expect(ts.isCallExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ImportKeyword).toBe(true);
        }
        ts.forEachChild(node, visit);
      }
      visit(ast);
    }
  }
  for (const dir of ['app', 'components', 'config', 'hooks', 'services']) walk(dir);
  expect(references).toEqual(['services/tor-fetch.ts', 'services/tor-fetch.ts']);
});

test('closing a draft sender cancels bootstrap, releases the client, and never sends later', async () => {
  let ready!: () => void;
  let sent = 0;
  let closed = 0;
  const loaded = transport(false, () => ({ AnonRpcWorker: class {
    ready = new Promise<void>(resolve => { ready = resolve; });
    close() { closed++; }
    fetch = async () => { sent++; return Response.json({}); };
  } }));
  const sender = loaded.tor.createTorFetch(GATEWAY);
  const pending = sender('https://rpc.example');
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(typeof ready).toBe('function');
  sender.close();
  await expect(pending).rejects.toThrow();
  ready();
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(sent).toBe(0);
  expect(closed).toBe(1);
  await expect(sender('https://rpc.example')).rejects.toThrow('closed');
});

describe('a proxy address is refused with its own reason', () => {
  test('socks5h, the one Arti prints, says why rather than complaining about format', () => {
    // A browser cannot dial SOCKS from a page: fetch, WebSocket and WebRTC are
    // all it has. That gap is why a gateway exists at all, so the message has
    // to explain it rather than just reject the shape.
    const result = settings.validateTorGateway('socks5h://127.0.0.1:9150');
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBe('proxy');
    expect(result.ok === false && result.message).toContain('a web page cannot open');
  });

  test('every scheme is caught, not just socks', () => {
    for (const value of ['socks5://127.0.0.1:9050', 'http://localhost:8545', 'https://my-gateway.example', 'ws://127.0.0.1:12298']) {
      const result = settings.validateTorGateway(value);
      expect({ value, reason: result.ok === false && result.reason }).toEqual({ value, reason: 'proxy' });
    }
  });

  test('a real KPS address is still accepted', () => {
    // The guard must not swallow the thing it is meant to let through. A KPS
    // address carries no scheme, so the two cannot be confused.
    const gateway = `127.0.0.1:12298:u${Buffer.from([0x12, 0x20, ...new Array(32).fill(0)]).toString('base64url')}`;
    expect(settings.validateTorGateway(gateway)).toEqual({ ok: true, url: gateway });
  });
});

describe('isolation groups over the worker pool', () => {
  const ACCOUNT = '0x2222222222222222222222222222222222222222';
  // A worker that records which instance served each call.
  function pooled() {
    const workers: { id: number; closed: boolean; served: string[] }[] = [];
    let release = () => {};
    const released = new Promise<void>((resolve) => { release = resolve; });
    const module = { AnonRpcWorker: class {
      ready = Promise.resolve();
      record = { id: workers.length, closed: false, served: [] as string[] };
      constructor() { workers.push(this.record); }
      close() { this.record.closed = true; }
      // A URL ending in /hang waits until its caller gives up, and one ending
      // in /slow until the test releases it.
      fetch = async (url: string, init?: RequestInit) => {
        this.record.served.push(url);
        if (url.endsWith('/hang')) {
          await new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true }));
        }
        if (url.endsWith('/slow')) await released;
        // A URL ending in /quote answers like a relayer quote.
        if (url.endsWith('/quote')) return Response.json({ feeCommitment: { signedRelayerCommitment: COMMITMENT } });
        return Response.json({ result: '0x1' });
      };
    } };
    return { workers, release, importer: () => module, servedBy: (url: string) => workers.filter(w => w.served.includes(url)).map(w => w.id) };
  }
  const COMMITMENT = `0x${'5e'.repeat(65)}`;

  test('a call naming an account never shares a worker with public reads', async () => {
    const { importer, servedBy } = pooled();
    const loaded = transport(true, importer, { provider: 'nym', cores: 12 });
    loaded.groups.setTorAccounts([ACCOUNT]);
    await loaded.tor.torFetchFor('rpc', '{"method":"eth_blockNumber"}')!('https://rpc.example/public', { method: 'POST', body: '{}' });
    await loaded.tor.torFetchFor('rpc', `{"params":["${ACCOUNT}"]}`)!('https://rpc.example/account', { method: 'POST', body: '{}' });
    await loaded.tor.torFetchFor('rpc', '{"method":"eth_chainId"}')!('https://rpc.example/public-2', { method: 'POST', body: '{}' });
    const [publicWorker] = servedBy('https://rpc.example/public');
    expect(servedBy('https://rpc.example/public-2')).toEqual([publicWorker]);
    expect(servedBy('https://rpc.example/account')).not.toEqual([publicWorker]);
    expect(servedBy('https://rpc.example/account')).toHaveLength(1);
  });

  for (const [provider, started] of [['nym', 1], ['nox', 2]] as const) test(`${provider} starts ${started} worker(s) for a first group, with its spare`, async () => {
    const { importer, workers } = pooled();
    const loaded = transport(true, importer, { provider, cores: 12 });
    await loaded.tor.torFetchFor('rpc', '{"method":"eth_blockNumber"}')!('https://rpc.example/public', { method: 'POST', body: '{}' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(workers).toHaveLength(started);
  });

  test('ending an operation closes its worker, and the next operation starts another', async () => {
    const { importer, workers, servedBy } = pooled();
    const loaded = transport(true, importer, { provider: 'nym', cores: 12 });
    const endFirst = loaded.tor.beginTorOperationScope();
    await loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/quote')!('https://relayer.example/first', {});
    const [first] = servedBy('https://relayer.example/first');
    endFirst();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(workers[first].closed).toBe(true);
    const endSecond = loaded.tor.beginTorOperationScope();
    await loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/quote')!('https://relayer.example/second', {});
    expect(servedBy('https://relayer.example/second')).not.toContain(first);
    endSecond();
  });

  test('a relay sent after its operation ended goes over a worker of its own, never the public one or the next operation\'s', async () => {
    const { importer, servedBy } = pooled();
    const loaded = transport(true, importer, { provider: 'nym', cores: 12 });
    const endFirst = loaded.tor.beginTorOperationScope();
    const quote = await loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/quote\n{"amount":"1"}')!('https://relayer.example/quote', { method: 'POST', body: '{"amount":"1"}' });
    expect((await quote.json()).feeCommitment.signedRelayerCommitment).toBe(COMMITMENT);
    // The modal closes while the SDK is still proving.
    endFirst();
    await loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/details')!('https://relayer.example/details', {});
    const endSecond = loaded.tor.beginTorOperationScope();
    await loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/quote\n{"amount":"2"}')!('https://relayer.example/second', { method: 'POST', body: '{"amount":"2"}' });
    const relay = `{"signedFeeCommitment":{"signedRelayerCommitment":"${COMMITMENT}"}}`;
    await loaded.tor.torFetchFor('relayer', `https://relayer.example/v1/relay\n${relay}`)!('https://relayer.example/relay', { method: 'POST', body: relay });
    const [relayWorker] = servedBy('https://relayer.example/relay');
    expect(relayWorker).toBeDefined();
    expect([...servedBy('https://relayer.example/quote'), ...servedBy('https://relayer.example/details'), ...servedBy('https://relayer.example/second')]).not.toContain(relayWorker);
    endSecond();
  });

  test('ending an operation lets a request on its way finish, then closes the worker; a later one fails', async () => {
    const { importer, workers, release, servedBy } = pooled();
    const loaded = transport(true, importer, { provider: 'nym', cores: 12 });
    const end = loaded.tor.beginTorOperationScope();
    const send = loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/relay')!;
    // The flow closes while its relay is on its way.
    const pending = send('https://relayer.example/slow', { method: 'POST', body: '{}' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    end();
    const [worker] = servedBy('https://relayer.example/slow');
    expect(String(await send('https://relayer.example/later', {}).catch((error: unknown) => error))).toContain('has ended');
    expect(servedBy('https://relayer.example/later')).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(workers[worker].closed).toBe(false);
    release();
    expect(await (await pending).json()).toEqual({ result: '0x1' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(workers[worker].closed).toBe(true);
  });

  test('an ended operation gives a body still arriving TOR_RPC_TIMEOUT_MS, then ends it and closes the worker', async () => {
    const grace = new AbortController();
    const workers: { closed: boolean }[] = [];
    let headers = false;
    const module = { AnonRpcWorker: class {
      ready = Promise.resolve();
      record = { closed: false };
      constructor() { workers.push(this.record); }
      close() { this.record.closed = true; }
      // As the harness does, a streamed body ends when the call's signal aborts.
      fetch = async (_url: string, init?: RequestInit) => {
        headers = true;
        return new Response(new ReadableStream({
          start(controller) { init?.signal?.addEventListener('abort', () => controller.error(init.signal!.reason), { once: true }); },
        }));
      };
    } };
    const loaded = transport(true, () => module, {
      provider: 'nym', cores: 12,
      timeoutSignal: (ms) => ms === loaded.tor.TOR_RPC_TIMEOUT_MS ? grace.signal : AbortSignal.timeout(ms),
    });
    const end = loaded.tor.beginTorOperationScope();
    const pending = loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/details')!('https://relayer.example/stall', {}).then(() => null, (error: unknown) => error);
    while (!headers) await new Promise((resolve) => setTimeout(resolve, 0));
    end();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(workers.some((w) => w.closed)).toBe(false);
    grace.abort();
    expect(String(await pending)).toContain('has ended');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(workers.filter((w) => w.closed)).toHaveLength(1);
  });

  test('a request that identifies the user outside an operation gets a worker of its own, closed once it is read', async () => {
    const { importer, workers, servedBy } = pooled();
    const loaded = transport(true, importer, { provider: 'nym', cores: 12 });
    const first = await loaded.tor.torFetchFor('asp', 'https://asp.example/', { identifying: true })!('https://asp.example/label/1', {});
    expect(await first.json()).toEqual({ result: '0x1' });
    await loaded.tor.torFetchFor('asp', 'https://asp.example/', { identifying: true })!('https://asp.example/label/2', {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    const [a] = servedBy('https://asp.example/label/1');
    const [b] = servedBy('https://asp.example/label/2');
    expect(a).not.toBe(b);
    expect(workers[a].closed).toBe(true);
    expect(workers[b].closed).toBe(true);
  });

  test('the worker budget merges public services as it shrinks; identity groups keep their own', async () => {
    for (const [cores, shared] of [[12, false], [2, true]] as const) {
      const { importer, servedBy } = pooled();
      const loaded = transport(true, importer, { provider: 'nym', cores });
      await loaded.tor.torFetchFor('asp', 'https://asp.example/')!('https://asp.example/leaves', {});
      await loaded.tor.torFetchFor('web', 'https://prices.example/')!('https://prices.example/usd', {});
      expect(servedBy('https://asp.example/leaves')[0] === servedBy('https://prices.example/usd')[0]).toBe(shared);
    }
  });

  test('on a device one Arti client carries every group, each under its own isolation key', async () => {
    const calls: { url: string; isolationKey?: string }[] = [];
    let started: unknown;
    const module = { ReplacingWorker: class {
      constructor(options: { start: unknown }) { started = options.start; }
      close() {}
      fetch = async (url: string, init?: RequestInit & { anonOptions?: { isolationKey?: string } }) => {
        calls.push({ url, isolationKey: init?.anonOptions?.isolationKey });
        return Response.json({ result: '0x1' });
      };
    } };
    const loaded = transport(true, () => module, { device: true });
    loaded.groups.setTorAccounts([ACCOUNT]);
    await loaded.tor.torFetchFor('rpc', '')!('https://rpc.example/a', {});
    await loaded.tor.torFetchFor('rpc', ACCOUNT)!('https://rpc.example/b', {});
    expect(started).toEqual({ tor: {} });
    expect(calls).toEqual([
      { url: 'https://rpc.example/a', isolationKey: 'public:rpc' },
      { url: 'https://rpc.example/b', isolationKey: `account:${ACCOUNT.slice(2)}` },
    ]);
  });

  test('a Nym worker that answers nothing is closed at the first-answer deadline, and the next call starts a new worker; other providers wait the route deadline', async () => {
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));
    const workers: { calls: number; closed: boolean }[] = [];
    const script: ('hang' | 'ok')[] = ['hang', 'ok', 'hang'];
    const module = { AnonRpcWorker: class {
      ready = Promise.resolve();
      record = { calls: 0, closed: false };
      hanging: ((error: Error) => void)[] = [];
      constructor() { workers.push(this.record); }
      close() {
        this.record.closed = true;
        // As the harness's worker does, mark the error as the worker's failure.
        for (const reject of this.hanging) reject(Object.assign(new Error('closed'), { code: 'closed', [Symbol.for('anon-rpc-rs.worker-failure')]: true }));
      }
      fetch = async () => {
        this.record.calls++;
        if (script.shift() === 'ok') return Response.json({ result: '0x1' });
        return new Promise<Response>((_, reject) => { this.hanging.push(reject); });
      };
    } };
    const first = transport(true, () => module, { provider: 'nym', cores: 12 }).tor;
    const deadlines = heldDeadlines(first.NYM_FIRST_ANSWER_TIMEOUT_MS);
    try {
      const send = first.torFetchFor('rpc', '')!;
      const hung = send('https://rpc.example/', {}).then(() => 'answered', (error: Error) => error.message);
      for (let i = 0; i < 5 && deadlines.held.length === 0; i++) await tick();
      expect(deadlines.held).toHaveLength(1);
      deadlines.held[0]!();
      expect(await hung).toContain('closed');
      expect(workers.filter(worker => worker.closed).map(worker => worker.calls)).toEqual([1]);

      // The group answers on a new worker, which from then on has no
      // first-answer deadline.
      expect((await send('https://rpc.example/', {})).status).toBe(200);
      expect(workers.filter(worker => !worker.closed).map(worker => worker.calls)).toContain(1);
      const held = deadlines.held.length;
      void send('https://rpc.example/', {}).catch(() => {});
      for (let i = 0; i < 5; i++) await tick();
      expect(deadlines.held).toHaveLength(held);
    } finally {
      deadlines.restore();
    }

    for (const provider of ['nox', 'tor'] as const) {
      const { tor } = transport(true, () => ({ AnonRpcWorker: class {
        ready = Promise.resolve();
        close() {}
        fetch = async () => Response.json({ result: '0x1' });
      } }), { provider, cores: 12 });
      const other = heldDeadlines(tor.NYM_FIRST_ANSWER_TIMEOUT_MS);
      try {
        await tor.torFetchFor('rpc', '')!('https://rpc.example/', {});
        expect(other.held).toHaveLength(0);
      } finally {
        other.restore();
      }
    }
  });

  test('on the web one Tor worker carries every group, each under its own isolation key, whatever the budget', async () => {
    const workers: { keys: (string | undefined)[]; closed: boolean }[] = [];
    const module = { AnonRpcWorker: class {
      ready = Promise.resolve();
      record = { keys: [] as (string | undefined)[], closed: false };
      constructor() { workers.push(this.record); }
      close() { this.record.closed = true; }
      fetch = async (_url: string, init?: RequestInit & { anonOptions?: { isolationKey?: string } }) => {
        this.record.keys.push(init?.anonOptions?.isolationKey);
        return Response.json({ result: '0x1' });
      };
    } };
    const loaded = transport(true, () => module, { cores: 2 });
    loaded.groups.setTorAccounts([ACCOUNT]);
    await loaded.tor.torFetchFor('rpc', '')!('https://rpc.example/a', {});
    await loaded.tor.torFetchFor('rpc', ACCOUNT)!('https://rpc.example/b', {});
    await loaded.tor.torFetchFor('web', 'https://prices.example/')!('https://prices.example/usd', {});
    const end = loaded.tor.beginTorOperationScope();
    await loaded.tor.torFetchFor('relayer', 'https://relayer.example/v1/quote')!('https://relayer.example/quote', {});
    end();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(workers).toHaveLength(1);
    expect(workers[0].keys).toEqual(['public:rpc', `account:${ACCOUNT.slice(2)}`, 'public:web', 'operation:1']);
    expect(workers[0].closed).toBe(false);
  });

  test('an exit that fails to open the stream moves the group to a new key, and the same worker sends the request once more', async () => {
    const keys: (string | undefined)[] = [];
    let failures = 0;
    let starts = 0;
    const module = { AnonRpcWorker: class {
      ready = Promise.resolve();
      constructor() { starts++; }
      close() {}
      fetch = async (url: string, init?: RequestInit & { anonOptions?: { isolationKey?: string } }) => {
        keys.push(init?.anonOptions?.isolationKey);
        if (url.endsWith('/stuck') && failures++ === 0) {
          throw Object.assign(new Error('Failed to connect: remote stream error'), { code: 'CONNECTION', torKind: 'RemoteStreamError' });
        }
        if (url.endsWith('/refused')) {
          throw Object.assign(new Error('Failed to connect: refused'), { code: 'CONNECTION', torKind: 'RemoteConnectionRefused' });
        }
        return Response.json({ result: '0x1' });
      };
    } };
    const loaded = transport(true, () => module, { cores: 12 });
    const send = loaded.tor.torFetchFor('rpc', '')!;
    // As the app's RPC transport sends it: no redirect followed.
    expect(await (await send('https://rpc.example/stuck', { method: 'POST', body: '{}', redirect: 'error' })).json()).toEqual({ result: '0x1' });
    await send('https://rpc.example/after', {});
    // The failed request went again on a new random key, and the group stays on it.
    expect(keys[0]).toBe('public:rpc');
    expect(keys[1]).toMatch(/^[0-9a-f]{32}$/);
    expect(keys.slice(2)).toEqual([keys[1]]);
    expect(starts).toBe(1);
    // A refusal is the destination's answer: the key stays, and nothing is resent.
    expect(String(await send('https://rpc.example/refused', {}).catch((e: unknown) => e))).toContain('refused');
    expect(keys.slice(3)).toEqual([keys[1]]);
    // A POST that follows redirects may have arrived through an earlier hop, so
    // its exit failure moves the key but sends nothing again.
    failures = 0;
    expect(String(await send('https://rpc.example/stuck', { method: 'POST', body: '{}' }).catch((e: unknown) => e))).toContain('remote stream error');
    expect(keys.slice(4)).toEqual([keys[1]]);
    await send('https://rpc.example/after', {});
    expect(keys[5]).toMatch(/^[0-9a-f]{32}$/);
    expect(keys[5]).not.toBe(keys[1]);
  });

  type AnonInit = RequestInit & { anonOptions?: { isolationKey?: string } };
  const EXIT_FAILURE = () => Object.assign(new Error('Failed to connect: remote stream error'), { code: 'CONNECTION', torKind: 'RemoteStreamError' });
  const answer = (url: string) => Response.json(url.includes('torproject') ? { IsTor: true } : { result: '0x1' });

  // Google's front end answers some Tor exits with this page in front of a
  // Cloud Run service, which never sees the request.
  const GOOGLE_403 = '<!DOCTYPE html>\n<html lang=en>\n  <meta charset=utf-8>\n  <title>Error 403 (Forbidden)!!1</title>\n'
    + '  <a href=//www.google.com/><span id=logo aria-label=Google></span></a>\n  <p><b>403.</b> <ins>That’s an error.</ins>\n'
    + '  <p>Your client does not have permission to get URL <code>/relayer/request</code> from this server.  <ins>That’s all we know.</ins>\n';
  const html = (body: string, status: number) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=UTF-8' } });
  /** A keyed worker that answers each call with `reply`, recording its URL, key and body. */
  function refusing(reply: (url: string, call: number, key?: string) => Response | Promise<Response>) {
    const calls: { url: string; key?: string; body: string }[] = [];
    const module = { AnonRpcWorker: class {
      ready = Promise.resolve();
      close() {}
      fetch = async (url: string, init?: AnonInit) => {
        const key = init?.anonOptions?.isolationKey;
        calls.push({ url, key, body: init?.body ? new TextDecoder().decode(init.body as Uint8Array) : '' });
        return reply(url, calls.filter((call) => call.url === url).length, key);
      };
    } };
    return { calls, loaded: transport(true, () => module, { cores: 12 }) };
  }
  const rpcBody = (method: string) => JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] });

  test('a refusal from Google\'s front end sends the call again on a new circuit, a withdrawal included, at most TOR_EXIT_REFUSAL_RETRIES times', async () => {
    const relay = 'https://relayer.example/relayer/request';
    const { calls, loaded } = refusing((url, call) =>
      url === relay && call <= 2 ? html(GOOGLE_403, 403) : url === relay ? Response.json({ success: true }) : html(GOOGLE_403, 403));
    const retries = loaded.tor.TOR_EXIT_REFUSAL_RETRIES;
    expect(retries).toBeGreaterThan(0);
    expect(retries).toBeLessThanOrEqual(3);
    const end = loaded.tor.beginTorOperationScope();
    const body = JSON.stringify({ withdrawal: { processooor: '0x01' }, proof: '0x02' });
    const sent = await loaded.tor.torFetchFor('relayer', relay)!(relay, { method: 'POST', body, redirect: 'error' });
    end();
    expect(await sent.json()).toEqual({ success: true });
    const relayed = calls.filter((call) => call.url === relay);
    expect(relayed.map((call) => call.body)).toEqual([body, body, body]);
    expect(relayed[0].key).toBe('operation:1');
    for (const call of relayed.slice(1)) expect(call.key).toMatch(/^[0-9a-f]{32}$/);
    expect(new Set(relayed.map((call) => call.key)).size).toBe(3);

    // A refusal on every exit: the call goes out 1 + retries times, and the
    // caller gets the last refusal with its body. Other groups keep their keys.
    const asp = 'https://asp.example/public/events';
    const refused = await loaded.tor.torFetchFor('asp', asp)!(asp, { redirect: 'error' });
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain('Error 403 (Forbidden)!!1');
    expect(calls.filter((call) => call.url === asp)).toHaveLength(1 + retries);
    const rpc = 'https://rpc.example/';
    await loaded.tor.torFetchFor('rpc', '')!(rpc, { method: 'POST', body: rpcBody('eth_blockNumber'), redirect: 'error' }).catch(() => {});
    expect(calls.find((call) => call.url === rpc)?.key).toBe('public:rpc');
  });

  test('a Test retries a reset connection on a new circuit, on the page\'s client and on one of its own', async () => {
    // Some exits reset check.torproject.org at once. A reset is no exit
    // failure by torKind, so the key moves only because the Test moves it.
    for (const own of [false, true]) {
      const { calls, loaded } = refusing((url, call) => {
        if (call <= 2) throw new Error('TLS transport: the connection was reset');
        return answer(url);
      });
      if (!own) await loaded.tor.torFetchFor('rpc', '')!('https://rpc.example/', { method: 'POST', body: rpcBody('eth_call'), redirect: 'error' }).catch(() => {});
      const before = calls.length;
      expect(await loaded.tor.probeTorGateway(own ? GATEWAY.replace('12298', '12299') : GATEWAY, 5_000, 'tor')).toEqual({ ok: true });
      const keys = calls.slice(before).map((call) => call.key);
      expect(keys).toHaveLength(3);
      expect(new Set(keys).size).toBe(3);
    }
  });

  test('calls refused on one circuit move their group once, and every retry shares the new key', async () => {
    const CONCURRENT = 10;
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let first = 0;
    const { calls, loaded } = refusing(async (_url, _call, key) => {
      if (key !== 'public:rpc') return Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' });
      // Hold every first answer until all the calls are on the refused circuit.
      if (++first === CONCURRENT) release();
      await held;
      return html(GOOGLE_403, 403);
    });
    const rpc = loaded.tor.torFetchFor('rpc', '')!;
    const answers = await Promise.all(Array.from({ length: CONCURRENT }, (_, i) =>
      rpc(`https://rpc.example/${i}`, { method: 'POST', body: rpcBody('eth_blockNumber'), redirect: 'error' })));
    expect(answers.map((answer) => answer.status)).toEqual(new Array(CONCURRENT).fill(200));
    const retried = calls.filter((call) => call.key !== 'public:rpc').map((call) => call.key);
    expect(retried).toHaveLength(CONCURRENT);
    expect(new Set(retried).size).toBe(1);
    expect(retried[0]).toMatch(/^[0-9a-f]{32}$/);
  });

  test('a group whose last retry is refused leaves that circuit too, so its next call starts on a new one', async () => {
    const asp = 'https://asp.example/public/events';
    const { calls, loaded } = refusing(() => html(GOOGLE_403, 403));
    const send = loaded.tor.torFetchFor('asp', asp)!;
    expect((await send(asp, { redirect: 'error' })).status).toBe(403);
    const refused = calls.map((call) => call.key);
    expect(new Set(refused).size).toBe(1 + loaded.tor.TOR_EXIT_REFUSAL_RETRIES);
    await send(asp, { redirect: 'error' });
    expect(refused).not.toContain(calls[refused.length].key);
  });

  test('a 429 to a chain read goes again on a new circuit; the service\'s own 403, another HTML 403, and any other 429 go out once', async () => {
    const { calls, loaded } = refusing((url, call) => {
      if (url.endsWith('/read')) return call === 1 ? Response.json({ error: 'rate limited' }, { status: 429 }) : Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' });
      if (url.endsWith('/own-403')) return Response.json({ error: 'forbidden' }, { status: 403 });
      if (url.endsWith('/other-html')) return html('<html><body><h1>403 Forbidden</h1></body></html>', 403);
      if (url.endsWith('/follows')) return html(GOOGLE_403, 403);
      return Response.json({ error: 'rate limited' }, { status: 429 });
    });
    const rpc = loaded.tor.torFetchFor('rpc', '')!;
    const read = await rpc('https://rpc.example/read', { method: 'POST', body: `[${rpcBody('eth_call')},${rpcBody('eth_getLogs')}]`, redirect: 'error' });
    expect(read.status).toBe(200);
    const reads = calls.filter((call) => call.url.endsWith('/read'));
    expect(reads.map((call) => call.key?.length)).toEqual(['public:rpc'.length, 32]);

    const once: [string, RequestInit, number][] = [
      // A broadcast is not repeated on a 429, nor is a relayer call or a GET,
      // which the ASP's own backoff handles.
      ['https://rpc.example/send', { method: 'POST', body: rpcBody('eth_sendRawTransaction'), redirect: 'error' }, 429],
      ['https://relayer.example/v1/quote', { method: 'POST', body: '{"amount":"1"}', redirect: 'error' }, 429],
      ['https://asp.example/limited', { redirect: 'error' }, 429],
      ['https://relayer.example/own-403', { method: 'POST', body: '{}', redirect: 'error' }, 403],
      ['https://relayer.example/other-html', { method: 'POST', body: '{}', redirect: 'error' }, 403],
      // A followed redirect is several requests, and an earlier hop may have
      // taken effect.
      ['https://relayer.example/follows', { method: 'POST', body: '{}' }, 403],
    ];
    for (const [url, init, status] of once) {
      const response = await rpc(url, init);
      expect([url, response.status]).toEqual([url, status]);
      expect((await response.text()).length).toBeGreaterThan(0);
      expect(calls.filter((call) => call.url === url).map((call) => call.key)).toEqual([reads[1].key]);
    }
  });

  // Cloudflare answers with this in front of an endpoint that challenges Tor.
  const CHALLENGE = () => new Response('<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title></head></html>',
    { status: 403, headers: { 'content-type': 'text/html; charset=UTF-8', 'cf-mitigated': 'challenge' } });
  const REFUSING = 'https://refuses-tor.example/v2/secret-key';

  test('an endpoint that challenges Tor is asked once, on the circuit in use, and the next endpoint answers', async () => {
    const { calls, loaded } = refusing((url) => url === REFUSING ? CHALLENGE() : Response.json({ jsonrpc: '2.0', id: 1, result: '0x10' }));
    const client = viem.createPublicClient({ transport: loaded.policedFallback([REFUSING, 'https://accepts-tor.example/']) });
    expect(await client.getBlockNumber()).toBe(16n);
    expect(calls.map((call) => [call.url, call.key])).toEqual([[REFUSING, 'public:rpc'], ['https://accepts-tor.example/', 'public:rpc']]);
    // A challenge comes from the front end, so a broadcast never reached the endpoint and may go to the next.
    await client.request({ method: 'eth_sendRawTransaction', params: ['0x02'] });
    expect(calls.slice(2).map((call) => call.url)).toEqual([REFUSING, 'https://accepts-tor.example/']);
  });

  test('an empty 403 to a chain read is the provider refusing this exit, so the read goes again on a new circuit', async () => {
    // Alchemy's front end answers this way on about one exit in ten.
    const empty = () => new Response(null, { status: 403 });
    const { calls, loaded } = refusing((url, call) => call === 1 || url.endsWith('/always') ? empty() : Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' }));
    const rpc = loaded.tor.torFetchFor('rpc', '')!;
    const post = (url: string, method: string) => rpc(url, { method: 'POST', body: rpcBody(method), redirect: 'error' });
    expect((await post('https://rpc.example/read', 'eth_call')).status).toBe(200);
    expect(calls.map((call) => call.key?.length)).toEqual(['public:rpc'.length, 32]);
    // The form that saves a custom endpoint sets no redirect mode. Its check is a read too, so it goes again as well.
    const form = refusing((_, call) => call === 1 ? empty() : Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' }));
    const check = form.loaded.tor.torFetchFor('rpc', '')!;
    expect((await check('https://rpc.example/read', { method: 'POST', body: rpcBody('eth_chainId') })).status).toBe(200);
    // The price list is a GET from the same front end.
    const web = refusing((_, call) => call === 1 ? empty() : Response.json({ data: [] }));
    expect((await web.loaded.tor.torFetchFor('web', '')!('https://prices.example/')).status).toBe(200);
    expect(web.calls).toHaveLength(2);
    // Refused on every exit, the read stops after its retries. A broadcast is never repeated.
    expect((await post('https://rpc.example/always', 'eth_call')).status).toBe(403);
    expect(calls.filter((call) => call.url.endsWith('/always'))).toHaveLength(1 + loaded.tor.TOR_EXIT_REFUSAL_RETRIES);
    expect((await post('https://rpc.example/send', 'eth_sendRawTransaction')).status).toBe(403);
    expect(calls.filter((call) => call.url.endsWith('/send'))).toHaveLength(1);
  });

  test('when every endpoint challenges Tor, each is asked once and the error names the host, not its path or page', async () => {
    const other = 'https://also-refuses.example/';
    for (const urls of [[REFUSING], [other, REFUSING]]) {
      const { calls, loaded } = refusing(CHALLENGE);
      const client = viem.createPublicClient({ transport: loaded.policedFallback(urls) });
      const error = await client.getBlockNumber({ cacheTime: 0 }).catch((e: unknown) => e) as { details?: string };
      expect(calls.map((call) => call.url)).toEqual(urls);
      expect(error.details).toBe('refuses-tor.example refuses requests over Tor right now. Try again later, or choose another endpoint.');
    }
    // A sender outside viem gets the same words rather than a page to parse.
    const { loaded } = refusing(CHALLENGE);
    const sent = await loaded.tor.torFetchFor('rpc', '')!(REFUSING, { method: 'POST', body: rpcBody('eth_call'), redirect: 'error' }).catch((e: unknown) => e);
    expect(sent).toBeInstanceOf(loaded.tor.TorRefusedError);
    expect(String(sent)).not.toContain('secret-key');
  });

  test('a refusal reads the same on a phone, where Response has no static json', async () => {
    const { json } = Response;
    Reflect.set(Response, 'json', undefined);
    try {
      const { calls, loaded } = refusing(CHALLENGE);
      const client = viem.createPublicClient({ transport: loaded.policedFallback([REFUSING]) });
      const error = await client.getBlockNumber({ cacheTime: 0 }).catch((e: unknown) => e) as { details?: string };
      expect(calls).toHaveLength(1);
      expect(error.details).toContain('refuses-tor.example refuses requests over Tor right now.');
    } finally {
      Reflect.set(Response, 'json', json);
    }
  });

  test('app code reads a chain through its whole endpoint list, so a refused first endpoint is not the last', () => {
    const files = ['services/public-association-set.web.ts', 'services/wallet-tokens-onchain.ts', 'services/embedded-wallet/connector.ts',
      'components/home/action-hub.tsx', 'components/wallet-tokens-provider.tsx', 'config/embedded.ts'];
    for (const file of files) {
      expect([file, source(file).match(/policedHttp\(|\brpcUrl\b/g)]).toEqual([file, null]);
    }
  });

  test('each draft and each Test goes out under a key of its own, which an exit failure moves to a new circuit', async () => {
    const keys: (string | undefined)[] = [];
    let failures = 0;
    const loaded = transport(false, () => ({ AnonRpcWorker: class {
      ready = Promise.resolve();
      close() {}
      fetch = async (url: string, init?: AnonInit) => {
        keys.push(init?.anonOptions?.isolationKey);
        if (failures-- > 0) throw EXIT_FAILURE();
        return answer(url);
      };
    } }));
    const draft = loaded.tor.createTorFetch(GATEWAY);
    await draft('https://rpc.example/a');
    await draft('https://rpc.example/b');
    draft.close();
    failures = 2;
    expect(await loaded.tor.probeTorGateway(GATEWAY, 5_000, 'tor')).toEqual({ ok: true });
    expect(keys.slice(0, 3)).toEqual(['draft:1', 'draft:1', 'draft:2']);
    expect(keys).toHaveLength(5);
    for (const key of keys.slice(3)) expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(keys[3]).not.toBe(keys[4]);
  });

  test('a draft and a Test of a worker that takes no keys carry none, so the harness counts their calls toward its route', async () => {
    const keys: (string | undefined)[] = [];
    const loaded = transport(false, () => ({ AnonRpcWorker: class {
      ready = Promise.resolve();
      close() {}
      fetch = async (_url: string, init?: AnonInit) => { keys.push(init?.anonOptions?.isolationKey); return Response.json({ jsonrpc: '2.0', id: 1, result: '0x1' }); };
    } }));
    const draft = loaded.tor.createTorFetch('', 'nym');
    await draft('https://rpc.example/a');
    draft.close();
    expect(await loaded.tor.probeTorGateway('', 5_000, 'nox')).toEqual({ ok: true });
    expect(keys.length).toBeGreaterThan(1);
    expect(keys.every((key) => key === undefined)).toBe(true);
  });

  test('a Test or draft of the target in force rides the page\'s client, and closing it leaves that client to the page', async () => {
    const keys: (string | undefined)[] = [];
    let starts = 0;
    let closed = 0;
    const loaded = transport(true, () => ({ AnonRpcWorker: class {
      ready = Promise.resolve();
      constructor() { starts++; }
      close() { closed++; }
      fetch = async (url: string, init?: AnonInit) => { keys.push(init?.anonOptions?.isolationKey); return answer(url); };
    } }), { cores: 12 });
    await loaded.tor.torFetchFor('rpc', '')!('https://rpc.example/page', {});
    expect(await loaded.tor.probeTorGateway(GATEWAY, 5_000, 'tor')).toEqual({ ok: true });
    const draft = loaded.tor.createTorFetch(GATEWAY, 'tor');
    await draft('https://rpc.example/draft');
    draft.close();
    await loaded.tor.torFetchFor('rpc', '')!('https://rpc.example/after', {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect([starts, closed]).toEqual([1, 0]);
    expect(keys).toEqual(['public:rpc', 'draft:1', 'draft:2', 'public:rpc']);
  });

  test('a start Arti reports blocked by the device clock says to correct the date and time, on a device and on the web', async () => {
    const CLOCK = "Tor could not start because this device's date and time are wrong. Correct them and try again.";
    const skew = () => Object.assign(new Error('bootstrap blocked: clock skew'), { code: 'network-error', torKind: 'ClockSkew' });
    for (const failure of [skew, () => new Error('start failed', { cause: skew() })]) {
      const device = () => ({ ReplacingWorker: class { close() {} fetch = async () => { throw failure(); }; } });
      expect(await transport(false, device, { device: true }).tor.probeTorGateway(GATEWAY, 5_000, 'tor')).toEqual({ ok: false, message: CLOCK });
      const page = transport(true, device, { device: true }).tor.torFetchFor('rpc', '')!('https://rpc.example/', {});
      expect(String(await page.catch((error: unknown) => error))).toContain(CLOCK);
      const web = transport(false, () => ({ AnonRpcWorker: class { ready = Promise.reject(failure()); close() {} fetch = record; } }));
      expect(await web.tor.probeTorGateway(GATEWAY, 5_000, 'tor')).toEqual({ ok: false, message: CLOCK });
    }
    // Any other start failure keeps its message.
    const other = () => ({ ReplacingWorker: class { close() {} fetch = async () => { throw new Error('bootstrap failed'); }; } });
    expect(await transport(false, other, { device: true }).tor.probeTorGateway(GATEWAY, 5_000, 'tor')).toEqual({ ok: false, message: 'Could not reach the anon-rpc network.' });
    function record() { return Promise.resolve(Response.json({})); }
  });

  test('routedFetch sends over anon-rpc while Tor is in force, and direct only when it is off', async () => {
    const realFetch = globalThis.fetch;
    const direct: string[] = [];
    globalThis.fetch = (async (url: string) => { direct.push(String(url)); return Response.json({}); }) as typeof fetch;
    try {
      const { importer, servedBy } = pooled();
      const on = transport(true, importer, { provider: 'nym', cores: 12 });
      await on.tor.routedFetch('web')('https://prices.example/on', {});
      expect(servedBy('https://prices.example/on')).toHaveLength(1);
      const off = transport(false, importer);
      await off.tor.routedFetch('web')('https://prices.example/off', {});
      expect(direct).toEqual(['https://prices.example/off']);
      expect(off.imports()).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
