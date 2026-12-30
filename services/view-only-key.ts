import { x25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { accountKeyFingerprint, decodeAccountKey, encodeAccountKey, type AccountKeyIdentity } from '@/services/account-key';
import type { Address, Hex, IKeystoreManager } from '@/services/sdk-types';

/**
 * View-only key: the account's balances and history, without the ability to spend.
 *
 * It carries TWO private keys, because the viewing key alone is not enough. The
 * viewing key decrypts the notes; whether a note was spent is only visible
 * through its nullifier, Poseidon(privateNullifyingKey, commitment). Without
 * the nullifying key every note ever received would read as unspent.
 *
 * It cannot spend: the transact and exit circuits rebuild the keystore leaf
 * from Poseidon(0, privateRevocableKey), and the revocable key is never in here.
 * Both keys are fixed for the life of the account, so sharing is permanent.
 */
export type ViewOnlyIdentity = {
  address: Address;
  viewingPrivateKey: Hex;
  nullifyingKey: Hex;
};

export type ImportedIdentity = AccountKeyIdentity | ViewOnlyIdentity;

const KIND = 'ppv2-view-only-key';
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const KEY_RE = /^0x[0-9a-fA-F]{64}$/;

export const VIEW_ONLY_MESSAGE = 'This account is view only. Sign in with its wallet or account key to move funds.';

export class ViewOnlyAccountError extends Error {
  constructor() {
    super(VIEW_ONLY_MESSAGE);
    this.name = 'ViewOnlyAccountError';
  }
}

export function isViewOnlyIdentity(identity: ImportedIdentity | null | undefined): identity is ViewOnlyIdentity {
  return !!identity && 'viewingPrivateKey' in identity;
}

const pad32 = (hex: string) => `0x${hex.slice(2).padStart(64, '0')}`;

export function encodeViewOnlyKey(identity: ViewOnlyIdentity): string {
  const json = JSON.stringify({
    kind: KIND,
    v: 1,
    address: identity.address,
    viewingPrivateKey: pad32(identity.viewingPrivateKey),
    nullifyingKey: pad32(identity.nullifyingKey),
  });
  return typeof btoa === 'function' ? btoa(json) : Buffer.from(json, 'utf8').toString('base64');
}

function parsePayload(encoded: string): Record<string, unknown> | null {
  try {
    const text = encoded.trim();
    const parsed: unknown = JSON.parse(typeof atob === 'function' ? atob(text) : Buffer.from(text, 'base64').toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** Decode a pasted account key or view-only key; throws with a user-facing message. */
export function decodeImportedKey(encoded: string): ImportedIdentity {
  const parsed = parsePayload(encoded);
  if (parsed?.kind !== KIND) return decodeAccountKey(encoded);
  if (parsed.v !== 1) throw new Error('Unsupported view-only key format.');
  const { address, viewingPrivateKey, nullifyingKey } = parsed;
  if (typeof address !== 'string' || !ADDRESS_RE.test(address)) throw new Error('View-only key has an invalid address.');
  if (typeof viewingPrivateKey !== 'string' || !KEY_RE.test(viewingPrivateKey)
    || typeof nullifyingKey !== 'string' || !KEY_RE.test(nullifyingKey)) {
    throw new Error('View-only key is incomplete. Copy the whole key again.');
  }
  return { address: address as Address, viewingPrivateKey: viewingPrivateKey as Hex, nullifyingKey: nullifyingKey as Hex };
}

export function encodeImportedKey(identity: ImportedIdentity): string {
  return isViewOnlyIdentity(identity) ? encodeViewOnlyKey(identity) : encodeAccountKey(identity);
}

/** One-way id of the whole identity, see accountKeyFingerprint. */
export function importedKeyFingerprint(identity: ImportedIdentity): string {
  if (!isViewOnlyIdentity(identity)) return accountKeyFingerprint(identity);
  const material = ['ppv2-view-only-key-fp-v1', identity.address, identity.viewingPrivateKey, identity.nullifyingKey].join(':').toLowerCase();
  return bytesToHex(sha256(new TextEncoder().encode(material)).slice(0, 16));
}

/** SDK KeystoreManager config for a view-only session. Pair it with withoutSpendKey. */
export function viewOnlyManagerConfig(keys: Pick<ViewOnlyIdentity, 'viewingPrivateKey' | 'nullifyingKey'>) {
  return {
    privateNullifyingKey: keys.nullifyingKey,
    // The SDK requires a value. It is never handed out and matches no account.
    privateRevocableKey: `0x${'0'.repeat(63)}1` as Hex,
    viewingPrivateKey: keys.viewingPrivateKey,
    viewingPublicKey: `0x${bytesToHex(x25519.getPublicKey(hexToBytes(keys.viewingPrivateKey.slice(2))))}` as Hex,
    revocableKeyIndex: '0x0' as Hex,
  };
}

/**
 * Turn a manager built with a placeholder revocable key into one that refuses
 * to hand it out. Every spend, exit, registration and rotation in the SDK reads
 * it, so each of them stops here, whatever the UI allowed.
 */
export function withoutSpendKey(manager: IKeystoreManager): IKeystoreManager {
  const refuse = (): never => { throw new ViewOnlyAccountError(); };
  manager.getPrivateRevocableKey = refuse;
  manager.applyRotation = refuse;
  return manager;
}

export type PoolKeyKind = 'view-only' | 'viewing' | 'nullifying' | 'revocable';

/** The text a user copies for one key of the account. */
export function poolKeyText(kind: PoolKeyKind, address: Address, manager: IKeystoreManager): string {
  switch (kind) {
    case 'viewing': return manager.getViewingKeyPair().privateKey;
    case 'nullifying': return manager.getPrivateNullifyingKey();
    case 'revocable': return manager.getPrivateRevocableKey();
    case 'view-only': return encodeViewOnlyKey({
      address,
      viewingPrivateKey: manager.getViewingKeyPair().privateKey,
      nullifyingKey: manager.getPrivateNullifyingKey(),
    });
  }
}
