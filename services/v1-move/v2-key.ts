// The account here that is made from a v1 account's own phrase.
//
// Its owner is the phrase's first Ethereum address, so any wallet that takes the
// phrase opens the same account. It signs the same message a wallet signs to unlock,
// which is what an account key holds. It never needs gas: any wallet may post the
// registration it signs.
//
// This runs in the worker, beside the phrase. The page gets the account key and
// signed registrations, never the phrase or the private key.
import { keccak256, toBytes, toHex, type Address, type Hex } from 'viem';
import { mnemonicToAccount } from 'viem/accounts';

/** The unlock message of services/sdk-setup.ts, without the SDK. A test holds the two together. */
export function v2UnlockTypedData(address: Address) {
  return {
    domain: {
      name: 'Standardized Secret Derivation',
      version: '1',
      verifyingContract: '0x0000000000000000000000000000000000000000',
      salt: keccak256(toHex('TODO-privacy-pools-v2')),
    },
    types: { SecretDerivation: [{ name: 'purpose', type: 'string' }, { name: 'addressHash', type: 'bytes32' }] },
    primaryType: 'SecretDerivation',
    message: {
      purpose: 'This signature is used to deterministically derive application-specific secrets from your master seed. It is not a transaction and will not cost any gas.',
      addressHash: keccak256(toBytes(address)),
    },
  } as const;
}

/** What one registration sets, on one chain's keystore. */
export type KeyRegistration = {
  chainId: number; keystore: Address; authDigest: bigint; nullifyingKeyHash: bigint; deadline: bigint;
};

export function keyRegistrationTypedData(account: Address, { chainId, keystore, authDigest, nullifyingKeyHash, deadline }: KeyRegistration) {
  return {
    domain: { name: 'PrivacyPoolsKeystore', version: '1', chainId, verifyingContract: keystore },
    types: {
      SetAuthPolicy: [
        { name: 'account', type: 'address' }, { name: 'authDigest', type: 'uint256' },
        { name: 'nullifyingKeyHash', type: 'uint256' }, { name: 'deadline', type: 'uint256' },
      ],
    },
    primaryType: 'SetAuthPolicy',
    message: { account, authDigest, nullifyingKeyHash, deadline },
  } as const;
}

/** The two parts of an account key (services/account-key.ts). */
export async function v2KeyOf(phrase: string): Promise<{ address: Address; signature: Hex }> {
  const account = mnemonicToAccount(phrase);
  return { address: account.address, signature: await account.signTypedData(v2UnlockTypedData(account.address)) };
}

export function signKeyRegistration(phrase: string, registration: KeyRegistration): Promise<Hex> {
  const account = mnemonicToAccount(phrase);
  return account.signTypedData(keyRegistrationTypedData(account.address, registration));
}
