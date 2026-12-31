// The v1 app's wallet sign-in: one EIP-712 signature becomes the recovery phrase.
// Every byte must stay as in privacy-pools-website src/utils/seedSignature.ts and
// walletSeed.ts, or the sign-in opens another, empty account. The fixed vectors in
// services/__tests__/v1-wallet-seed.json come from that code.
//
// The page uses only the typed data. The signature is as secret as the phrase, so
// the rest runs in the worker (services/v1-move/worker.ts).
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hexToBytes, isAddressEqual, keccak256, recoverTypedDataAddress, stringToBytes, type Address, type Hex } from 'viem';
import { english } from 'viem/accounts';

/** v1's own names. `v2` is its current sign-in, 24 words. `v1` is the legacy one, 12 words. */
export type V1SeedVersion = 'v1' | 'v2';

const contextOf = (version: V1SeedVersion) => `privacy-pools/wallet-seed:${version}`;

/** No chain id in the domain, so it signs the same on any network. */
export function v1SeedTypedData(address: Address, version: V1SeedVersion) {
  return {
    domain: { name: 'Privacy Pools', version: '1' },
    types: {
      DeriveSeed: [
        { name: 'action', type: 'string' },
        { name: 'context', type: 'string' },
        { name: 'addressHash', type: 'bytes32' },
      ],
    },
    primaryType: 'DeriveSeed',
    message: { action: 'Derive Account Seed', context: contextOf(version), addressHash: keccak256(address) },
  } as const;
}

/**
 * Null unless `signature` is 65 bytes and made by the key of `address` itself. A
 * contract wallet signs in other formats. An EIP-7702 account signs with its own key.
 */
export async function v1WalletPhrase(signature: Hex, address: Address, version: V1SeedVersion): Promise<string | null> {
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) return null;
  const signer = await recoverTypedDataAddress({ ...v1SeedTypedData(address, version), signature }).catch(() => null);
  if (!signer || !isAddressEqual(signer, address)) return null;
  const bytes = hexToBytes(signature);
  const r = bytes.slice(0, 32);
  const entropy = hkdf(sha256, r, hexToBytes(address), stringToBytes(contextOf(version)), version === 'v1' ? 16 : 32);
  const phrase = phraseOf(entropy);
  for (const secret of [bytes, r, entropy]) secret.fill(0);
  return phrase;
}

/** BIP-39, English. */
function phraseOf(entropy: Uint8Array): string {
  const bits = (data: Uint8Array) => [...data].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  const all = bits(entropy) + bits(sha256(entropy)).slice(0, entropy.length / 4);
  return all.match(/.{11}/g)!.map((index) => english[parseInt(index, 2)]).join(' ');
}
