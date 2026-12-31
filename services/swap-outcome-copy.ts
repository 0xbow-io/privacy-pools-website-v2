/**
 * What a finished cross-chain swap screen says, by outcome (DEV-434).
 *
 * PURE (no react-native imports) so bun can pin it.
 *
 * The title stayed "Swap submitted" when nothing was deposited, and a REFUNDED
 * outcome (funds back on the SOURCE chain) was described as a payout on the
 * destination chain. LI.FI's substatus says which one happened.
 */

export type SwapDelivery = { status: 'pending' | 'done' | 'recovered' | 'failed'; refunded?: boolean } | null;

/** The success screen's title for this outcome. */
export function swapOutcomeTitle(delivery: SwapDelivery, sourceName: string, submittedTitle: string): string {
  if (delivery?.status === 'recovered') {
    return delivery.refunded ? `Swap refunded on ${sourceName}` : "Swap didn't deposit";
  }
  if (delivery?.status === 'failed') return "Swap didn't complete";
  return submittedTitle;
}

/** Where a recovered swap's funds went: the chain that actually received them. */
export function recoveredWhere(refunded: boolean | undefined, sourceName: string, destinationName: string): string {
  return refunded
    ? `the bridge issued a refund on ${sourceName}`
    : `the bridge paid the fallback address on ${destinationName} instead`;
}

/**
 * Where the far leg of a cross-chain swap is, read from the LI.FI status the
 * delivery poller already receives. Nothing here asks for one.
 * NOT_FOUND = the bridge has not picked the source tx up yet.
 */
export type BridgePhase = 'waiting' | 'bridging' | 'destination';

export function bridgePhaseOf(status: { status: string; substatus?: string | null } | null): BridgePhase | null {
  if (!status) return null;
  if (status.status === 'NOT_FOUND') return 'waiting';
  if (status.status !== 'PENDING') return null;
  return (status.substatus ?? '').toUpperCase() === 'WAIT_DESTINATION_TRANSACTION' ? 'destination' : 'bridging';
}

export type SwapStepState = 'done' | 'active' | 'todo' | 'failed';
export type SwapStep = { key: 'sent' | 'bridge' | 'deposit'; label: string; state: SwapStepState };

/**
 * The legs of a submitted cross-chain swap. The source leg is confirmed by the
 * time this screen shows, so it is always done.
 */
export function crossChainSwapSteps(input: {
  delivery: SwapDelivery;
  phase: BridgePhase | null;
  sourceName: string;
  destinationName: string;
}): SwapStep[] {
  const { delivery, phase, sourceName, destinationName } = input;
  let bridge: SwapStepState = 'active';
  let deposit: SwapStepState = 'todo';
  if (delivery?.status === 'done') {
    bridge = 'done';
    deposit = 'done';
  } else if (delivery?.status === 'recovered') {
    // A refund never reached the destination. A fallback payout did, but the
    // deposit there did not run.
    bridge = delivery.refunded ? 'failed' : 'done';
    deposit = 'failed';
  } else if (delivery?.status === 'failed') {
    if (phase === 'destination') {
      bridge = 'done';
      deposit = 'failed';
    } else {
      bridge = 'failed';
    }
  } else if (phase === 'destination') {
    bridge = 'done';
    deposit = 'active';
  }
  return [
    { key: 'sent', label: `Sent on ${sourceName}`, state: 'done' },
    { key: 'bridge', label: `Bridge to ${destinationName}`, state: bridge },
    { key: 'deposit', label: `Deposit on ${destinationName}`, state: deposit },
  ];
}

/**
 * The figure for "what arrives". It is the reviewed estimate until the swap has
 * settled and the flow holds the note it made, then that note's value. No
 * figure once the far leg did not deposit: nothing arrived as a note.
 */
export function swapResultOutput(input: {
  estimateWei: bigint;
  noteWei: bigint | null;
  delivery: SwapDelivery;
}): { wei: bigint; estimated: boolean } | null {
  const { estimateWei, noteWei, delivery } = input;
  if (delivery?.status === 'recovered' || delivery?.status === 'failed') return null;
  const settled = delivery === null || delivery.status === 'done';
  return settled && noteWei !== null ? { wei: noteWei, estimated: false } : { wei: estimateWei, estimated: true };
}

// Only a completed deposit can promise a spendable note. Blind recipients
// still need the separate claim instructions, even after delivery.
export function swapResultNextStep(input: {
  crossChain: boolean;
  recipient: 'self' | 'registered' | 'blind';
  delivery: SwapDelivery;
}): string | null {
  const { crossChain, recipient, delivery } = input;
  if ((crossChain || delivery) && delivery?.status !== 'done') return null;
  if (recipient === 'blind') return 'They can spend it after pool approval.';
  if (recipient === 'registered') return 'The recipient will see the note after their next sync and can spend it once approved. No claim link is needed.';
  return crossChain
    ? 'Your new note will appear after the next sync and can be spent once approved.'
    : 'You can spend it after pool approval.';
}

/** The value of the note the swap made, only when it is this account's own. */
export function ownNoteValue(note: { isOwned?: boolean; value?: string } | null | undefined): bigint | null {
  if (!note?.isOwned || typeof note.value !== 'string' || note.value === '') return null;
  try {
    const value = BigInt(note.value);
    return value > 0n ? value : null;
  } catch {
    return null;
  }
}

/**
 * What to tell the user while the far leg is still running. Matches the code:
 * the screen is the only place a failure is reported as it happens, and a
 * closed tab stops the tracking, but not the swap.
 */
export const SWAP_KEEP_OPEN = 'Keep this open to see where the funds go if the bridge fails.';
export const SWAP_IF_CLOSED = 'If you close it, the swap keeps going and shows as pending in your activity.';
/** A swap-send: the note is the recipient's, so this account never syncs it. */
export const SWAP_SEND_IF_CLOSED = 'If you close it, the swap keeps going and shows as sent in your activity.';
export const SWAP_EXECUTING_KEEP_OPEN = 'Keep this window open until the swap is sent.';

/** Delivery can remain pending after the status reader has gone quiet. */
export function swapTrackingNotice(delivery: SwapDelivery, canTrack: boolean, timedOut: boolean): string | null {
  if (delivery?.status !== 'pending') return null;
  if (timedOut) return 'Live tracking stopped after two hours. Delivery is unconfirmed. Check the bridge status before trying again.';
  if (!canTrack) return 'Live tracking is paused. Delivery is unconfirmed. Check the bridge status before trying again.';
  return null;
}

export function swapStayGuidance(delivery: SwapDelivery, forOther = false): string | null {
  return delivery?.status === 'pending' ? `${SWAP_KEEP_OPEN} ${forOther ? SWAP_SEND_IF_CLOSED : SWAP_IF_CLOSED}` : null;
}

/** LI.FI substatus → refunded to the source chain. */
export function isRefundSubstatus(substatus: string | null | undefined): boolean {
  return (substatus ?? '').toUpperCase() === 'REFUNDED';
}

export type SwapResultTone = 'success' | 'neutral' | 'warning';

/**
 * How the result screen marks this outcome. A fallback payout, refund or
 * failure is not a success, and no destination note exists for it, so the
 * "couldn't record the new note" warning would be false there.
 * `null` delivery = no far leg to wait for (same-chain), the swap is done.
 */
export function swapResultIndicator(delivery: SwapDelivery, noteSyncFailed: boolean): { tone: SwapResultTone; showNoteSyncWarning: boolean } {
  if (delivery?.status === 'recovered' || delivery?.status === 'failed') {
    return { tone: 'warning', showNoteSyncWarning: false };
  }
  return { tone: delivery?.status === 'pending' ? 'neutral' : 'success', showNoteSyncWarning: noteSyncFailed };
}
