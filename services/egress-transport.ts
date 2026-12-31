/**
 * A viem transport that applies the egress policy before the call leaves.
 *
 * Covers app-owned EVM HTTP transports, including SDK and embedded-wallet
 * clients. Injected wallets and WalletConnect own their network connections;
 * wrapping wagmi's public transports does not intercept those providers.
 *
 * That is not hypothetical: the 2026-08-26 leak was 108 per-nullifier
 * `eth_call`s issued by SDK internals during a single send, one of them for
 * the nullifier that appeared on-chain fifteen seconds later. Nothing in this
 * repo's source named them.
 *
 * Interception is at the EIP-1193 `request` level, before viem serialises or
 * batches, so a batched provider cannot smuggle a refused call inside a
 * legitimate batch.
 */
import { fallback, http, stringify, type HttpTransport, type HttpTransportConfig, type Transport } from 'viem';

import { assertEgressAllowed, EgressRefusedError } from '@/services/egress-policy';
import { ENDPOINT_REFUSES_TOR, rpcTimeoutMs, torFetchFor, TorRefusedError } from '@/services/tor-fetch';
import { rpcSubject } from '@/services/tor-groups';

type RpcArgs = { method: string; params?: unknown };

/**
 * `http()` with the egress policy in front of it.
 *
 * A drop-in replacement: same arguments, same behaviour, except that a call
 * the policy refuses throws EgressRefusedError instead of reaching the
 * provider.
 */
export function policedHttp(url?: string, config?: HttpTransportConfig): HttpTransport {
  return ((params: Parameters<HttpTransport>[0]) => {
    const endpoint = url || params.chain?.rpcUrls.default.http[0] || '';
    const inner = http(url, {
      ...config,
      // Check again after batching, fetchOptions, and onFetchRequest. Those
      // hooks can otherwise change a request after the EIP-1193 check.
      async fetchFn(input, init) {
        const target = new URL(input instanceof Request ? input.url : String(input));
        if (target.href !== new URL(endpoint).href || target.username || target.password) {
          throw new EgressRefusedError('rpc', 'request is outside the configured RPC endpoint');
        }
        const headers = new Headers(init?.headers);
        const body = typeof init?.body === 'string' ? init.body : null;
        assertEgressAllowed('rpc', {
          method: init?.method ?? 'POST',
          url: endpoint,
          headers: Object.fromEntries(headers.entries()),
          body,
        });
        // Tor, when the user has asked for it, sits HERE: underneath the
        // allowlist check above rather than around it, so it changes how a
        // permitted request travels and never what may be sent. Null when Tor
        // is off, and services/tor-fetch.ts throws rather than falling back,
        // so a broken gateway fails the call instead of quietly sending it
        // direct (see the note there). The body picks the worker: a call that
        // names the user's account goes over that account's, and one that
        // sends or looks up a transaction over that transaction's
        // (services/tor-groups.ts).
        const send = torFetchFor('rpc', body ?? '', rpcSubject(body)) ?? config?.fetchFn ?? fetch;
        try {
          return await send(input, {
            ...init, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
          });
        } catch (error) {
          if (error instanceof TorRefusedError) return refusedAnswer(body, error);
          throw error;
        }
      },
    });
    // Tor's first call to a host builds its route across the network, which
    // a direct call's timeout does not allow for (see rpcTimeoutMs). Applied
    // to the timeout viem uses, which a caller's params override.
    const transport = inner({ ...params, timeout: rpcTimeoutMs(params.timeout ?? config?.timeout) });
    const innerRequest = transport.request;
    const request = (async (args: RpcArgs, options) => {
      assertEgressAllowed('rpc', {
        method: 'POST',
        url: endpoint,
        headers: Object.fromEntries(new Headers(config?.fetchOptions?.headers).entries()),
        body: stringify({ method: args.method, params: args.params ?? [] }),
      });
      return innerRequest(args as Parameters<typeof innerRequest>[0], options);
    }) as typeof transport.request;
    return {
      ...transport,
      config: { ...transport.config, request },
      request,
    };
  }) as HttpTransport;
}

/**
 * A refusal in the form of a JSON-RPC error. viem wraps anything a fetch throws
 * in an HttpRequestError, which it sends to the same endpoint three times more.
 * An error answer with a code it doesn't know goes straight to the next
 * endpoint in a `fallback`, or to the caller with this message.
 */
function refusedAnswer(body: string | null, refusal: TorRefusedError): Response {
  const answer = (call: { id?: unknown }) => ({
    jsonrpc: '2.0', id: call?.id ?? null, error: { code: ENDPOINT_REFUSES_TOR, message: refusal.message },
  });
  const sent = JSON.parse(body ?? 'null') as { id?: unknown } | { id?: unknown }[];
  // React Native's Response has no static json().
  return new Response(JSON.stringify(Array.isArray(sent) ? sent.map(answer) : answer(sent)), { headers: { 'content-type': 'application/json' } });
}

/** A chain's endpoints in preference order: each call goes to the first, and on to the next when one fails. */
export function policedFallback(urls: readonly string[], config?: HttpTransportConfig): Transport {
  return urls.length > 1 ? fallback(urls.map((url) => policedHttp(url, { ...config, retryCount: 0 }))) : policedHttp(urls[0], config);
}
