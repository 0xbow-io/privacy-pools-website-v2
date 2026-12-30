import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const SOURCE = readFileSync(
  new URL('../../components/home/action-hub.tsx', import.meta.url),
  'utf8',
);

function ctaDisabled(env: {
  previewWallet: boolean;
  viewOnly: boolean;
  a: string;
  walletConnected: boolean;
  walletBalanceLoading: boolean;
  crossPayShield: boolean;
  pageAmount: string;
  amountField: { error: string | null };
  swapOutToken: unknown;
  swapRecipientBlocks?: boolean;
  shieldRecipientInvalid: boolean;
  shieldPricing: boolean;
  shieldDepositsPaused: boolean;
  directVaultDisabled: boolean;
  payerPreparing?: boolean;
}): boolean {
  const match = SOURCE.match(/const ctaDisabled = ([\s\S]*?);\n/);
  if (!match) throw new Error('ctaDisabled is gone or was reshaped: update this guard');
  return new Function(...Object.keys(env), `return (${match[1]});`)(
    ...Object.values(env),
  ) as boolean;
}

const BASE = {
  previewWallet: false,
  viewOnly: false,
  a: 'shield',
  walletConnected: true,
  walletBalanceLoading: false,
  crossPayShield: false,
  pageAmount: '1',
  amountField: { error: null },
  swapOutToken: 'ETH',
  swapRecipientBlocks: false,
  shieldRecipientInvalid: false,
  shieldPricing: false,
  shieldDepositsPaused: false,
  directVaultDisabled: false,
  payerPreparing: false,
};



test('a shield building its payer-only session disables the CTA (no double press)', () => {
  expect(ctaDisabled({ ...BASE, payerPreparing: true })).toBe(true);
  expect(ctaDisabled({ ...BASE, a: 'withdraw', payerPreparing: true })).toBe(false);
});

test('a shield still pricing its conversion disables the CTA', () => {
  expect(ctaDisabled({ ...BASE, shieldPricing: true })).toBe(true);
  expect(ctaDisabled({ ...BASE, a: 'withdraw', shieldPricing: true })).toBe(false);
});



test('entry errors disable only Withdraw and Send', () => {
  for (const a of ['withdraw', 'send']) {
    expect(ctaDisabled({ ...BASE, a, amountField: { error: 'Amount is too small.' } })).toBe(true);
  }
  for (const a of ['shield', 'swap', 'request']) {
    expect(ctaDisabled({ ...BASE, a, amountField: { error: 'Amount is too small.' } })).toBe(false);
  }
});

test('the conditions that already disabled it still do', () => {
  expect(ctaDisabled({ ...BASE, a: 'swap', swapOutToken: null })).toBe(true);
  // DEV-510: an invalid, unservable or unregistered Swap tab recipient.
  expect(ctaDisabled({ ...BASE, a: 'swap', swapRecipientBlocks: true })).toBe(true);
  expect(ctaDisabled({ ...BASE, shieldRecipientInvalid: true })).toBe(true);
});

test('the dead look and the dead behaviour read the SAME value', () => {
  // Both were written out inline and drifted; one symbol now feeds both.
  expect(SOURCE).toContain('disabled={ctaDisabled}');
  expect(SOURCE).toMatch(/<ActionButton[\s\S]*?disabled=\{ctaDisabled\}/);
  const controls = readFileSync(new URL('../../components/ui/action-controls.tsx', import.meta.url), 'utf8');
  expect(controls).toContain('const unavailable = disabled || busy');
  expect(controls).toContain('disabled={unavailable}');
  expect(controls).toContain('actionButtonClass(unavailable, compact)');
  expect(controls).toContain('actionButtonTextClass(unavailable)');
});



test('vault deposits paused disables Shield only, never an exit', () => {
  expect(ctaDisabled({ ...BASE, shieldDepositsPaused: true })).toBe(true);
  expect(ctaDisabled({ ...BASE, directVaultDisabled: true })).toBe(true);
  for (const a of ['withdraw', 'send', 'swap', 'request']) {
    expect(ctaDisabled({ ...BASE, a, shieldDepositsPaused: true })).toBe(false);
    expect(ctaDisabled({ ...BASE, a, directVaultDisabled: true })).toBe(false);
  }
});

test('Shield requires a positive finite amount, while onboarding remains reachable', () => {
  for (const pageAmount of ['', '0', '0.0', '-1', 'NaN', 'Infinity']) {
    expect(ctaDisabled({ ...BASE, pageAmount })).toBe(true);
    expect(ctaDisabled({ ...BASE, walletConnected: false, pageAmount })).toBe(false);
  }
  for (const pageAmount of ['0.1', '1']) expect(ctaDisabled({ ...BASE, pageAmount })).toBe(false);
});

test('a direct Shield waits for the connected wallet balance', () => {
  expect(ctaDisabled({ ...BASE, walletBalanceLoading: true })).toBe(true);
  expect(ctaDisabled({ ...BASE, walletBalanceLoading: true, crossPayShield: true })).toBe(false);
  expect(ctaDisabled({ ...BASE, walletBalanceLoading: true, walletConnected: false })).toBe(false);
  expect(ctaDisabled({ ...BASE, walletBalanceLoading: true, a: 'send' })).toBe(false);
});

test('a view-only account disables every action', () => {
  for (const a of ['shield', 'withdraw', 'send', 'swap', 'request']) expect(ctaDisabled({ ...BASE, a, viewOnly: true })).toBe(true);
});
