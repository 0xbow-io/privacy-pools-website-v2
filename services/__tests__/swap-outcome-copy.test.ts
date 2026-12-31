import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  bridgePhaseOf,
  crossChainSwapSteps,
  isRefundSubstatus,
  ownNoteValue,
  recoveredWhere,
  swapOutcomeTitle,
  swapResultNextStep,
  swapResultOutput,
  swapStayGuidance,
  SWAP_EXECUTING_KEEP_OPEN,
  SWAP_IF_CLOSED,
  SWAP_KEEP_OPEN,
  SWAP_SEND_IF_CLOSED,
} from '../swap-outcome-copy';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');

/**
 * DEV-434: the swap success screen kept "Swap submitted" when nothing was
 * deposited, and described a REFUNDED outcome (back on the SOURCE chain) as a
 * payout on the destination chain.
 */
describe('swapOutcomeTitle', () => {
  test('a pending or delivered swap keeps its own title', () => {
    expect(swapOutcomeTitle(null, 'Ethereum', 'Swap submitted')).toBe('Swap submitted');
    expect(swapOutcomeTitle({ status: 'done' }, 'Ethereum', 'Source transaction confirmed')).toBe('Source transaction confirmed');
  });
  test('a recovered swap says it did not deposit, and a refund names the source chain', () => {
    expect(swapOutcomeTitle({ status: 'recovered' }, 'Ethereum', 'Swap submitted')).toBe("Swap didn't deposit");
    expect(swapOutcomeTitle({ status: 'recovered', refunded: true }, 'Ethereum', 'Swap submitted')).toBe('Swap refunded on Ethereum');
    expect(swapOutcomeTitle({ status: 'failed' }, 'Ethereum', 'Swap submitted')).toBe("Swap didn't complete");
  });
});

describe('recoveredWhere', () => {
  test('the chain that actually received the funds', () => {
    expect(recoveredWhere(true, 'Ethereum', 'BNB Chain')).toBe('the bridge issued a refund on Ethereum');
    expect(recoveredWhere(false, 'Ethereum', 'BNB Chain')).toContain('on BNB Chain');
  });
  test('REFUNDED is the refund substatus, PARTIAL is not', () => {
    expect(isRefundSubstatus('REFUNDED')).toBe(true);
    expect(isRefundSubstatus('refunded')).toBe(true);
    expect(isRefundSubstatus('PARTIAL')).toBe(false);
    expect(isRefundSubstatus(undefined)).toBe(false);
  });
});

describe('the swap modal uses them', () => {
  const src = readFileSync(join(ROOT, 'components/swap-modal-provider.tsx'), 'utf8');
  test('both success screens title by outcome, and the poller records a refund', () => {
    expect(src.match(/swapOutcomeTitle\(delivery,/g)?.length).toBe(2);
    expect(src).toContain("refunded: isRefundSubstatus(status.substatus)");
    expect(src).not.toContain('font-pp-sans-bold">Swap submitted</Text>');
    // #155 review: the source chain is the one the tx was SENT on, not the live selection.
    expect(src).toContain('const sourceChainName = getChainConfig(txChainId ?? chainId)');
    expect(src.match(/swapOutcomeTitle\(delivery, sourceChainName,/g)?.length).toBe(2);
  });
});

describe('bridgePhaseOf', () => {
  test('reads the leg from a status the poller already has', () => {
    expect(bridgePhaseOf(null)).toBeNull();
    expect(bridgePhaseOf({ status: 'NOT_FOUND' })).toBe('waiting');
    expect(bridgePhaseOf({ status: 'PENDING' })).toBe('bridging');
    expect(bridgePhaseOf({ status: 'PENDING', substatus: 'WAIT_SOURCE_CONFIRMATIONS' })).toBe('bridging');
    expect(bridgePhaseOf({ status: 'PENDING', substatus: 'WAIT_DESTINATION_TRANSACTION' })).toBe('destination');
    expect(bridgePhaseOf({ status: 'DONE', substatus: 'COMPLETED' })).toBeNull();
  });
});

describe('crossChainSwapSteps', () => {
  const steps = (delivery: Parameters<typeof crossChainSwapSteps>[0]['delivery'], phase: Parameters<typeof crossChainSwapSteps>[0]['phase'] = null) =>
    crossChainSwapSteps({ delivery, phase, sourceName: 'OP Mainnet', destinationName: 'Base' }).map((s) => `${s.key}:${s.state}`);

  test('the source leg is done, the bridge runs, then the deposit', () => {
    expect(steps({ status: 'pending' })).toEqual(['sent:done', 'bridge:active', 'deposit:todo']);
    expect(steps({ status: 'pending' }, 'waiting')).toEqual(['sent:done', 'bridge:active', 'deposit:todo']);
    expect(steps({ status: 'pending' }, 'destination')).toEqual(['sent:done', 'bridge:done', 'deposit:active']);
    expect(steps({ status: 'done' })).toEqual(['sent:done', 'bridge:done', 'deposit:done']);
  });
  test('a fallback payout crossed the bridge, a refund did not, neither deposited', () => {
    expect(steps({ status: 'recovered' })).toEqual(['sent:done', 'bridge:done', 'deposit:failed']);
    expect(steps({ status: 'recovered', refunded: true })).toEqual(['sent:done', 'bridge:failed', 'deposit:failed']);
  });
  test('a failure marks the leg it was on', () => {
    expect(steps({ status: 'failed' }, 'bridging')).toEqual(['sent:done', 'bridge:failed', 'deposit:todo']);
    expect(steps({ status: 'failed' }, 'destination')).toEqual(['sent:done', 'bridge:done', 'deposit:failed']);
  });
  test('labels name both chains', () => {
    expect(crossChainSwapSteps({ delivery: { status: 'pending' }, phase: null, sourceName: 'OP Mainnet', destinationName: 'Base' }).map((s) => s.label))
      .toEqual(['Sent on OP Mainnet', 'Bridge to Base', 'Deposit on Base']);
  });
});

describe('swapResultOutput', () => {
  test('estimated until settled and held, then the note value', () => {
    expect(swapResultOutput({ estimateWei: 100n, noteWei: 98n, delivery: { status: 'pending' } })).toEqual({ wei: 100n, estimated: true });
    expect(swapResultOutput({ estimateWei: 100n, noteWei: 98n, delivery: { status: 'done' } })).toEqual({ wei: 98n, estimated: false });
    expect(swapResultOutput({ estimateWei: 100n, noteWei: 98n, delivery: null })).toEqual({ wei: 98n, estimated: false });
  });
  test('a settled swap without a held note (a send) stays an estimate', () => {
    expect(swapResultOutput({ estimateWei: 100n, noteWei: null, delivery: null })).toEqual({ wei: 100n, estimated: true });
    expect(swapResultOutput({ estimateWei: 100n, noteWei: null, delivery: { status: 'done' } })).toEqual({ wei: 100n, estimated: true });
  });
  test('nothing arrived as a note when the far leg did not deposit', () => {
    expect(swapResultOutput({ estimateWei: 100n, noteWei: 98n, delivery: { status: 'recovered' } })).toBeNull();
    expect(swapResultOutput({ estimateWei: 100n, noteWei: 98n, delivery: { status: 'failed' } })).toBeNull();
  });
});

describe('ownNoteValue', () => {
  test('only an owned note with a value', () => {
    expect(ownNoteValue({ isOwned: true, value: '0x64' })).toBe(100n);
    expect(ownNoteValue({ isOwned: true, value: '100' })).toBe(100n);
    expect(ownNoteValue({ isOwned: false, value: '0x64' })).toBeNull();
    expect(ownNoteValue({ isOwned: true })).toBeNull();
    expect(ownNoteValue({ isOwned: true, value: '0x0' })).toBeNull();
    expect(ownNoteValue({ isOwned: true, value: 'nope' })).toBeNull();
    expect(ownNoteValue(undefined)).toBeNull();
  });
});

describe('swap result guidance', () => {
  test('only while the far leg is pending', () => {
    expect(swapStayGuidance({ status: 'pending' })).toBe(`${SWAP_KEEP_OPEN} ${SWAP_IF_CLOSED}`);
    expect(swapStayGuidance({ status: 'pending' }, true)).toBe(`${SWAP_KEEP_OPEN} ${SWAP_SEND_IF_CLOSED}`);
    expect(swapStayGuidance(null)).toBeNull();
    expect(swapStayGuidance({ status: 'done' })).toBeNull();
    expect(swapStayGuidance({ status: 'failed' })).toBeNull();
  });
  test('pending delivery never promises a note or spendability', () => {
    for (const recipient of ['self', 'registered', 'blind'] as const) {
      expect(swapResultNextStep({ crossChain: true, recipient, delivery: { status: 'pending' } })).toBeNull();
    }
  });
  test('only a registered recipient can discover the completed note without a link', () => {
    expect(swapResultNextStep({ crossChain: false, recipient: 'self', delivery: null })).toBe('You can spend it after pool approval.');
    for (const delivery of [null, { status: 'done' }] as const) {
      const result = { crossChain: !!delivery, delivery };
      expect(swapResultNextStep({ ...result, recipient: 'registered' })).toBe(
        'The recipient will see the note after their next sync and can spend it once approved. No claim link is needed.',
      );
      expect(swapResultNextStep({ ...result, recipient: 'blind' })).toBe('They can spend it after pool approval.');
    }
  });
  test('copy rules: no em dashes, no semicolons', () => {
    const copy = [SWAP_KEEP_OPEN, SWAP_IF_CLOSED, SWAP_SEND_IF_CLOSED, SWAP_EXECUTING_KEEP_OPEN,
      swapResultNextStep({ crossChain: true, recipient: 'self', delivery: { status: 'done' } }) ?? '',
      ...crossChainSwapSteps({ delivery: { status: 'pending' }, phase: null, sourceName: 'A', destinationName: 'B' }).map((s) => s.label)];
    for (const line of copy) {
      expect(line).not.toContain('—');
      expect(line).not.toContain(';');
      expect(line.toLowerCase()).not.toContain('ppasset');
    }
  });
});

describe('the swap result screen', () => {
  const src = readFileSync(join(ROOT, 'components/swap-modal-provider.tsx'), 'utf8');
  test('shows input and output, the leg list and the guidance', () => {
    expect(src.match(/<SwapResultSummary/g)?.length).toBe(2);
    expect(src).toContain('<FlowSteps');
    expect(src).toContain('swapStayGuidance(delivery, reshieldForOther)');
    expect(src).toContain('{SWAP_EXECUTING_KEEP_OPEN}');
  });
  test('the leg list reads the existing poller, it does not poll', () => {
    expect(src.match(/getSwapStatus\(/g)?.length).toBe(1);
    expect(src).toContain('setBridgePhase(bridgePhaseOf(status));');
  });
});

test('a stopped delivery tracker never promises live updates', async () => {
  const { swapTrackingNotice } = await import('../swap-outcome-copy');
  const pending = { status: 'pending' as const };
  expect(swapTrackingNotice(pending, true, false)).toBeNull();
  expect(swapTrackingNotice(pending, false, false)).toContain('paused');
  expect(swapTrackingNotice(pending, true, true)).toContain('stopped');
  expect(swapTrackingNotice({ status: 'done' }, false, true)).toBeNull();
  expect(swapTrackingNotice(null, false, false)).toBeNull();
});
