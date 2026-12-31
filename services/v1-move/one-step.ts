// Moving a v1 deposit in one transaction: the v1 withdrawal pays the V1Migrator
// contract, which makes the deposit here in the same call. What the deposit does
// not use goes to the relayer as its fee.
//
// The contract has no limit on that fee and does not check the router, and the
// relayer's quote is not signed. So all of it is settled here, before the v1
// proof binds it: the migrator and the router come from this app's config, and
// the fee is capped twice, on the quote and on the deposit really built.
//
// Pure apart from the two relayer calls, so the tests can assert on it.
import {
  decodeAbiParameters, decodeFunctionData, encodeAbiParameters, isAddress, isAddressEqual, zeroAddress, type Address, type Hex,
} from 'viem';
import { V1_MAX_RELAY_FEE_BPS, type V1Pool } from '@/config/v1-move';
import { policedFetch } from '@/services/egress-fetch';
import { V1RelayerError } from '@/services/v1-move/relayer';
import type { V1Proof, V1Withdrawal } from '@/services/v1-move/types';
import {
  DEPOSIT_EXACT_SHARES_NATIVE_SELECTOR, PP_ROUTER_DEPOSIT_ABI, PP_ROUTER_DEPOSIT_NATIVE_ABI, selectorOf,
} from '@/services/yield-native-deposit';

export type OneStepQuote = { fee: bigint; received: bigint; feeRecipient: Address };

/** The relayer does not do this, or not for this deposit or this contract. Another try will not help. */
export class OneStepUnavailable extends Error {}

/** The most the relayer may keep of `amount`. */
export function maxOneStepFee(amount: bigint): bigint {
  return (amount * V1_MAX_RELAY_FEE_BPS) / 10_000n;
}

/** `migrator` is this app's own address for the contract. A quote for another one is refused. */
export function readOneStepQuote(body: unknown, amount: bigint, migrator: Address): OneStepQuote {
  const quote = body as { migrator?: unknown; feeRecipient?: unknown; feeAmount?: unknown } | null;
  if (typeof quote?.migrator !== 'string' || !isAddress(quote.migrator, { strict: false })
    || typeof quote.feeRecipient !== 'string' || !isAddress(quote.feeRecipient, { strict: false })
    || typeof quote.feeAmount !== 'string' || !/^\d+$/.test(quote.feeAmount)) {
    throw new V1RelayerError('Unreadable quote');
  }
  if (!isAddressEqual(quote.migrator, migrator)) throw new OneStepUnavailable('The quote names another contract');
  if (isAddressEqual(quote.feeRecipient, zeroAddress) || isAddressEqual(quote.feeRecipient, migrator)) {
    throw new V1RelayerError('The quote pays nobody');
  }
  const fee = BigInt(quote.feeAmount);
  if (fee > maxOneStepFee(amount)) throw new V1RelayerError('The fee is above the limit');
  return { fee, received: amount - fee, feeRecipient: quote.feeRecipient };
}

/**
 * Price movement and rounding between the quote and the deposit built on it.
 * Anything the deposit leaves beyond this would be a fee nobody was shown.
 */
function feeSlack(amount: bigint): bigint {
  return amount / 10_000n + 10n;
}

/** Refuses a deposit that would leave the relayer more than the quote said, or less. */
export function checkOneStepFee(amount: bigint, pulled: bigint, quote: OneStepQuote): void {
  const left = amount - pulled;
  if (left < quote.fee) throw new Error('The deposit does not leave the fee');
  if (left > quote.fee + feeSlack(amount) || left > maxOneStepFee(amount) + feeSlack(amount)) {
    throw new Error('The deposit leaves more than the fee');
  }
}

const PROOF = [
  { name: 'pA', type: 'uint256[2]' }, { name: 'pB', type: 'uint256[2][2]' },
  { name: 'pC', type: 'uint256[2]' }, { name: 'pubSignals', type: 'uint256[4]' },
] as const;
/** IV1Migrator.MigrationData. */
export const MIGRATION_DATA = [{
  type: 'tuple',
  components: [
    { name: 'router', type: 'address' },
    { name: 'depositProof', type: 'tuple', components: PROOF },
    { name: 'noteData', type: 'tuple', components: [{ name: 'hint', type: 'bytes32' }, { name: 'data', type: 'bytes' }] },
    { name: 'aspCiphertext', type: 'bytes' },
    { name: 'feeRecipient', type: 'address' },
  ],
}] as const;

/** The v1 withdrawal that makes `deposit`, a prepared call to this app's own router. */
export function oneStepWithdrawal(
  deposit: { to: string; data: string }, router: Address, migrator: Address, feeRecipient: Address,
): V1Withdrawal {
  if (!isAddress(deposit.to, { strict: false }) || !isAddressEqual(deposit.to, router)) {
    throw new Error('The deposit is for another router');
  }
  const data = deposit.data as Hex;
  const [depositProof, noteData, aspCiphertext] = selectorOf(data) === DEPOSIT_EXACT_SHARES_NATIVE_SELECTOR
    ? decodeFunctionData({ abi: PP_ROUTER_DEPOSIT_NATIVE_ABI, data }).args
    : decodeFunctionData({ abi: PP_ROUTER_DEPOSIT_ABI, data }).args;
  return {
    processooor: migrator,
    data: encodeAbiParameters(MIGRATION_DATA, [{ router, depositProof, noteData, aspCiphertext, feeRecipient }]),
  };
}

export function readMigrationData(data: Hex) {
  return decodeAbiParameters(MIGRATION_DATA, data)[0];
}

/** A snarkjs proof as Solidity takes it: each pair of pi_b is the other way round. */
export function toCalldataProof({ proof: { pi_a: a, pi_b: b, pi_c: c }, publicSignals }: V1Proof) {
  return {
    pA: [a[0], a[1]],
    pB: [[b[0][1], b[0][0]], [b[1][1], b[1][0]]],
    pC: [c[0], c[1]],
    pubSignals: publicSignals,
  };
}

function post(relayerUrl: string, path: string, body: object): Promise<Response> {
  return policedFetch('relayer', relayerUrl, `${relayerUrl.replace(/\/+$/, '')}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)),
  });
}

export async function quoteOneStep(
  relayerUrl: string, chainId: number, pool: V1Pool, amount: bigint, migrator: Address,
): Promise<OneStepQuote> {
  const res = await post(relayerUrl, `/v1/quote/evm/${chainId}/v1-migration`, { asset: pool.asset, amount });
  // 404 before the relayer knows the route, 501 or 400 while it has no contract
  // configured, and 400 when the fee would take the whole deposit.
  if (res.status === 400 || res.status === 404 || res.status === 501) throw new OneStepUnavailable(`Quote refused (${res.status})`);
  if (!res.ok) throw new V1RelayerError(`Quote refused (${res.status})`);
  return readOneStepQuote(await res.json().catch(() => null), amount, migrator);
}

export async function sendOneStep(
  relayerUrl: string, chainId: number, pool: V1Pool, withdrawal: V1Withdrawal, proof: V1Proof,
): Promise<void> {
  let res: Response;
  try {
    res = await post(relayerUrl, `/v1/relay/evm/${chainId}/v1-migration`, {
      withdrawal, proof: toCalldataProof(proof), scope: pool.scope,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'EgressRefusedError') throw error;
    throw new V1RelayerError('No answer from the relayer', true);
  }
  if (res.ok) return;
  // A 4xx is nearly always a refusal made before it signs. The fee is fixed by the
  // proof, so one that no longer covers the gas needs a new quote and proof. It can
  // also be a broadcast that failed halfway, which the caller looks for in the history.
  throw new V1RelayerError(`Refused (${res.status})`, res.status >= 500);
}
