import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { shouldReleaseInlineSendAmount, swapSendEstimateFigure } from '../send-estimate-display';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const HUB = readFileSync(join(ROOT, 'components/home/action-hub.tsx'), 'utf8');
const SEND = readFileSync(join(ROOT, 'components/transfer-modal-provider.tsx'), 'utf8');

describe('swap-send estimate figure', () => {
  test('no amount shows 0, never the last quote', () => {
    expect(swapSendEstimateFigure({ amountWei: 0n, status: 'ok', text: '111.01 USDC' })).toBe('0');
    expect(swapSendEstimateFigure({ amountWei: 0n, status: 'loading', text: null })).toBe('0');
  });

  test('a pending or replaced quote shows no figure from the old one', () => {
    expect(swapSendEstimateFigure({ amountWei: 1n, status: 'loading', text: '111.01 USDC' })).toBe('…');
    expect(swapSendEstimateFigure({ amountWei: 1n, status: 'idle', text: '111.01 USDC' })).toBeNull();
    expect(swapSendEstimateFigure({ amountWei: 1n, status: 'none', text: null })).toBe('Unavailable');
  });

  test('a finished quote for the current amount is shown', () => {
    expect(swapSendEstimateFigure({ amountWei: 10n, status: 'ok', text: '~111.01 USDC' })).toBe('~111.01 USDC');
  });

  test('the Send card uses it', () => {
    expect(SEND).toContain('swapSendEstimateFigure({ amountWei: enteredAmountWei, status: swapSendPreview.status, text: swapSendPreviewText })');
  });
});

describe('hub clear reaches the inline Send form', () => {
  const base = { previousHubAmount: '0.037', hubAmount: '', formAmount: '0.037', formEditing: true };

  test('an emptied hub field releases the form amount', () => {
    expect(shouldReleaseInlineSendAmount(base)).toBe(true);
  });

  test('nothing to release', () => {
    expect(shouldReleaseInlineSendAmount({ ...base, formAmount: '' })).toBe(false);
    expect(shouldReleaseInlineSendAmount({ ...base, formEditing: false })).toBe(false);
  });

  test('only a clear is handed down, never a new figure', () => {
    expect(shouldReleaseInlineSendAmount({ ...base, hubAmount: '0.5' })).toBe(false);
  });

  test('an already empty hub does not erase a figure the form was opened with', () => {
    // A deep link or payment link opens the form with an amount the hub adopts.
    expect(shouldReleaseInlineSendAmount({ ...base, previousHubAmount: '' })).toBe(false);
  });

  test('the hub wires it for the focused hub only', () => {
    const start = HUB.indexOf('const previousHubSendAmountRef');
    expect(start).toBeGreaterThan(-1);
    const effect = HUB.slice(start, start + 700);
    expect(effect).toContain('if (!isFocused) return;');
    expect(effect).toContain('shouldReleaseInlineSendAmount(');
    expect(effect).toContain("pushTransferAmount('');");
  });
});
