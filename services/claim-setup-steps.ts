import { decideRegistrationPath } from '@/services/cold-start-claim';
import type { ReceiveSetupState } from '@/services/receive-setup';

/**
 * Whether a claim starts with the wallet's one-time setup, and how many wallet
 * transactions that is.
 *
 * A user read "A relayer submits this for you", pressed Claim, got two wallet
 * prompts for on-chain transactions and took them for the claim. They were the
 * one-time registration (auth policy, then viewing key) that a wallet pays for
 * itself before the relayed claim. The page has to say so before and while
 * those prompts show.
 *
 * Only the relayer-carried claim sends no wallet transaction. 'none' is
 * therefore said only when the setup is known done, or the relayer is known to
 * pay; anything unknown is 'maybe' (the hedged copy), never 'none'.
 */
export type ClaimSetupPlan =
  | { kind: 'none' }
  | { kind: 'setup'; confirmations: 1 | 2 }
  | { kind: 'maybe' };

/**
 * Who pays, as far as the page knows it.
 *
 * `probed`: the claim's own decision (use-note-import's `claimFunding`, the
 * same `resolveClaimFunding` the claim runs). `estimate`: before that exists,
 * the inputs the claim's decision uses (decideRegistrationPath), read from data
 * the page already holds; `undefined`/`null` means not loaded or failed.
 */
export type ClaimFundingView =
  | { source: 'probed'; kind: 'self-funded' | 'relayed' | 'unfunded'; mode?: 'register-and-withdraw' | 'withdraw' }
  | { source: 'estimate'; balanceWei: bigint | undefined; gasPriceWei: bigint | null | undefined; relayCanRegister: boolean };

/** Only a result for the current wallet and chain can replace the local estimate. */
export function currentClaimFunding<T>(
  record: { owner: string; chainId: number; funding: T } | null,
  owner: string | undefined,
  chainId: number,
): T | null {
  return record && record.chainId === chainId && record.owner.toLowerCase() === owner?.toLowerCase()
    ? record.funding : null;
}

function walletPaysPlan(setupState: ReceiveSetupState): ClaimSetupPlan {
  if (setupState === 'complete') return { kind: 'none' };
  if (setupState === 'unregistered') return { kind: 'setup', confirmations: 2 };
  if (setupState === 'partial') return { kind: 'setup', confirmations: 1 };
  return { kind: 'maybe' };
}

export function claimSetupPlan(args: { setupState: ReceiveSetupState; funding: ClaimFundingView }): ClaimSetupPlan {
  const { setupState, funding } = args;
  if (setupState === 'complete') return { kind: 'none' };
  if (funding.source === 'probed') {
    // Relayed: the relayer registers (a free signature) or the account is
    // already registered. Unfunded is still attempted with wallet transactions.
    return funding.kind === 'relayed' ? { kind: 'none' } : walletPaysPlan(setupState);
  }
  // The claim's own rule (decideRegistrationPath): its 'unknown-gas-price'
  // branch keeps the wallet paying, so an unread gas price is never 'none'.
  // Only a known zero or short balance, on a chain whose relay can register
  // the wallet, hands the claim to the relayer.
  const { balanceWei, gasPriceWei, relayCanRegister } = funding;
  if (balanceWei === undefined) return { kind: 'maybe' };
  if (!relayCanRegister) return walletPaysPlan(setupState);
  const decision = decideRegistrationPath({ supported: true, balanceWei, gasPriceWei: gasPriceWei ?? undefined });
  return decision.path === 'relayed-claim' ? { kind: 'none' } : walletPaysPlan(setupState);
}

/**
 * Whether this claim will have the RELAYER register the wallet, paid out of the
 * payment (`registerAndRelay`, use-note-import's 'register-and-withdraw' mode).
 *
 * That is the fresh-wallet case (QA, Ameen 2026-12-17): the wallet has no gas,
 * so the relayer's fee for the registration comes out of the claimed note, the
 * registration is a public `Keystore.AuthPolicySet` event naming the wallet,
 * and on top-up chains the wallet also receives native gas and a small public
 * payout. People asked where that ETH came from. The page says so first.
 *
 * Same inputs and rule as {@link claimSetupPlan}. 'maybe' when the setup
 * state or the balance is not loaded yet, never 'yes' on a guess.
 */
export function claimRelayedRegistration(args: { setupState: ReceiveSetupState; funding: ClaimFundingView }): 'yes' | 'maybe' | 'no' {
  const { setupState, funding } = args;
  // Auth policy already set ('partial'), or done: the relay carries no registration leg.
  if (setupState !== 'unregistered' && setupState !== 'unknown') return 'no';
  if (funding.source === 'probed') {
    return funding.kind === 'relayed' && funding.mode === 'register-and-withdraw' ? 'yes' : 'no';
  }
  const { balanceWei, gasPriceWei, relayCanRegister } = funding;
  if (!relayCanRegister) return 'no';
  if (balanceWei === undefined) return 'maybe';
  const decision = decideRegistrationPath({ supported: true, balanceWei, gasPriceWei: gasPriceWei ?? undefined });
  if (decision.path !== 'relayed-claim') return 'no';
  return setupState === 'unregistered' ? 'yes' : 'maybe';
}

/**
 * The wallet's native balance from the app's holdings read, or `undefined`
 * when that read does not cover the chain or has not answered yet.
 *
 * The holdings read (components/wallet-tokens-provider.tsx) runs only for
 * chains on a custom RPC, and leaves out a zero native balance. So a missing
 * native entry is 0n only once that read has answered for this chain. Nothing
 * here adds a request: before Claim the claim pages know only what that
 * app-lifetime read already fetched (the claim's own balance read runs on
 * press, and moving it to page load would make opening a link a request).
 */
export function knownNativeBalanceWei(
  tokens: readonly { address: string; balance: bigint }[],
  nativeAddress: string,
  readLoaded: boolean,
): bigint | undefined {
  const native = tokens.find((t) => t.address.toLowerCase() === nativeAddress.toLowerCase());
  if (native) return native.balance;
  return readLoaded ? 0n : undefined;
}

/**
 * The notice shown before Claim when {@link claimRelayedRegistration} is not
 * 'no'. `gasTopUp`: the chain asks the relayer for a native gas top-up
 * (config/cold-start.ts `registrationTopUpEnabled`), so the wallet ends up
 * holding some native currency. The claim drops the top-up when the payment
 * is too small to carry it, hence "may".
 */
export function claimRegistrationNotice(args: {
  registration: 'yes' | 'maybe';
  ownerLabel: string;
  nativeSymbol: string;
  gasTopUp: boolean;
}): { title: string; lines: string[] } {
  const { registration, ownerLabel, nativeSymbol, gasTopUp } = args;
  const lines = [
    registration === 'yes'
      ? 'This wallet has no gas, so a small part of this payment pays a relayer to register it on chain.'
      : 'If this wallet has no gas, a small part of this payment pays a relayer to register it on chain.',
    `The registration is a public transaction. Anyone can see that ${ownerLabel} registered with Privacy Pools.`,
  ];
  if (gasTopUp) {
    lines.push(`Your wallet may also receive a little ${nativeSymbol} for gas, plus a small part of the payment. The last setup step spends some of that ${nativeSymbol}. The rest stays in your wallet.`);
  }
  return {
    title: registration === 'yes' ? 'Claiming also registers this wallet' : 'Claiming may also register this wallet',
    lines,
  };
}

function confirmationsText(n: number): string {
  return n === 1 ? '1 wallet confirmation' : `up to ${n} wallet confirmations`;
}

/** The two steps, shown before Claim is pressed. Null when there is no setup. */
export function claimSetupSteps(plan: ClaimSetupPlan): { setup: string; claim: string } | null {
  if (plan.kind === 'none') return null;
  const setup = plan.kind === 'setup'
    ? `1. One-time setup: ${confirmationsText(plan.confirmations)}, network fees apply.`
    : '1. If your wallet needs setup: up to 2 wallet confirmations, network fees apply.';
  return { setup, claim: '2. Claim: sent by a relayer, no wallet transaction.' };
}

/**
 * What the claim shows while it runs. The setup's status line comes BEFORE the
 * staged progress, never inside it: the setup prompts ("confirm in your
 * wallet") read as the progress bar's Confirm step, and its phase never steps
 * back, so the bar sat on Confirm while proving had not started (review,
 * 0xmatthewb). Switching surfaces also remounts the progress, so the claim's
 * own steps start again from Prepare once the setup is done.
 */
export function claimProgressSurface(args: { anchoring: boolean; claimPhase: 'setup' | 'claim' }): 'setup-line' | 'progress' | 'none' {
  if (!args.anchoring) return 'none';
  return args.claimPhase === 'setup' ? 'setup-line' : 'progress';
}

/** The status line while a setup transaction is out. */
export function claimSetupLegMessage(leg: number, total: number, stage: 'confirm' | 'confirming'): string {
  const which = total > 1 ? ` ${leg} of ${total}` : '';
  return stage === 'confirm'
    ? `One-time setup${which}: confirm in your wallet. This is not the claim yet.`
    : `One-time setup${which}: waiting for the network.`;
}
