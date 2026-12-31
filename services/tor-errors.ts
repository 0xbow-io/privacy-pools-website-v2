/** Thrown when Tor cannot be used, so the caller fails rather than leaks. */
export class TorUnavailableError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TorUnavailableError';
  }
}

/**
 * The JSON-RPC code services/egress-transport.ts gives a TorRefusedError: in
 * the range the specification leaves to servers, and none that viem acts on.
 */
export const ENDPOINT_REFUSES_TOR = -32098;

/**
 * Thrown when a host refuses requests that come over Tor, whichever circuit
 * carries them. Tor itself works, and another host may answer. It names the
 * host alone, since the rest of an endpoint can hold an API key.
 */
export class TorRefusedError extends Error {
  constructor(host: string) {
    super(`${host} refuses requests over Tor right now. Try again later, or choose another endpoint.`);
    this.name = 'TorRefusedError';
  }
}
