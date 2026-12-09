import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  fiatEntryAvailable,
  formatUsdLabel,
  sanitizeUsdInput,
  shieldDestinationLabel,
  tokenToUsdText,
  usdChipLabel,
  usdToTokenAmount,
} from '../hub-fiat-entry';

describe('fiatEntryAvailable', () => {
  test('priced assets offer dollar entry, including stablecoins trading away from a dollar', () => {
    for (const priceUsd of [3000, 1, 0.992]) {
      expect(fiatEntryAvailable({ priceUsd, isSui: false })).toBe(true);
    }
  });

  test('no price, no dollars: a missing or zero price hides the line', () => {
    expect(fiatEntryAvailable({ priceUsd: 0, isSui: false })).toBe(false);
    expect(fiatEntryAvailable({ priceUsd: NaN, isSui: false })).toBe(false);
  });

  test('the Sui card keeps its own layout', () => {
    expect(fiatEntryAvailable({ priceUsd: 2, isSui: true })).toBe(false);
  });
});

describe('usdToTokenAmount', () => {
  test('divides at the price and trims trailing zeros', () => {
    expect(usdToTokenAmount('15', 3000, 18)).toBe('0.005');
    expect(usdToTokenAmount('3000', 3000, 18)).toBe('1');
    expect(usdToTokenAmount('1', 3000, 18)).toBe('0.00033333');
  });

  test('never exceeds the token decimals', () => {
    expect(usdToTokenAmount('1', 3, 2)).toBe('0.33');
    expect(usdToTokenAmount('1', 3, 0)).toBe('0');
  });

  test('dollar conversion never exceeds the typed budget', () => {
    // Rounding up could spend more than the entered budget.
    for (const price of [4123.77, 3456.78, 1234.56, 105432.19, 2999.99, 2850.41, 4000, 2630.5, 1799.33]) {
      const token = parseFloat(usdToTokenAmount('100', price, 18));
      expect(token * price).toBeLessThanOrEqual(100);
    }
  });

  test('empty, zero or unpriced input clears the amount', () => {
    expect(usdToTokenAmount('', 3000, 18)).toBe('');
    expect(usdToTokenAmount('0', 3000, 18)).toBe('');
    expect(usdToTokenAmount('.', 3000, 18)).toBe('');
    expect(usdToTokenAmount('15', 0, 18)).toBe('');
  });
});

describe('tokenToUsdText', () => {
  test('multiplies at the price, in cents', () => {
    expect(tokenToUsdText('0.005', 3000)).toBe('15.00');
    expect(tokenToUsdText('0.007985', 3000)).toBe('23.96');
  });

  test('empty, zero or unpriced input gives an empty dollar text', () => {
    expect(tokenToUsdText('', 3000)).toBe('');
    expect(tokenToUsdText('0', 3000)).toBe('');
    expect(tokenToUsdText('0.005', 0)).toBe('');
  });
});

describe('the dollar keystroke sanitizer and labels', () => {
  test('keeps digits, one dot and at most cents', () => {
    expect(sanitizeUsdInput('12.345')).toBe('12.34');
    expect(sanitizeUsdInput('$1,2.3.4')).toBe('12.34');
    expect(sanitizeUsdInput('abc')).toBe('');
  });

  test('the grey line always shows a currency figure', () => {
    expect(formatUsdLabel('15.00')).toBe('$15.00');
    expect(formatUsdLabel('1234.5')).toBe('$1,234.50');
    expect(formatUsdLabel('')).toBe('$0.00');
  });

  test('a dollar-mode chip reads as the whole dollars the preset was floored from', () => {
    // Compact labels round a preset's dollar value for display.
    expect(usdChipLabel('0.0038', 2630)).toBe('$10');
    expect(usdChipLabel('0.038', 2630)).toBe('$100');
    expect(usdChipLabel('1', 2630)).toBe('$2.6k');
    expect(usdChipLabel('0.38', 2630)).toBe('$999');
    expect(usdChipLabel('0.38', 2631)).toBe('$1k');
    expect(usdChipLabel('40', 2630)).toBe('$105.2k');
    expect(usdChipLabel('0.0001', 2630)).toBe('$0.26');
    expect(usdChipLabel('0.0002', 2500)).toBe('$0.50');
  });

  test('an unpriced chip falls back to the token preset', () => {
    expect(usdChipLabel('0.1', 0)).toBe('0.1');
  });
});

describe('shieldDestinationLabel', () => {
  test('names the recipient of the private deposit', () => {
    expect(shieldDestinationLabel()).toBe('You receive privately');
    expect(shieldDestinationLabel(true)).toBe('Recipient receives privately');
  });
});

describe('the hub wires dollar entry', () => {
  const src = readFileSync(fileURLToPath(new URL('../../components/home/action-hub.tsx', import.meta.url)), 'utf8');

  test('the figure can be typed in dollars and converted into the token amount', () => {
    expect(src).toContain('usdToTokenAmount(');
    expect(src).toContain('tokenToUsdText(');
    expect(src).toContain('hub-fiat-toggle');
  });

  test('dollar mode reaches the Request figure through the provider, not a local copy', () => {
    expect(src).toContain('syncRequestForm({ amount: next })');
  });

  test('Withdraw and Shield share asset-based presets', () => {
    expect(src).toContain('isStablecoin(displayTokenSymbol(tokenMeta.symbol))');
    // DEV-550: on a yield pool both lists carry their round share chips.
    expect(src).toContain('shieldPresets.map((preset) => ({ preset, chip: null }))');
    expect(src).toContain(': withdrawPresets.map((preset) => ({');
  });

  test('the recommended-amount chips read in dollars in dollar mode', () => {
    expect(src).toContain('usdChipLabel(');
  });

  test('the presets retain their privacy hint without a caption', () => {
    expect(src).not.toContain('>Recommended amounts<');
    expect(src).toContain('hub-recommended-amounts-hint');
  });

  test('the destination card describes who receives privately', () => {
    expect(src).toContain('shieldDestinationLabel(shieldRecipientEnabled)');
    expect(src).not.toContain('Into {shieldPool.chainName} pool');
  });

  test('the pay-token price is fetched for fiat entry', () => {
    // The dollar line needs the price on every environment; the cap check
    // used to be the only consumer and gated the query on the cap.
    expect(src).not.toContain('enabled: shieldCapUsd !== undefined && !isSui');
  });
});
