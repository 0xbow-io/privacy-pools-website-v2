import type {
  BatchTransferQuoteParams, BatchTransferRelayerQuote, RelayBatchTransferParams, RelayerInfo, TransferResult,
} from '@privacy-pools-v2/sdk';
import type { Address, Note } from '@/services/sdk-types';
import type { QuoteNoteCounts } from '@/services/quote-note-counts';
import { relayerFeeJitterAllowance } from '@/services/relayer-fee-jitter';
import { bestBoundedTopN, TRANSFER_MAX_INPUTS, TRANSFER_MAX_LABELS } from '@/services/transfer-note-selection';

const MAX_BATCH = 10;
type Group = { notes: Note[]; value: bigint; counts: QuoteNoteCounts };

/** Caller supplies positive, owned, active notes of one asset. Never chain batches. */
export function batchGroups(notes: readonly Note[]): Group[] {
  const groups: Group[] = [];
  let remaining = [...notes];
  while (remaining.length && groups.length < MAX_BATCH) {
    const { selectedNotes: picked, accumulated } = bestBoundedTopN(remaining, TRANSFER_MAX_INPUTS, TRANSFER_MAX_LABELS);
    if (!picked.length || accumulated <= 0n) break;
    const used = new Set(picked.map(n => n.commitment.toLowerCase()));
    remaining = remaining.filter(n => !used.has(n.commitment.toLowerCase()));
    // Quote the maximum recipient fan-out. The exact split depends on the signed fees.
    const counts = { inputs: picked.length, outputs: new Set(picked.map(n => n.label)).size * 2 };
    groups.push({ notes: picked, value: accumulated, counts });
  }
  return groups;
}

type FeeFor = (counts: QuoteNoteCounts) => bigint | null;
/** Fees from a binding quote, by position in the full group list. A gap falls back to the estimate. */
type ReviewedFees = readonly (bigint | undefined)[];
const padded = (fee: bigint) => fee + relayerFeeJitterAllowance(fee);

/**
 * The groups that can pay for their own proof. The first one stays whatever
 * its fee: it is what a single transfer spends. An unknown fee excludes nothing.
 */
function fundedGroups(groups: readonly Group[], feeFor: FeeFor, reviewed: ReviewedFees) {
  return groups.map((group, i) => ({ group, fee: reviewed[i] ?? feeFor(group.counts) }))
    .filter(({ group, fee }, i) => i === 0 || fee === null || group.value > padded(fee));
}

/** What a batch can spend: a group worth less than its own fee adds nothing. */
export const batchCapacity = (groups: readonly Group[], feeFor: FeeFor = () => null, reviewed: ReviewedFees = []) =>
  fundedGroups(groups, feeFor, reviewed).reduce((sum, { group }) => sum + group.value, 0n);

/**
 * Local preview only. Include fees in the target only for recipient-exact sends.
 * Null means one transfer is enough, or that a second proof would not help.
 * `singleFee` is the fee the form adds to a single transfer.
 */
export function selectBatch(groups: Group[], amount: bigint, exact: boolean, feeFor: FeeFor,
  reviewed: ReviewedFees = [], singleFee: bigint | null = null,
) {
  const funded = fundedGroups(groups, feeFor, reviewed);
  if (funded.length < 2 || amount <= 0n) return null;
  const fitsOne = amount <= funded[0].group.value;
  if (fitsOne) {
    const own = funded[0].fee;
    if (!exact || own === null) return null;
    const reserve = singleFee !== null && singleFee > padded(own) ? singleFee : padded(own);
    if (amount + reserve <= funded[0].group.value) return null;
  }
  let accumulated = 0n;
  let fee: bigint | null = 0n;
  let reserve = 0n;
  const selected: Group[] = [];
  for (const { group, fee: own } of funded) {
    selected.push(group);
    accumulated += group.value;
    fee = own === null || fee === null ? null : fee + own;
    reserve = exact && fee !== null ? padded(fee) : 0n;
    // An amount that fits one group got here for its fee, so it needs a second.
    if (accumulated >= amount + reserve && !(fitsOne && selected.length < 2)) break;
  }
  if (selected.length < 2) return null;
  // One transfer covers the amount but not its fee, and neither does the whole
  // balance: the fee comes out of the amount, which one transfer can do.
  if (fitsOne && accumulated < amount + reserve) return null;
  return { groups: selected, fee, accumulated, selectedNotes: selected.flatMap(g => g.notes), covered: accumulated >= amount };
}

/**
 * Pay each fee from its own inputs and leave every slice a positive recipient
 * output. The amounts are fixed before proving, so each slice keeps room for an
 * ordinary re-quote whenever the notes allow it.
 */
export function allocateBatch(groups: Group[], net: bigint, fees: bigint[]): bigint[] {
  if (groups.length < 2 || groups.length > MAX_BATCH || groups.length !== fees.length || net < BigInt(groups.length)) {
    throw new Error('Invalid batch size or amount. Nothing was sent.');
  }
  if (fees.some((fee, i) => fee <= 0n || groups[i].value <= fee)) {
    throw new Error('A transfer cannot cover its fee. Try a smaller amount.');
  }
  const split = (reserves: bigint[]): bigint[] | null => {
    let remaining = net;
    const amounts: bigint[] = [];
    for (const [i, { value }] of groups.entries()) {
      const capacity = value - reserves[i];
      if (capacity <= 0n) return null;
      const available = remaining - BigInt(groups.length - i - 1);
      const amount = capacity < available ? capacity : available;
      remaining -= amount;
      amounts.push(amount);
    }
    return remaining === 0n ? amounts : null;
  };
  const amounts = split(fees.map(padded)) ?? split(fees);
  if (!amounts) throw new Error('The selected notes cannot cover the amount and batch fees. Nothing was sent.');
  return amounts;
}

/** Whether a fresh quote still fits amounts whose claim notes are already stored. */
export const batchFeesFit = (groups: readonly Group[], amounts: readonly bigint[], fees: readonly bigint[]) =>
  groups.length === fees.length && groups.every(({ value }, i) => fees[i] > 0n && amounts[i] + fees[i] <= value);

/** One proof of a sent batch: its recipient outputs, and what it paid. */
export type BatchItemRecord = { outputs: readonly string[]; amountWei: bigint; feeWei: bigint };

/**
 * What each transaction of a batch paid. Usually there is one. Proofs that were
 * mined separately get their own amount and fee, so no history row carries the
 * total of the whole payment.
 */
export function batchPartTotals(items: readonly BatchItemRecord[], parts: readonly { txHash: string; outputs: readonly string[] }[]) {
  return parts.flatMap(({ txHash, outputs }) => {
    const mined = new Set(outputs.map(o => BigInt(o)));
    const own = items.filter(item => item.outputs.length > 0 && item.outputs.every(o => mined.has(BigInt(o))));
    return own.length ? [{
      txHash, outputs: own.flatMap(item => item.outputs),
      amountWei: own.reduce((sum, item) => sum + item.amountWei, 0n),
      feeWei: own.reduce((sum, item) => sum + item.feeWei, 0n),
    }] : [];
  });
}

// SDK types (v2-monorepo#550). The methods stay optional: other chains omit them.
type BatchItem = RelayBatchTransferParams['items'][number];
type BatchSession = { relayBatchTransfer?: (params: RelayBatchTransferParams) => Promise<TransferResult> };
type BatchInteractor = {
  getRelayers(): Promise<RelayerInfo[]>;
  getBatchTransferQuote?: (relayer: RelayerInfo, params: BatchTransferQuoteParams) => Promise<BatchTransferRelayerQuote>;
};

/** Called only at Confirm. Bind the contract, never the single-transfer signer EOA. */
export async function quoteTransferBatch(session: unknown, chainId: number, tokenId: Address, groups: Group[]) {
  const sdk = session as BatchSession;
  if (!sdk.relayBatchTransfer) throw new Error('Batch transfers require an updated SDK. Nothing was sent.');
  const [{ createRelayerInteractor }, { getWithdrawalProcessorAddress }] = await Promise.all([
    import('@/services/sdk-runtime'), import('@/config/relayer'),
  ]);
  const interactor: BatchInteractor = createRelayerInteractor(chainId, getWithdrawalProcessorAddress(chainId));
  const relayerInfo = (await interactor.getRelayers()).find(r => r.status === 'active');
  if (!interactor.getBatchTransferQuote || !relayerInfo) throw new Error('Batch transfers are unavailable on this network.');
  const quote = await interactor.getBatchTransferQuote(relayerInfo, {
    asset: tokenId, commit: true, transfers: groups.map(g => g.counts),
  });
  const fees = quote.fees.map(BigInt);
  const total = fees.reduce((sum, fee) => sum + fee, 0n);
  if (fees.length !== groups.length || total !== BigInt(quote.totalFee) || quote.feeCommitment.asset.toLowerCase() !== tokenId.toLowerCase()) {
    throw new Error('The batch quote does not match the transfer. Nothing was sent.');
  }
  const submit = sdk.relayBatchTransfer.bind(sdk);
  return { quote, fees, total, submit: (items: BatchItem[]) => submit({ tokenId, relayerInfo, quote, items }) };
}
