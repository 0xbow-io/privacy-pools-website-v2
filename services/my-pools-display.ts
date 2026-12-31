import type { Transaction } from '@/components/pools-provider';
import { isMoveFromV1 } from '@/config/v1-move';
import type { YieldEarnedRow } from '@/services/yield-earned';
import { fundsChipText, poolEntryReview, swapExecutionLabel } from './funds-state';
import { LOADING_FIGURE } from '@/services/token-format';
import { formatUsd } from '@/services/format-fiat';

/** Presentation only: never used for quotes, spend limits, or accounting. */
export function cardAmount(text: string): string {
  return text.replace(/^[~≈]\s*/, '');
}

export function myPoolsTransactionTitle(label: string): string {
  return ({ 'Withdrawal': 'Withdraw', 'Withdrawal via swap': 'Withdraw + swap',
    'Deposit via swap': 'Deposit + swap', 'Transfer In': 'Transfer in',
    'Transfer Out': 'Transfer out' } as Record<string, string>)[label] ?? label;
}

export function transactionPrivacyRoute(tx: Pick<Transaction, 'type' | 'sentToOther' | 'setupKind' | 'chainId' | 'fullAddress'>): string {
  if (tx.setupKind) return 'Account setup';
  if (isMoveFromV1(tx)) return 'Private → Private';
  if (tx.type === 'Deposit') return 'Public → Private';
  if (tx.type === 'Swap' || tx.type === 'Transfer' || tx.sentToOther) return 'Private → Private';
  if (tx.type === 'Withdrawal' || tx.type === 'Exit') return 'Private → Public';
  return '';
}

/** In All, a withdrawal's feed address is its payee, which the ASP reads from the withdrawal's own transaction.
 * In Mine, only a payout field or a locally reconstructed recipient can be called "Sent to". */
export function transactionParty(tx: Pick<Transaction, 'type' | 'chainId' | 'fullAddress' | 'direction' | 'recipient' | 'payeeChainId' | 'isLineageSynthetic' | 'recordedRecipient' | 'setupKind' | 'delivery' | 'viaSwap' | 'receivedAs' | 'sentToOther' | 'depositFor'>, direction: string | null, payee: string | null, scope: 'mine' | 'all' = 'mine', owner?: string | null, classificationPending = false, networkName: (chainId: number) => string | undefined = () => undefined) {
  const party = (label: string, address: string | undefined | null, missing = scope === 'mine' && classificationPending ? LOADING_FIGURE : 'Address unknown') =>
    ({ label, value: address || missing, address: address || undefined });
  if (tx.type === 'Transfer') {
    if (scope === 'all') return party('Recipient', null, 'Private');
    if ((direction === 'in' || direction === 'self') && owner) return party('Recipient', owner);
    if (direction === 'in') return { label: 'Added to', value: 'Shielded balance', address: undefined };
    if (direction === 'out' || payee) return party('Sent to', payee || (tx.direction === 'out' && (tx.recordedRecipient || tx.isLineageSynthetic) ? tx.fullAddress : undefined));
    return party('Recipient', null);
  }
  if (tx.type === 'Withdrawal' && !tx.setupKind && !tx.delivery) {
    if (scope === 'all' && !tx.sentToOther) {
      const bridged = tx.payeeChainId !== undefined && tx.payeeChainId !== tx.chainId;
      const chain = bridged ? networkName(tx.payeeChainId!) ?? `chain ${tx.payeeChainId}` : null;
      return party(chain ? `Sent to on ${chain}` : 'Sent to', tx.recipient || tx.fullAddress, 'Not listed');
    }
    const payout = scope === 'mine' && (tx.recordedRecipient || tx.isLineageSynthetic) ? tx.fullAddress : undefined;
    return party('Sent to', (scope === 'mine' ? payee : undefined) || payout || (!tx.viaSwap && !tx.receivedAs && !tx.sentToOther ? tx.recipient : undefined), tx.sentToOther ? 'Private' : undefined);
  }
  if (tx.type === 'Deposit' && tx.direction === 'out' && !tx.depositFor) return party('Sent to', scope === 'mine' ? tx.fullAddress : undefined, 'Private');
  return undefined;
}

export type LedgerStatus = { tone: 'positive' | 'claim' | 'waiting' | 'attention' | 'spent' | 'exited' | 'completed'; label: string };

/** Pool approval and local spendability are distinct from transaction completion. */
type StatusRow = Pick<Transaction, 'type' | 'status' | 'reviewStatus' | 'fundsState' | 'fundsReason' | 'noteStatus' | 'swapOut' | 'isOptimistic' | 'setupKind' | 'incompleteAction'>;

export function transactionLedgerStatus(tx: StatusRow, fullySpent: boolean): LedgerStatus | null {
  const execution = swapExecutionLabel(tx);
  if (execution) return { tone: execution === 'Delivering' ? 'waiting' : 'completed', label: execution };
  return transactionFundsStatus(tx, fullySpent);
}

export function transactionFundsStatus(
  tx: StatusRow,
  fullySpent: boolean,
): LedgerStatus | null {
  if ((tx.type === 'Exit' && tx.status === 'completed') || tx.status === 'exit' || tx.noteStatus?.toUpperCase() === 'EXITED')
    return { tone: 'exited', label: 'Exited' };
  // DEV-432: only the relayer fee landed for an action this device submitted.
  if (tx.incompleteAction) return { tone: 'attention', label: 'Fee only' };
  if (fullySpent) return { tone: 'spent', label: 'Fully spent' };
  const reviewed = !tx.setupKind && (tx.type === 'Deposit' || tx.type === 'Swap');
  if (tx.fundsState === 'at_risk' || (reviewed && ['declined', 'poi_required'].includes(tx.reviewStatus)) || tx.noteStatus?.toUpperCase() === 'REJECTED')
    return { tone: 'attention', label: tx.fundsReason === 'poi_required' || tx.reviewStatus === 'poi_required' ? 'Proof required' : 'Rejected' };
  if (tx.status === 'failed') return { tone: 'attention', label: 'Failed' };
  if (tx.swapOut?.delivering) return { tone: 'waiting', label: 'Delivering' };
  if (tx.fundsState === 'ready') {
    const approvedDeposit = tx.type === 'Deposit' && poolEntryReview(tx) === 'approved';
    return { tone: 'positive', label: approvedDeposit ? 'Approved' : 'Ready to spend' };
  }
  if (tx.fundsState === 'claim') return { tone: 'claim', label: fundsChipText({ state: 'claim', reason: 'registration_required' }) };
  if (tx.fundsState) return { tone: 'waiting', label: fundsChipText({ state: tx.fundsState, reason: tx.fundsReason ?? 'spendable' }) };
  if (poolEntryReview(tx) === 'approved') return { tone: 'positive', label: 'Approved' };
  if (poolEntryReview(tx) === 'pending') return { tone: 'waiting', label: 'Pending approval' };
  if (tx.status === 'pending') return { tone: 'waiting', label: 'Pending' };
  if (tx.status === 'completed') return { tone: 'completed', label: 'Completed' };
  return null;
}

export function receiptClaimAvailable(row: Transaction | undefined, direction: string | null, fullySpent: boolean, authored: boolean) {
  if (!row || row.claimTxHash || authored || row.fundsReason !== 'registration_required' || row.status !== 'completed') return false;
  const incoming = row.type === 'Transfer' && direction === 'in';
  return (incoming || row.type === 'Deposit' || row.type === 'Swap') && transactionFundsStatus(row, fullySpent)?.tone === 'claim';
}

export function cardYieldEarned(earned: YieldEarnedRow, price: number): string {
  if (earned.state === 'loading') return '…';
  if (earned.state !== 'ok') return '—';
  const { amount, lowerBound, text } = earned.display;
  if (amount === 0 && !lowerBound) return formatUsd(0);
  // No price is not zero. Keep the underlying figure and its bound instead.
  if (!(price > 0) || !Number.isFinite(price)) return text;
  const usd = amount * price;
  const value = lowerBound && usd < 0.01 ? '$0.00' : formatUsd(usd);
  return value;
}

/** Rank only known, unrounded USD values; unknowns retain their source order. */
export function largestHoldings<T extends { balanceUsd?: number }>(holdings: readonly T[], limit = 4): T[] {
  const value = (holding: T) => Number.isFinite(holding.balanceUsd) ? holding.balanceUsd! : -Infinity;
  return [...holdings].sort((a, b) => value(b) - value(a)).slice(0, limit);
}
