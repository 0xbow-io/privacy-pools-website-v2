// The v1 relayer: a signed quote, checked before anything is proved on it, and
// the withdrawal it submits.
import { decodeAbiParameters, isAddressEqual, parseAbiParameters, zeroAddress, type Address, type Hex } from 'viem';
import { V1_CHAINS, V1_MAX_RELAY_FEE_BPS, V1_RELAYER_URL, type V1Pool } from '@/config/v1-move';
import { policedFetch } from '@/services/egress-fetch';
import type { V1Proof, V1Withdrawal } from '@/services/v1-move/types';

type FeeCommitment = { withdrawalData: Hex } & Record<string, unknown>;
export type V1Quote = { feeBps: bigint; received: bigint; withdrawal: V1Withdrawal; feeCommitment: FeeCommitment };

/** `sent` is true when the relayer may have submitted the withdrawal anyway. */
export class V1RelayerError extends Error {
  constructor(message: string, readonly sent = false) {
    super(message);
    this.name = 'V1RelayerError';
  }
}

const RELAY_DATA = parseAbiParameters('address recipient, address feeRecipient, uint256 relayFeeBPS');

/** Refuses a quote that pays another address or takes more than v1 allows. */
export function readV1Quote(body: unknown, pool: V1Pool, amount: bigint, recipient: Address): V1Quote {
  const chain = V1_CHAINS.find(({ id }) => id === pool.chainId);
  if (!chain) throw new V1RelayerError('Unknown chain');
  const commitment = (body as { feeCommitment?: FeeCommitment } | null)?.feeCommitment;
  if (!commitment || typeof commitment.withdrawalData !== 'string') throw new V1RelayerError('No signed quote');
  let to: Address;
  let feeBps: bigint;
  try {
    [to, , feeBps] = decodeAbiParameters(RELAY_DATA, commitment.withdrawalData);
  } catch {
    throw new V1RelayerError('Unreadable quote');
  }
  if (isAddressEqual(recipient, zeroAddress)) throw new V1RelayerError('No address to pay');
  if (!isAddressEqual(to, recipient)) throw new V1RelayerError('The quote pays another address');
  if (feeBps > V1_MAX_RELAY_FEE_BPS) throw new V1RelayerError('The fee is above the v1 limit');
  return {
    feeBps,
    // The entrypoint's own rounding: the fee is floored.
    received: amount - (amount * feeBps) / 10_000n,
    withdrawal: { processooor: chain.entrypoint, data: commitment.withdrawalData },
    feeCommitment: commitment,
  };
}

async function post(path: string, body: unknown): Promise<Response> {
  return policedFetch('v1-relayer', V1_RELAYER_URL, `${V1_RELAYER_URL.replace(/\/+$/, '')}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)),
  });
}

export async function quoteV1Withdrawal(pool: V1Pool, amount: bigint, recipient: Address): Promise<V1Quote> {
  const res = await post('/relayer/quote', {
    chainId: pool.chainId, amount: amount.toString(), asset: pool.asset, extraGas: false, recipient,
  });
  if (!res.ok) throw new V1RelayerError(`Quote refused (${res.status})`);
  return readV1Quote(await res.json(), pool, amount, recipient);
}

export async function sendV1Withdrawal(pool: V1Pool, quote: V1Quote, proof: V1Proof): Promise<void> {
  let res: Response;
  try {
    res = await post('/relayer/request', {
      withdrawal: quote.withdrawal,
      proof: proof.proof,
      publicSignals: proof.publicSignals,
      scope: pool.scope,
      chainId: pool.chainId,
      feeCommitment: quote.feeCommitment,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'EgressRefusedError') throw error;
    // The connection dropped after the request left: it may have been taken.
    throw new V1RelayerError('No answer from the relayer', true);
  }
  const answer = await res.json().catch(() => null) as { success?: boolean } | null;
  if (answer?.success === true) return;
  // A clear refusal. Anything unclear (5xx, no JSON) may still have been sent.
  const refused = answer?.success === false || (res.status >= 400 && res.status < 500);
  throw new V1RelayerError(`Withdrawal refused (${res.status})`, !refused);
}
