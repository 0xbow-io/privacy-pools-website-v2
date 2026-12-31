// Which account here a move ends in. Nothing means the account that is open here.
import { isAddress, isAddressEqual, zeroAddress, type Address } from 'viem';

/** 'other' is an account someone already set up. 'v1-key' is made from the v1 account itself (v2-key.ts). */
export type ShieldTo = { kind: 'other' | 'v1-key'; address: Address };

export function readShieldTo(raw: unknown): ShieldTo | undefined | null {
  if (raw === undefined) return undefined;
  const { kind, address } = (raw ?? {}) as Record<string, unknown>;
  if ((kind !== 'other' && kind !== 'v1-key') || typeof address !== 'string' || !isAddress(address, { strict: false })) return null;
  return { kind, address };
}

/** A typed address that can own an account. Null while it is not one. */
export function readAccountAddress(typed: string): Address | null {
  const value = typed.trim();
  return isAddress(value) && !isAddressEqual(value, zeroAddress) ? value : null;
}
