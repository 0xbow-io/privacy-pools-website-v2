import type { IKeystoreManager } from '@privacy-pools-v2/sdk';

// Shield for someone else without signing in (Ameen, 2026-12-17).
//
// A deposit FOR another registered address needs nothing from the payer's own
// keys. The SDK's prepareDepositFor (path B, `discoveryData.evmAddress`) mints
// the note secret, hashes it with the RECIPIENT's address, seals the note data
// to the RECIPIENT's viewing key and the label ciphertext to the ASP key. The
// payer's address is only the allowance owner and the sender of the wallet
// transaction. So the unlock signature was demanded for nothing on this path.
//
// What still needs the payer's keys, and therefore still asks to sign in:
//   - shielding to yourself (the note is yours),
//   - an unregistered recipient (the blind claim is backed up to the payer's
//     own viewing key, services/blind-deposit-backup.ts),
//   - paying with another token or from another network (the swap and bridge
//     flows build their sessions from the committed unlock).

/** Thrown by any key read on a payer-only session. A deposit for someone else never reads one. */
export class PayerOnlyKeysError extends Error {
  constructor() {
    super('Sign in to do this. Shielding for someone else only needs your wallet.');
    this.name = 'PayerOnlyKeysError';
  }
}

const refuse = (): never => {
  throw new PayerOnlyKeysError();
};

/**
 * The keystore a payer-only session is built with: it holds no key at all and
 * every read throws. Not a throwaway key pair on purpose. A random key would
 * let a self deposit on this session "work" and mint a note no one can ever
 * spend. With this one the only call that can succeed is a deposit for
 * someone else, and anything else fails before a proof is built.
 */
export function createPayerOnlyKeystoreManager(): IKeystoreManager {
  return {
    getPrivateNullifyingKey: refuse,
    getPrivateRevocableKey: refuse,
    getRevocableKeyIndex: refuse,
    getViewingKeyPair: refuse,
    applyRotation: refuse,
    isRegistered: refuse,
    markRegistered: refuse,
  } as IKeystoreManager;
}

/** Normalized EVM recipient, or null for empty, malformed, zero or the payer itself. */
export function payerDepositRecipient(raw: string | null | undefined, payer: string | null | undefined): string | null {
  const v = raw?.trim().toLowerCase();
  if (!v || !/^0x[0-9a-f]{40}$/.test(v) || v === '0x0000000000000000000000000000000000000000') return null;
  if (payer && v === payer.trim().toLowerCase()) return null;
  return v;
}

/**
 * Can this shield go ahead with just a connected wallet, no sign-in?
 * Only when the keys are NOT ready (otherwise the normal session serves it),
 * on EVM with a wallet identity, for another address, paying the pool's own
 * token on this network.
 */
export function canShieldWithoutSignIn(c: {
  keysReady: boolean;
  /** Sui unlocks inside its own flow. */
  isSui: boolean;
  /** Stellar unlocks inside its own flow too, and its recipients are not EVM addresses. */
  isStellar: boolean;
  identityMode: 'wallet' | 'key' | string | null | undefined;
  recipientAddress: string | null | undefined;
  payerAddress: string | null | undefined;
  /** Pay with another token: a swap-and-deposit. */
  convertsPayToken: boolean;
  /** Pool on another network: a bridge. */
  crossChain: boolean;
}): boolean {
  if (c.keysReady || c.isSui || c.isStellar || c.identityMode === 'key') return false;
  if (!c.payerAddress) return false;
  if (c.convertsPayToken || c.crossChain) return false;
  return payerDepositRecipient(c.recipientAddress, c.payerAddress) !== null;
}

/** Cache key of a payer-only session: one per network and paying wallet. */
export function payerSessionKey(chainId: number, payer: string | null | undefined): string {
  return `${chainId}:${(payer ?? '').trim().toLowerCase()}`;
}

/**
 * May a freshly built payer-only session be reused by the next launch?
 * Building it is what probes the chain's yield vaults. A vault that could not
 * be reached reads as unusable, and a cached session would keep that answer
 * for every later deposit, so such a session serves only this launch.
 */
export function payerSessionCacheable(vaultProbeStates: readonly string[]): boolean {
  return !vaultProbeStates.includes('unreachable');
}

/**
 * Does a payer-only launch still describe what is on screen when its session
 * finishes building? Anything that moved (network, wallet, recipient, amount)
 * means the user is no longer asking for that deposit, so it must not run.
 */
export function payerLaunchStillCurrent(
  launched: { gen: number; chainId: number; payer: string | null | undefined },
  now: { gen: number; chainId: number; payer: string | null | undefined },
): boolean {
  return launched.gen === now.gen
    && launched.chainId === now.chainId
    && payerSessionKey(launched.chainId, launched.payer) === payerSessionKey(now.chainId, now.payer);
}
