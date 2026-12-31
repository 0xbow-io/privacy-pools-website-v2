// Where a move from v1 stands, as one step list. PURE: no react-native imports.

export type MoveStepKey = 'sign-in' | 'review' | 'prove' | 'send' | 'arrive' | 'shield' | 'approval' | 'done';
/** 'yours' waits for the user, 'active' runs on its own. */
export type MoveStepState = 'done' | 'yours' | 'active' | 'todo' | 'failed';
export type MoveStep = { key: MoveStepKey; label: string; state: MoveStepState };

export type MoveStage = 'waiting' | 'expired' | 'landed' | 'shielded' | 'approved';
export type MoveProgress = {
  phase: 'phrase' | 'opening' | 'list' | 'quoting' | 'review' | 'moving';
  /** Set once the withdrawal is on its way to the relayer. */
  sending: boolean;
  /** One for each move already sent. */
  stages: readonly MoveStage[];
  /** Everything on the page goes straight into this app, so nothing reaches a wallet on the way. */
  direct?: boolean;
  /** The user's own wallet still has to confirm. */
  wallet?: boolean;
};

const STEPS: readonly { key: MoveStepKey; label: string }[] = [
  { key: 'sign-in', label: 'Sign in to v1' },
  { key: 'review', label: 'Review' },
  { key: 'prove', label: 'Prove' },
  { key: 'send', label: 'Withdrawal sent' },
  { key: 'arrive', label: 'Funds in the wallet' },
  { key: 'shield', label: 'Shield' },
  { key: 'approval', label: 'Waiting for approval' },
  { key: 'done', label: 'Done' },
];

/** A one-transaction move: out of v1 and into this app at once. */
const DIRECT_STEPS = STEPS.filter(({ key }) => key !== 'arrive' && key !== 'shield')
  .map((step) => (step.key === 'send' ? { ...step, label: 'Migrate in one step' } : step));

const KEEP_OPEN = 'Nothing to do. Keep this tab open.';

const IN_WALLET = 'Your turn. Confirm in your wallet.';

function focus({ phase, sending, stages, direct, wallet }: MoveProgress): { key: MoveStepKey; state: MoveStepState; detail: string } {
  if (phase === 'moving' && sending && wallet) return { key: 'send', state: 'yours', detail: IN_WALLET };
  if (phase === 'moving') return { key: sending ? 'send' : 'prove', state: 'active', detail: KEEP_OPEN };
  // Money that is out of v1 and not in here comes before anything else on the page.
  if (stages.includes('landed')) return { key: 'shield', state: 'yours', detail: 'Your turn. Shield it above.' };
  if (direct && stages.includes('expired')) return { key: 'send', state: 'failed', detail: 'The migration did not go through. Try again below.' };
  if (direct && stages.includes('waiting')) {
    return wallet ? { key: 'send', state: 'yours', detail: IN_WALLET }
      : { key: 'send', state: 'active', detail: 'Nothing to do. It is on its way to your shielded balance.' };
  }
  if (stages.includes('expired')) return { key: 'arrive', state: 'failed', detail: 'The withdrawal did not go through. Try again below.' };
  if (stages.includes('waiting')) return { key: 'arrive', state: 'active', detail: 'Nothing to do. You can close this tab and come back.' };
  if (phase === 'quoting') return { key: 'review', state: 'active', detail: 'Getting the fee.' };
  if (phase === 'review') return { key: 'review', state: 'yours', detail: 'Check the amounts and confirm.' };
  if (stages.includes('shielded')) return { key: 'approval', state: 'active', detail: 'Nothing to do. It can be spent privately once approved.' };
  if (stages.includes('approved')) return { key: 'done', state: 'done', detail: '' };
  if (phase === 'list') return { key: 'review', state: 'yours', detail: 'Pick the deposits and where they go.' };
  if (phase === 'opening') return { key: 'sign-in', state: 'active', detail: 'Nothing to do. Reading your v1 deposits.' };
  return { key: 'sign-in', state: 'yours', detail: 'Use the wallet or phrase you used on v1.' };
}

export function moveSteps(progress: MoveProgress): { steps: MoveStep[]; detail: string } {
  const at = focus(progress);
  const all = progress.direct ? DIRECT_STEPS : STEPS;
  const index = all.findIndex((step) => step.key === at.key);
  return {
    detail: at.detail,
    steps: all.map((step, i) => ({ ...step, state: i < index ? 'done' : i === index ? at.state : 'todo' })),
  };
}
