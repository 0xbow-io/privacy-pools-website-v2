import { describe, expect, test } from 'bun:test';
import { concat, hashTypedData, parseSignature, serializeCompactSignature, signatureToCompactSignature, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import fixture from '@/services/__tests__/v1-wallet-seed.json';
import { v1SeedTypedData, v1WalletPhrase, type V1SeedVersion } from '@/services/v1-move/wallet-seed';

type Vector = { key: Hex; address: Hex; version: V1SeedVersion; hash: Hex; signature: Hex; phrase: string };
const vectors = fixture.vectors as Vector[];

describe('v1 wallet sign-in', () => {
  test('there are vectors for both sign-ins', () => {
    expect(vectors.filter((v) => v.version === 'v2' && v.phrase.split(' ').length === 24)).toHaveLength(3);
    expect(vectors.filter((v) => v.version === 'v1' && v.phrase.split(' ').length === 12)).toHaveLength(3);
  });

  test('the wallet is asked to sign exactly what v1 asks', async () => {
    for (const { key, address, version, hash, signature } of vectors) {
      const typed = v1SeedTypedData(address, version);
      expect(hashTypedData(typed)).toBe(hash);
      expect(await privateKeyToAccount(key).signTypedData(typed)).toBe(signature);
      expect('chainId' in typed.domain).toBe(false);
    }
  });

  test('the phrase is the one v1 makes, however the address or the recovery byte is written', async () => {
    for (const { address, version, signature, phrase } of vectors) {
      expect(await v1WalletPhrase(signature, address, version)).toBe(phrase);
      expect(await v1WalletPhrase(signature, address.toLowerCase() as Hex, version)).toBe(phrase);
      const zeroBased = `${signature.slice(0, -2)}${signature.endsWith('1b') ? '00' : '01'}` as Hex;
      expect(await v1WalletPhrase(zeroBased, address, version)).toBe(phrase);
    }
  });

  test('anything but the connected address\'s own 65 bytes is refused', async () => {
    const [{ address, version, signature }, other] = [vectors[0], vectors[2]];
    // Another key's signature, as from a contract wallet's owner.
    expect(await v1WalletPhrase(other.signature, address, version)).toBeNull();
    // The same wallet, but over the other sign-in's data.
    expect(await v1WalletPhrase(signature, address, 'v1')).toBeNull();
    // Contract wallet formats: longer, compact, none.
    for (const bad of [
      concat([signature, '0x00']), concat([signature, signature]), '0x', `0x${'00'.repeat(65)}`,
      serializeCompactSignature(signatureToCompactSignature(parseSignature(signature))),
    ] as Hex[]) expect(await v1WalletPhrase(bad, address, version)).toBeNull();
  });
});
