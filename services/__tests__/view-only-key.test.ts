import { beforeAll, describe, expect, test } from 'bun:test';
import { CryptoService, KeystoreManager, NoteComputationService, PoseidonHashService } from '@privacy-pools-v2/sdk';
import { keccak256 } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

import { encodeAccountKey } from '../account-key';
import { redactValue } from '../debug-redaction';
import type { IKeystoreManager } from '../sdk-types';
import {
  decodeImportedKey,
  encodeImportedKey,
  importedKeyFingerprint,
  isViewOnlyIdentity,
  poolKeyText,
  VIEW_ONLY_MESSAGE,
  viewOnlyManagerConfig,
  withoutSpendKey,
  type ViewOnlyIdentity,
} from '../view-only-key';

const COMMITMENT = `0x${'1c'.repeat(32)}` as const;

let owner: ReturnType<typeof privateKeyToAccount>;
let signature: `0x${string}`;
let full: IKeystoreManager;
let text: string;
let identity: ViewOnlyIdentity;
let view: IKeystoreManager;

beforeAll(async () => {
  owner = privateKeyToAccount(generatePrivateKey());
  signature = await owner.signMessage({ message: 'view-only fixture' });
  full = KeystoreManager.fromSignature(
    { signature, signerAddress: owner.address, revocableKeyIndex: '0x0', addressHash: keccak256(owner.address) },
    { cryptoService: new CryptoService() },
  ) as IKeystoreManager;
  text = poolKeyText('view-only', owner.address, full);
  const decoded = decodeImportedKey(text);
  if (!isViewOnlyIdentity(decoded)) throw new Error('expected a view-only identity');
  identity = decoded;
  // The same two calls as createViewOnlyKeystoreManager in sdk-setup.ts.
  view = withoutSpendKey(new KeystoreManager(viewOnlyManagerConfig(identity)) as IKeystoreManager);
});

describe('view-only key', () => {
  test('rebuilds the same viewing pair and sees the same spent notes', async () => {
    expect(identity.address).toBe(owner.address);
    expect(view.getViewingKeyPair()).toEqual(full.getViewingKeyPair());
    const notes = new NoteComputationService({ hashService: await PoseidonHashService.create(), cryptoService: new CryptoService() });
    expect(notes.computeNullifier(view.getPrivateNullifyingKey(), COMMITMENT))
      .toBe(notes.computeNullifier(full.getPrivateNullifyingKey(), COMMITMENT));
  });

  test('never carries the revocable key or the signature', () => {
    const json = atob(text).toLowerCase();
    expect(json).not.toContain(full.getPrivateRevocableKey().slice(2).toLowerCase());
    expect(json).not.toContain(signature.slice(2, 66).toLowerCase());
    expect(Object.keys(JSON.parse(atob(text)))).toEqual(['kind', 'v', 'address', 'viewingPrivateKey', 'nullifyingKey']);
  });

  test('the manager refuses to spend or rotate', () => {
    expect(() => view.getPrivateRevocableKey()).toThrow(VIEW_ONLY_MESSAGE);
    expect(() => view.applyRotation('0x1', COMMITMENT)).toThrow(VIEW_ONLY_MESSAGE);
    expect(() => poolKeyText('revocable', owner.address, view)).toThrow(VIEW_ONLY_MESSAGE);
  });

  test('exports itself again unchanged, and each single key as it is', () => {
    expect(poolKeyText('view-only', owner.address, view)).toBe(text);
    expect(encodeImportedKey(identity)).toBe(text);
    expect(poolKeyText('viewing', owner.address, full)).toBe(full.getViewingKeyPair().privateKey);
    expect(poolKeyText('nullifying', owner.address, full)).toBe(full.getPrivateNullifyingKey());
    expect(poolKeyText('revocable', owner.address, full)).toBe(full.getPrivateRevocableKey());
  });

  test('an account key still imports as an account key with its own fingerprint', () => {
    const account = decodeImportedKey(encodeAccountKey({ address: owner.address, signature }));
    expect(isViewOnlyIdentity(account)).toBe(false);
    expect(importedKeyFingerprint(account)).not.toBe(importedKeyFingerprint(identity));
  });

  test('rejects damaged keys with a readable message', () => {
    const payload = JSON.parse(atob(text));
    const encode = (change: object) => btoa(JSON.stringify({ ...payload, ...change }));
    expect(() => decodeImportedKey(encode({ address: '0x12' }))).toThrow('invalid address');
    expect(() => decodeImportedKey(encode({ nullifyingKey: undefined }))).toThrow('incomplete');
    expect(() => decodeImportedKey(encode({ v: 2 }))).toThrow('Unsupported view-only key');
    expect(() => decodeImportedKey('nope')).toThrow('does not look like');
  });

  test('a debug recording without spending keys drops it', () => {
    const out = JSON.stringify(redactValue({ message: `pasted ${text}` }, 'no-spending-keys'));
    expect(out).not.toContain(text);
    expect(out).not.toContain(identity.nullifyingKey.slice(2));
  });
});
