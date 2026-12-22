/**
 * "I am shielding for someone else": the one signal the connect flow needs to
 * leave such a user alone.
 *
 * Connecting a wallet normally asks for the sign-in signature straight away
 * (DEV-522, services/auto-sign-after-connect.ts) and lands a funded wallet on
 * its balances (components/connect-balance-landing.tsx). A shield for another
 * address needs neither (services/payer-deposit.ts), and with both in the way
 * nobody could reach it without refusing a signature first.
 *
 * The hub states the intent while its Shield card has the recipient field open
 * for a deposit that needs no sign-in. The sign-in dialog uses the opener to
 * offer the way there. Module state, no storage and no network.
 */

let intent = false;

export function setShieldForIntent(on: boolean): void {
  intent = on;
}

export function hasShieldForIntent(): boolean {
  return intent;
}

/** Only what stays on the no-sign-in path counts: see canShieldWithoutSignIn. */
export function statesShieldForIntent(c: {
  onShieldTab: boolean;
  recipientOpen: boolean;
  /** Checked while typing. An unregistered recipient still needs the sign-in. */
  recipientUnregistered: boolean;
  /** Another pay token or network: those flows are built on the sign-in. */
  converts: boolean;
  nonEvmChain: boolean;
}): boolean {
  return c.onShieldTab && c.recipientOpen && !c.recipientUnregistered && !c.converts && !c.nonEvmChain;
}

let opener: (() => void) | null = null;

/** The mounted hub: show the Shield tab with the recipient field open. */
export function registerShieldForOpener(open: () => void): () => void {
  opener = open;
  return () => { if (opener === open) opener = null; };
}

export function canOpenShieldFor(): boolean {
  return opener !== null;
}

export function openShieldFor(): void {
  opener?.();
}
