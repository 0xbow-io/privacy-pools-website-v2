/**
 * Whether a claim link's notes are approved by the ASP, and what to tell the
 * recipient when they are not.
 *
 * A note is only spendable once its label is in the ASP association set, so a
 * link opened before the sender's deposit is approved cannot be claimed yet.
 * The SDK refuses such a claim deep inside the transact with a raw
 * "note 0x… is not ACTIVE"; these rules let the claim surfaces say so first,
 * and services/claim-error-text.ts maps that raw error onto the same copy.
 *
 * Pure module: bun tests import it directly. services/link-approval.ts wires
 * the pool-wide leaves and the scheduled label decisions in.
 */

export type LinkApproval = 'approved' | 'pending' | 'poi_required' | 'rejected';

/** `unknown`: the inputs cannot prove approval, but nothing proves otherwise. */
export type LinkApprovalCheck = LinkApproval | 'unknown';

export type LabelDecisionSets = {
  rejected: ReadonlySet<string>;
  poiRequired: ReadonlySet<string>;
};

// Most blocking first: one declined note blocks the whole link.
const SEVERITY: readonly LinkApprovalCheck[] = ['rejected', 'poi_required', 'pending', 'unknown', 'approved'];

/**
 * Same rule as the SDK sync's label status (services/sdk-setup.ts
 * getLabelStatus): a decision vetoes membership, and a label outside the set is
 * pending. Without the decision snapshot a member label is only `unknown`,
 * because the sync would not promote it either.
 */
export function classifyLinkApproval(input: {
  labelHashes: readonly string[];
  approved: ReadonlySet<string>;
  decisions: LabelDecisionSets | null;
}): LinkApprovalCheck {
  if (input.labelHashes.length === 0) return 'unknown';
  let worst = SEVERITY.length - 1;
  for (const raw of input.labelHashes) {
    const hash = raw.toLowerCase();
    const verdict: LinkApprovalCheck = input.decisions?.rejected.has(hash) ? 'rejected'
      : input.decisions?.poiRequired.has(hash) ? 'poi_required'
      : !input.approved.has(hash) ? 'pending'
      : input.decisions ? 'approved'
      : 'unknown';
    worst = Math.min(worst, SEVERITY.indexOf(verdict));
  }
  return SEVERITY[worst];
}

export type BlockedLinkApproval = Exclude<LinkApproval, 'approved'>;

export function isBlockedApproval(value: LinkApprovalCheck | null | undefined): value is BlockedLinkApproval {
  return value === 'pending' || value === 'poi_required' || value === 'rejected';
}

export const LINK_APPROVAL_COPY: Record<BlockedLinkApproval, {
  status: string;
  title: string;
  body: string;
  button: string;
  refusal: string;
}> = {
  pending: {
    status: 'Waiting for approval',
    title: 'Waiting for approval',
    body: "The sender's deposit is still being reviewed. This page updates once it's approved, and you can claim it then. Keep this link until then.",
    button: 'Waiting for approval',
    refusal: "This payment is still waiting for approval. Nothing was sent. Try again once it's approved.",
  },
  poi_required: {
    status: 'Waiting for approval',
    title: 'Waiting for approval',
    body: "The sender's deposit needs extra review before it can be approved. This page updates once it's approved, and you can claim it then. Keep this link until then.",
    button: 'Waiting for approval',
    refusal: "This payment is still waiting for approval. Nothing was sent. Try again once it's approved.",
  },
  rejected: {
    status: 'Declined',
    title: 'This payment was declined',
    body: "The sender's deposit was not approved, so it can't be claimed. Contact the sender about it.",
    button: "Can't be claimed",
    refusal: "This payment was not approved, so it can't be claimed. Nothing was sent.",
  },
};

/**
 * A declined link can't be claimed, but its owner can still exit it. The exit
 * is the pool's own escape hatch: the chain only accepts it from the note's
 * owner address and pays that address (PoolVault.ragequit checks
 * msg.sender == ownerAddress), so it is offered only to the owner's wallet.
 * An account-key session has no wallet to send it, and the receipt's chain
 * must be the session's, because the exit acts on the session's notes.
 */
export function canExitDeclinedLink(input: {
  approval: LinkApprovalCheck | null | undefined;
  ownerMatches: boolean;
  keysReady: boolean;
  identityMode: string | null | undefined;
  chainMismatch: boolean;
}): boolean {
  return input.approval === 'rejected'
    && input.ownerMatches
    && input.keysReady
    && input.identityMode === 'wallet'
    && !input.chainMismatch;
}

/**
 * Indexes of the link notes whose OWN label is declined. A link's verdict is
 * the worst of its notes, so a declined link can still hold approved notes:
 * those stay claimable and must never be the one an exit acts on.
 */
export function rejectedNoteIndexes(input: {
  labelHashes: readonly string[];
  decisions: LabelDecisionSets | null;
}): number[] {
  if (!input.decisions) return [];
  const out: number[] = [];
  input.labelHashes.forEach((raw, index) => {
    if (input.decisions!.rejected.has(raw.toLowerCase())) out.push(index);
  });
  return out;
}

/**
 * The label the exit should act on: the first declined link note this device
 * does not already hold as exited or spent. `null` when there is none, and then
 * no exit is offered.
 */
export function declinedExitLabel(input: {
  labels: readonly string[];
  rejectedIndexes: readonly number[];
  finishedLabels: ReadonlySet<string>;
}): string | null {
  for (const index of input.rejectedIndexes) {
    const label = input.labels[index];
    if (label !== undefined && !input.finishedLabels.has(label.toLowerCase())) return label;
  }
  return null;
}

export const DECLINED_LINK_EXIT_COPY = {
  body: 'You can exit it back to your own address. Exits are public.',
  button: 'Exit',
  preparing: 'Preparing exit…',
} as const;

/** Thrown by the claim before anything is signed, quoted or proved. */
export class LinkNotApprovedError extends Error {
  readonly approval: BlockedLinkApproval;
  constructor(approval: BlockedLinkApproval) {
    super(LINK_APPROVAL_COPY[approval].refusal);
    this.name = 'LinkNotApprovedError';
    this.approval = approval;
  }
}
