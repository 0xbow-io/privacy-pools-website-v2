// A one-time address for each v1 deposit, made from the user's own wallet, so a
// two-step move touches none of the addresses they already use.
//
// Every byte must stay as in the migration script (v2-monorepo
// tools/v1-migration/src/step.ts): the same wallet then finds the same addresses
// there, which is the way back to the money if this page is gone. The fixed vectors
// in services/__tests__/v1-one-time.test.ts come from that code.
//
// The page uses only the typed data. The signature is as secret as the keys, so the
// rest runs in the worker (services/v1-move/worker.ts).
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  bytesToBigInt, getAddress, hexToBytes, isAddressEqual, keccak256, numberToHex, recoverTypedDataAddress, stringToBytes, type Address, type Hex,
} from 'viem';
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import type { V1Symbol } from '@/config/v1-move';

const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

/** Any other asset would need the chain's coin for gas at an address that never had any. */
export const isNativeSymbol = (symbol: V1Symbol): boolean => symbol === 'ETH' || symbol === 'BNB';

/** What the wallet signs, twice. It moves no funds by itself. */
export function oneTimeTypedData(owner: Address) {
  return {
    domain: { name: 'Privacy Pools V1 to V2', version: '1' },
    types: { MigrationKey: [{ name: 'purpose', type: 'string' }, { name: 'account', type: 'bytes32' }] },
    primaryType: 'MigrationKey',
    message: {
      purpose: 'Derive the one-time addresses that move my V1 deposits into V2',
      account: keccak256(getAddress(owner)),
    },
  } as const;
}

export type OneTimeAccounts = (chainId: number, label: bigint) => PrivateKeyAccount;

/**
 * Null when the wallet could not find the addresses again: it signs differently each
 * time, or not with the key of `owner` itself, as a contract wallet does. An EIP-7702
 * account signs with its own key.
 */
export async function oneTimeAccounts(owner: Address, [first, second]: readonly [Hex, Hex]): Promise<OneTimeAccounts | null> {
  if (!/^0x[0-9a-fA-F]{130}$/.test(first) || first.toLowerCase() !== second.toLowerCase()) return null;
  const signer = await recoverTypedDataAddress({ ...oneTimeTypedData(owner), signature: first }).catch(() => null);
  if (!signer || !isAddressEqual(signer, owner)) return null;
  const secret = hexToBytes(first).slice(0, 32);
  return (chainId, label) => {
    const okm = hkdf(sha256, secret, hexToBytes(owner), stringToBytes(`privacy-pools/v1-to-v2:${chainId}:${label}`), 48);
    return privateKeyToAccount(numberToHex((bytesToBigInt(okm) % (SECP256K1_N - 1n)) + 1n, { size: 32 }));
  };
}
