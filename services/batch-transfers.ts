import type { BatchWithdrawalRelayerQuote, RelayerInfo, RelayTransferParams, TransferResult } from '@privacy-pools-v2/sdk';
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

export const batchCapacity = (groups: readonly Group[]) => groups.reduce((sum, g) => sum + g.value, 0n);

/** Local preview only. Include fees in the target only for recipient-exact sends. */
export function selectBatch(groups: Group[], amount: bigint, exact: boolean, feeFor: (counts: QuoteNoteCounts) => bigint | null,
  reviewedFees: readonly bigint[] = [],
) {
  if (!groups.length || amount <= groups[0].value) return null;
  let accumulated = 0n;
  let fee: bigint | null = 0n;
  const selected: Group[] = [];
  for (const group of groups) {
    // When Confirm returns a higher price, reuse that prefix and price any
    // extra proof locally. A larger selection always goes back through Review.
    const estimate = reviewedFees[selected.length] ?? feeFor(group.counts);
    // Headroom alone must not add dust that cannot fund a positive output.
    if (exact && fee !== null && accumulated >= amount + fee && estimate !== null && group.value <= estimate) break;
    selected.push(group);
    accumulated += group.value;
    fee = estimate === null || fee === null ? null : fee + estimate;
    const reserve = exact && fee !== null ? fee + relayerFeeJitterAllowance(fee) : 0n;
    if (accumulated >= amount + reserve) break;
  }
  return { groups: selected, fee, accumulated, selectedNotes: selected.flatMap(g => g.notes), covered: accumulated >= amount };
}

/** Pay each fee from its own inputs and leave every slice a positive recipient output. */
export function allocateBatch(groups: Group[], net: bigint, fees: bigint[]): bigint[] {
  if (groups.length < 2 || groups.length > MAX_BATCH || groups.length !== fees.length || net < BigInt(groups.length)) {
    throw new Error('Invalid batch size or amount. Nothing was sent.');
  }
  let remaining = net;
  const amounts = groups.map(({ value }, i) => {
    const capacity = value - fees[i];
    if (fees[i] <= 0n || capacity <= 0n) throw new Error('A transfer cannot cover its fee. Try a smaller amount.');
    const available = remaining - BigInt(groups.length - i - 1);
    const amount = capacity < available ? capacity : available;
    remaining -= amount;
    return amount;
  });
  if (remaining !== 0n) throw new Error('The selected notes cannot cover the amount and batch fees. Nothing was sent.');
  return amounts;
}

// Structural boundary until the SDK containing relayBatchTransfer is re-vendored.
type BatchQuote = BatchWithdrawalRelayerQuote & { fees: string[] };
type BatchItem = Pick<RelayTransferParams, 'inputCommitments' | 'amount' | 'recipient' | 'recipientEvmAddress'>;
type BatchParams = { tokenId: Address; relayerInfo: RelayerInfo; quote: BatchQuote; items: BatchItem[] };
type BatchSession = { relayBatchTransfer?: (params: BatchParams) => Promise<TransferResult> };
type BatchInteractor = {
  getRelayers(): Promise<RelayerInfo[]>;
  getBatchTransferQuote?: (relayer: RelayerInfo, params: { asset: Address; commit: true; transfers: QuoteNoteCounts[] }) => Promise<BatchQuote>;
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
