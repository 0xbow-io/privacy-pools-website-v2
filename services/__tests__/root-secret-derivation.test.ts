import { describe, expect, test } from 'bun:test';
import { APP_IDENTIFIER, CryptoService } from '@privacy-pools-v2/sdk';
import { bytesToHex, hexToBigInt } from 'viem';

import { deriveKeysFromRootSecret, deriveKeysFromRootSecretHex } from '@/services/passkey-derivation';

// The SDK's own two stages from a root secret: what any wallet holding a root
// derives today, so what opening that root here must reproduce. Both are
// protected on CryptoService, so a subclass reaches them.
class RootCrypto extends CryptoService {
  fromRoot(root: Uint8Array, index: bigint) {
    return this.deriveKeys(this.deriveAppSecret(root, new TextEncoder().encode(APP_IDENTIFIER)), index);
  }
}
const sdkKeys = (root: Uint8Array, index: bigint) => new RootCrypto().fromRoot(root, index);

describe('root-secret derivation', () => {
  test('matches the SDK for random roots and indices', () => {
    for (let i = 0; i < 16; i++) {
      const root = crypto.getRandomValues(new Uint8Array(32));
      const index = BigInt(i % 3);
      const want = sdkKeys(new Uint8Array(root), index);
      const got = deriveKeysFromRootSecret(new Uint8Array(root), index);
      expect(hexToBigInt(got.privateNullifyingKey)).toBe(BigInt(want.privateNullifyingKey));
      expect(hexToBigInt(got.privateRevocableKey)).toBe(BigInt(want.privateRevocableKey));
      expect(hexToBigInt(got.viewingPrivateKey)).toBe(BigInt(want.viewingPrivateKey));
      expect(hexToBigInt(got.viewingPublicKey)).toBe(BigInt(want.viewingPublicKey));
    }
  });

  // A fixed vector recorded by a wallet that derives from a root (Casberi,
  // SDK 1.1.0). The root is 32 bytes of 0x5a and holds nothing. A change
  // here means every root-derived account would open as another, empty one.
  test('a known root gives its recorded keys', () => {
    const got = deriveKeysFromRootSecretHex(bytesToHex(new Uint8Array(32).fill(0x5a)));
    expect(hexToBigInt(got.privateNullifyingKey)).toBe(0x29449aa52acd8163d77228f7c35642322d7365640b2a56c01f57c7bcc317c105n);
    expect(hexToBigInt(got.privateRevocableKey)).toBe(0x2b8773b0ea455d89768351b38987ab3e3d23ffdac7e5c6fba350766df16a6b78n);
    expect(hexToBigInt(got.viewingPrivateKey)).toBe(0xa8d2bb2305631c9613648a8a21c10a5949a93accba35852b2bccc0c84b51b775n);
    expect(hexToBigInt(got.viewingPublicKey)).toBe(0x593263983a4426a9f98ab5cb1012c17ef2224e29148b524876de8be25eb8b677n);
  });

  test('refuses a root that is not 32 bytes', () => {
    expect(() => deriveKeysFromRootSecret(new Uint8Array(31))).toThrow();
  });
});
