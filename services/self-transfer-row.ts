// What a spend of mine reads as when the only value that left my balance was
// the relayer's fee (UserSpend kind 'fee', services/transact-shape.ts).
//
// Every output of such a tx is my own note, so nothing reached anyone else: it
// is a private transfer to myself. The chain says so on any device, either
// through the relayer's TRANSFER route or through more outputs than input
// labels, which the withdrawal builder cannot produce. It is a consolidation
// only when it has the Consolidate action's shape, which is when the spend
// carries note counts (UserSpend.consolidation); anything else is a
// self-transfer, and note counts mean nothing on it. Neither label reads a
// local stamp.

export type NoteCounts = { spent: number; created: number };

/** The row's type as the user reads it. */
export function selfTransferLabel(consolidation: NoteCounts | undefined): string {
  return consolidation ? 'Consolidation' : 'Self-transfer';
}

const notesWord = (n: number) => `${n} ${n === 1 ? 'note' : 'notes'}`;

/** "3 notes → 1 note", as the consolidation panel writes it. */
export function noteCountText(counts: NoteCounts): string {
  return `${notesWord(counts.spent)} → ${notesWord(counts.created)}`;
}

/** The headline a consolidation row shows in place of an amount, or null. */
export function consolidationHeadline(tx: { direction?: string; noteCounts?: NoteCounts }): string | null {
  return tx.direction === 'self' && tx.noteCounts ? noteCountText(tx.noteCounts) : null;
}

/** Does this row's amount state only the relayer fee? */
export function isFeeAmountRow(tx: { direction?: string }): boolean {
  return tx.direction === 'self';
}

// DEV-432: a fee-only spend that THIS device submitted as something else.
//
// The chain labels above never read a local stamp, and they stay that way: a
// row with no record (another device, cleared storage) keeps them. But when
// this device recorded what it submitted (services/own-actions-core.ts, keyed
// by our own tx hash, never sent anywhere), a fee-only result of a swap, a
// withdrawal or a consolidation that merged nothing is an action that did not
// happen, and the user paid for it. That row must say so, not read as a
// neutral transfer to myself. Only positive local intent changes the label;
// a missing record never turns into a claim that something failed.

/** What a fee-only row was meant to be, when the device knows and it failed. */
export type IncompleteAction = 'swap' | 'withdraw' | 'consolidate';

/** The own-action kinds this reads. Kept structural so tests need no store. */
type IntentKind = 'shield' | 'withdraw' | 'send' | 'swap' | 'consolidate' | 'setup-gas' | 'setup-register';

/**
 * Classify a fee-only spend by the action this device submitted for its tx.
 *
 * - swap / withdraw: neither builder makes an all-owned, fee-only transact,
 *   so if one landed like that, the action did not run.
 * - consolidate: it worked when it left fewer notes than it spent (that is
 *   the Consolidation label, with its counts); otherwise it had no effect.
 * - send, setup, shield, or no record: not a failure this can prove.
 */
export function feeOnlyOutcome(
  kind: IntentKind | null | undefined,
  counts: NoteCounts,
): { incomplete: IncompleteAction } | { consolidation: NoteCounts } | null {
  if (kind === 'swap' || kind === 'withdraw') return { incomplete: kind };
  if (kind === 'consolidate') {
    return counts.created < counts.spent ? { consolidation: counts } : { incomplete: 'consolidate' };
  }
  return null;
}

const INCOMPLETE_LABEL: Record<IncompleteAction, string> = {
  swap: "Swap didn't complete · fee paid",
  withdraw: "Withdrawal didn't complete · fee paid",
  consolidate: 'Consolidation had no effect · fee paid',
};

const INCOMPLETE_HINT: Record<IncompleteAction, string> = {
  swap: 'Only the relayer fee was paid. No swap ran and your funds are still in your private balance. You can try the swap again.',
  withdraw: 'Only the relayer fee was paid. Nothing was withdrawn and your funds are still in your private balance. You can try again.',
  consolidate: 'Only the relayer fee was paid. No notes were merged and your funds are still in your private balance.',
};

export function incompleteActionLabel(action: IncompleteAction): string {
  return INCOMPLETE_LABEL[action];
}

export function incompleteActionHint(action: IncompleteAction): string {
  return INCOMPLETE_HINT[action];
}

export const PLAIN_SELF_SEND_ERROR = 'That is your own account. Sending to yourself only pays the relayer fee.';

/**
 * The Send form's refusal of a plain send to my own account (DEV-432), or
 * null. Such a send spends a note, creates one of my own plus change, and its
 * only effect is the relayer fee. Consolidate and a swap to myself are the
 * self-sends that do something, so they pass.
 */
export function plainSelfSendRefusal(input: {
  evm: boolean;
  consolidating: boolean;
  swapSend: boolean;
  toOwnAccount: boolean;
}): string | null {
  return input.evm && input.toOwnAccount && !input.consolidating && !input.swapSend ? PLAIN_SELF_SEND_ERROR : null;
}
