import { describe, expect, test } from 'bun:test';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { claimProgressSurface, claimRegistrationNotice, claimRelayedRegistration, knownNativeBalanceWei, claimSetupLegMessage, claimSetupPlan, claimSetupSteps, type ClaimFundingView } from '@/services/claim-setup-steps';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

const GWEI = 1_000_000_000n;
const ETH = 10n ** 18n;
const estimate = (balanceWei: bigint | undefined, gasPriceWei: bigint | null | undefined, relayCanRegister = true): ClaimFundingView =>
  ({ source: 'estimate', balanceWei, gasPriceWei, relayCanRegister });

describe('claim page names the one-time setup', () => {
  test('probed self-funded: steps shown, two confirmations unregistered, one partial', () => {
    expect(claimSetupPlan({ setupState: 'unregistered', funding: { source: 'probed', kind: 'self-funded' } })).toEqual({ kind: 'setup', confirmations: 2 });
    expect(claimSetupPlan({ setupState: 'partial', funding: { source: 'probed', kind: 'self-funded' } })).toEqual({ kind: 'setup', confirmations: 1 });
    expect(claimSetupSteps({ kind: 'setup', confirmations: 2 })?.setup).toContain('up to 2 wallet confirmations');
    expect(claimSetupSteps({ kind: 'setup', confirmations: 1 })?.setup).toContain('1 wallet confirmation,');
  });

  test('probed unfunded is still attempted with wallet transactions, so it warns', () => {
    expect(claimSetupPlan({ setupState: 'unregistered', funding: { source: 'probed', kind: 'unfunded' } })).toEqual({ kind: 'setup', confirmations: 2 });
  });

  test('probed relayer-funded, or setup already done: no setup step', () => {
    expect(claimSetupPlan({ setupState: 'unregistered', funding: { source: 'probed', kind: 'relayed' } })).toEqual({ kind: 'none' });
    expect(claimSetupPlan({ setupState: 'complete', funding: { source: 'probed', kind: 'self-funded' } })).toEqual({ kind: 'none' });
    expect(claimSetupPlan({ setupState: 'complete', funding: estimate(undefined, null) })).toEqual({ kind: 'none' });
    expect(claimSetupSteps({ kind: 'none' })).toBeNull();
  });

  test('balance not loaded: hedged, never none', () => {
    expect(claimSetupPlan({ setupState: 'unregistered', funding: estimate(undefined, 10n * GWEI) })).toEqual({ kind: 'maybe' });
    expect(claimSetupPlan({ setupState: 'unknown', funding: estimate(undefined, null) })).toEqual({ kind: 'maybe' });
  });

  test('unknown gas price with a nonzero balance: the claim keeps the wallet paying, so not none', () => {
    // decideRegistrationPath: 'unknown-gas-price' stays on the self-funded path.
    expect(claimSetupPlan({ setupState: 'unknown', funding: estimate(ETH, null) })).toEqual({ kind: 'maybe' });
    expect(claimSetupPlan({ setupState: 'unknown', funding: estimate(ETH, undefined) })).toEqual({ kind: 'maybe' });
    expect(claimSetupPlan({ setupState: 'unregistered', funding: estimate(ETH, null) })).toEqual({ kind: 'setup', confirmations: 2 });
  });

  test('estimate: a funded wallet pays its setup, an empty one on a carrying relay does not', () => {
    expect(claimSetupPlan({ setupState: 'unregistered', funding: estimate(ETH, 10n * GWEI) })).toEqual({ kind: 'setup', confirmations: 2 });
    expect(claimSetupPlan({ setupState: 'unregistered', funding: estimate(0n, 10n * GWEI) })).toEqual({ kind: 'none' });
    expect(claimSetupPlan({ setupState: 'unregistered', funding: estimate(1n, 10n * GWEI) })).toEqual({ kind: 'none' });
  });

  test('estimate: a relay that cannot register the wallet leaves the setup on the wallet', () => {
    expect(claimSetupPlan({ setupState: 'unregistered', funding: estimate(0n, 10n * GWEI, false) })).toEqual({ kind: 'setup', confirmations: 2 });
  });

  test('an unread setup state still warns, hedged', () => {
    expect(claimSetupPlan({ setupState: 'unknown', funding: estimate(ETH, 10n * GWEI) })).toEqual({ kind: 'maybe' });
    expect(claimSetupSteps({ kind: 'maybe' })?.setup).toContain('up to 2 wallet confirmations');
  });

  test('the claim step says it is relayed, with no wallet transaction', () => {
    expect(claimSetupSteps({ kind: 'setup', confirmations: 2 })?.claim).toContain('no wallet transaction');
  });

  test('each setup prompt says it is the setup, not the claim', () => {
    expect(claimSetupLegMessage(1, 2, 'confirm')).toBe('One-time setup 1 of 2: confirm in your wallet. This is not the claim yet.');
    expect(claimSetupLegMessage(2, 2, 'confirming')).toBe('One-time setup 2 of 2: waiting for the network.');
    expect(claimSetupLegMessage(1, 1, 'confirm').startsWith('One-time setup: confirm')).toBe(true);
  });

  test('copy has no em dashes and no share symbols', () => {
    const all = [
      ...Object.values(claimSetupSteps({ kind: 'setup', confirmations: 2 })!),
      ...Object.values(claimSetupSteps({ kind: 'maybe' })!),
      claimSetupLegMessage(1, 2, 'confirm'),
      claimSetupLegMessage(1, 2, 'confirming'),
    ].join(' ');
    expect(all).not.toContain('—');
    expect(all).not.toMatch(/\bpp(ETH|USDC|USDT)\b/);
  });
});

describe('the setup comes before the claim progress (review, 0xmatthewb)', () => {
  test('setup shows its own line, the staged progress only once the claim itself runs', () => {
    expect(claimProgressSurface({ anchoring: true, claimPhase: 'setup' })).toBe('setup-line');
    expect(claimProgressSurface({ anchoring: true, claimPhase: 'claim' })).toBe('progress');
    expect(claimProgressSurface({ anchoring: false, claimPhase: 'setup' })).toBe('none');
  });

  test('the claim enters setup before the registration, and leaves it before proving', () => {
    const src = read('hooks/use-note-import.ts');
    const claimStart = src.indexOf('const importOnChain = useCallback(');
    const enter = src.indexOf("setClaimPhase('setup')", claimStart);
    const register = src.indexOf('await sendRegistrationLegs(registration', claimStart);
    const leave = src.indexOf("setClaimPhase('claim')", register);
    const prove = src.indexOf('setStatusMessage(healedNotes.length > 1 ? `Generating proof', claimStart);
    expect(claimStart).toBeGreaterThan(-1);
    expect(enter).toBeGreaterThan(claimStart);
    expect(register).toBeGreaterThan(enter);
    expect(leave).toBeGreaterThan(register);
    expect(prove).toBeGreaterThan(leave);
  });

  test('both claim surfaces gate the progress on claimProgressSurface', () => {
    for (const rel of ['app/import-note/[encoded].tsx', 'components/import-note-modal-provider.tsx']) {
      const src = read(rel);
      expect(src).toContain("claimProgressSurface({ anchoring: status === 'anchoring', claimPhase }) === 'progress' ? (");
      expect(src).not.toMatch(/\{status === 'anchoring' \? \(\s*<FlowProgress/);
    }
  });
});

describe('fresh-wallet claim says the relayer registers it (QA, Ameen 2026-12-17)', () => {
  const relayedRegister: ClaimFundingView = { source: 'probed', kind: 'relayed', mode: 'register-and-withdraw' };

  test('probed: only a register-and-withdraw claim registers the wallet', () => {
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: relayedRegister })).toBe('yes');
    expect(claimRelayedRegistration({ setupState: 'unknown', funding: relayedRegister })).toBe('yes');
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: { source: 'probed', kind: 'relayed', mode: 'withdraw' } })).toBe('no');
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: { source: 'probed', kind: 'self-funded' } })).toBe('no');
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: { source: 'probed', kind: 'unfunded' } })).toBe('no');
  });

  test('an auth policy already on chain means no registration leg', () => {
    for (const setupState of ['partial', 'complete', 'incompatible'] as const) {
      expect(claimRelayedRegistration({ setupState, funding: relayedRegister })).toBe('no');
      expect(claimRelayedRegistration({ setupState, funding: estimate(0n, 10n * GWEI) })).toBe('no');
    }
  });

  test('estimate: an empty wallet on a carrying relay is registered by the relayer', () => {
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(0n, 10n * GWEI) })).toBe('yes');
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(0n, null) })).toBe('yes');
    expect(claimRelayedRegistration({ setupState: 'unknown', funding: estimate(0n, 10n * GWEI) })).toBe('maybe');
  });

  test('estimate: a funded wallet, a non-carrying relay or an unread gas price keep the wallet paying', () => {
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(ETH, 10n * GWEI) })).toBe('no');
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(0n, 10n * GWEI, false) })).toBe('no');
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(ETH, null) })).toBe('no');
  });

  test('estimate: an unloaded balance is hedged, never yes', () => {
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(undefined, 10n * GWEI) })).toBe('maybe');
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(undefined, 10n * GWEI, false) })).toBe('no');
  });

  test('the notice names the cost, the public registration and the leftover gas', () => {
    const notice = claimRegistrationNotice({ registration: 'yes', ownerLabel: '0x1234…abcd', nativeSymbol: 'ETH', gasTopUp: true });
    expect(notice.title).toBe('Claiming also registers this wallet');
    expect(notice.lines).toEqual([
      'This wallet has no gas, so a small part of this payment pays a relayer to register it on chain.',
      'The registration is a public transaction. Anyone can see that 0x1234…abcd registered with Privacy Pools.',
      'Your wallet may also receive a little ETH for gas, plus a small part of the payment. The last setup step spends some of that ETH. The rest stays in your wallet.',
    ]);
  });

  test('no top-up on this chain: no leftover line; native symbol follows the chain', () => {
    expect(claimRegistrationNotice({ registration: 'yes', ownerLabel: 'x', nativeSymbol: 'ETH', gasTopUp: false }).lines).toHaveLength(2);
    expect(claimRegistrationNotice({ registration: 'yes', ownerLabel: 'x', nativeSymbol: 'BNB', gasTopUp: true }).lines[2]).toContain('a little BNB for gas');
  });

  test('hedged copy says "if"', () => {
    const notice = claimRegistrationNotice({ registration: 'maybe', ownerLabel: 'x', nativeSymbol: 'ETH', gasTopUp: true });
    expect(notice.title).toBe('Claiming may also register this wallet');
    expect(notice.lines[0].startsWith('If this wallet has no gas,')).toBe(true);
  });

  test('copy rules: no em dashes, no semicolons, no share symbols, no leak words', () => {
    const all = (['yes', 'maybe'] as const).flatMap((registration) => {
      const n = claimRegistrationNotice({ registration, ownerLabel: 'x', nativeSymbol: 'ETH', gasTopUp: true });
      return [n.title, ...n.lines];
    }).join(' ');
    expect(all).not.toContain('—');
    expect(all).not.toContain(';');
    expect(all).not.toMatch(/\bpp(ETH|USDC|USDT|Asset)\b/i);
    expect(all).not.toMatch(/leak|doxx/i);
  });

  test('both claim surfaces show the notice, fed by the hook', () => {
    for (const rel of ['app/import-note/[encoded].tsx', 'components/import-note-modal-provider.tsx']) {
      const src = read(rel);
      expect(src).toContain('<ClaimRegistrationNotice ');
      expect(src).toContain('relayTopsUpGas={relayTopsUpGas}');
    }
    expect(read('hooks/use-note-import.ts')).toContain('const relayTopsUpGas = registrationTopUpEnabled(chainId, process.env.EXPO_PUBLIC_REGISTRATION_TOP_UP_CHAINS);');
  });
});

describe('native balance before Claim comes only from the app holdings read (PR #177 review)', () => {
  const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
  const native = (balance: bigint) => [{ address: NATIVE.toLowerCase(), balance }];

  test('a loaded read with no native entry is a zero balance (the read leaves zero out)', () => {
    expect(knownNativeBalanceWei([], NATIVE, true)).toBe(0n);
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(knownNativeBalanceWei([], NATIVE, true), 10n * GWEI) })).toBe('yes');
  });

  test('a read that does not cover the chain, or has not answered, stays unknown (hedged)', () => {
    expect(knownNativeBalanceWei([], NATIVE, false)).toBeUndefined();
    expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(knownNativeBalanceWei([], NATIVE, false), 10n * GWEI) })).toBe('maybe');
  });

  test('a known funded balance shows no notice, with or without a gas price', () => {
    expect(knownNativeBalanceWei(native(ETH), NATIVE, true)).toBe(ETH);
    expect(knownNativeBalanceWei(native(ETH), NATIVE, false)).toBe(ETH);
    for (const gas of [10n * GWEI, null]) {
      expect(claimRelayedRegistration({ setupState: 'unregistered', funding: estimate(knownNativeBalanceWei(native(ETH), NATIVE, true), gas) })).toBe('no');
      expect(claimRelayedRegistration({ setupState: 'unknown', funding: estimate(knownNativeBalanceWei(native(ETH), NATIVE, true), gas) })).toBe('no');
    }
  });

  test('both the notice and the claim page read the balance through the loaded-aware helper', () => {
    for (const rel of ['components/claim-registration-notice.tsx', 'app/import-note/[encoded].tsx']) {
      expect(read(rel)).toContain('knownNativeBalanceWei(walletTokensOn(');
    }
    // No probe on page load: the claim's balance read stays on press.
    for (const rel of ['app/import-note/[encoded].tsx', 'components/import-note-modal-provider.tsx', 'components/claim-registration-notice.tsx']) {
      expect(read(rel)).not.toContain('probeClaimFunding');
    }
  });
});

describe('claim funding belongs to one wallet, network and import', () => {
  test('a previous self-funded claim cannot hide the next registration disclosure', async () => {
    const { currentClaimFunding } = await import('../claim-setup-steps');
    const saved = { owner: '0xABC', chainId: 1, funding: { kind: 'self-funded' as const } };
    expect(currentClaimFunding(saved, '0xabc', 1)).toBe(saved.funding);
    expect(currentClaimFunding(saved, '0xdef', 1)).toBeNull();
    expect(currentClaimFunding(saved, '0xabc', 56)).toBeNull();
    expect(currentClaimFunding(saved, undefined, 1)).toBeNull();
    expect(currentClaimFunding(null, '0xabc', 1)).toBeNull();
  });

  test('reset retires both the answer and probe, and a late claim cannot restore them', () => {
    const src = read('hooks/use-note-import.ts');
    const reset = src.slice(src.indexOf('const reset = useCallback'), src.indexOf('const resolveCreatedAtBlocks'));
    expect(reset).toContain('setFundingRecord(null)');
    expect(reset).toContain('probedFundingRef.current = null');
    expect(src).toContain('if (live()) setFundingRecord({ owner, chainId, funding })');
  });
});
