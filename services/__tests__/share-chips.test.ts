import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseUnits } from 'viem';

import {
  activeChipTarget,
  CHIP_HEADROOM_UNITS,
  CHIP_RATE_HEADROOM_PPM,
  chipCostWei,
  chipShareCountText,
  shareChip,
  shareChips,
  ShareChipBalanceError,
  ShareChipRateMovedError,
  sizeChipSpendCap,
  SHARE_CHIP_HINT,
  withdrawChipLabel,
  withdrawChipShares,
} from '@/services/share-chips';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8');

// ETH yield pool: 18-decimal shares over 18-decimal ETH, one share worth 1.00087 ETH.
const ETH_RATE = { assetsPerShare: parseUnits('1.00087', 18), shareDecimals: 18, underlyingDecimals: 18, underlyingSymbol: 'ETH' };
// USDC yield pool: 18-decimal shares over 6-decimal USDC, one share worth 1.002345 USDC.
const USDC_RATE = { assetsPerShare: parseUnits('1.002345', 6), shareDecimals: 18, underlyingDecimals: 6, underlyingSymbol: 'USDC' };
const SHARE = '0x00000000000000000000000000000000000000aa';

describe('a Shield chip on a yield pool is a round share count', () => {
  test('the share target is the preset itself, whatever the rate', () => {
    const a = shareChip('1', ETH_RATE, { stable: false })!;
    const later = shareChip('1', { ...ETH_RATE, assetsPerShare: parseUnits('1.00093', 18) }, { stable: false })!;
    expect(a.shares).toBe('1');
    expect(a.sharesWei).toBe(parseUnits('1', 18));
    // Two deposits from the same chip at different rates: same share count.
    expect(later.sharesWei).toBe(a.sharesWei);
    // Only the cost moves.
    expect(later.costWei).toBeGreaterThan(a.costWei);
  });

  test('the chip reads as the round figure in the coin, never the cost digits', () => {
    const eth = shareChips(['0.1', '1', '5', '10', '100'], ETH_RATE, { stable: false })!.map((c) => c.label);
    expect(eth).toEqual(['0.1 ETH', '1 ETH', '5 ETH', '10 ETH', '100 ETH']);
    const usdc = shareChips(['100', '1000', '5000', '10000', '100000'], USDC_RATE, { stable: true })!.map((c) => c.label);
    expect(usdc).toEqual(['100 USDC', '1,000 USDC', '5,000 USDC', '10,000 USDC', '100,000 USDC']);
    expect(shareChip('1000', { ...USDC_RATE, underlyingSymbol: 'USDT' }, { stable: true })!.label).toBe('1,000 USDT');
    // The cost still goes into the field on tap: "0.1 ETH" enters 0.100087.
    expect(shareChip('0.1', ETH_RATE, { stable: false })!.amount).toBe('0.100087');
  });

  test('the ⓘ beside the chips reads exactly as Mike wrote it', () => {
    expect(SHARE_CHIP_HINT).toBe('Recommended amounts are based on fluctuating Privacy Pools pool shares and are not rounded numbers');
  });

  test('the amount it fills covers the cost (rounded up to the field precision)', () => {
    const eth = shareChip('1', ETH_RATE, { stable: false })!;
    expect(eth.amount).toBe('1.00087');
    expect(parseUnits(eth.amount, 18)).toBeGreaterThanOrEqual(eth.costWei);
    const usdc = shareChip('100', USDC_RATE, { stable: true })!;
    expect(usdc.amount).toBe('100.24');
    expect(parseUnits(usdc.amount, 6)).toBeGreaterThanOrEqual(usdc.costWei);
  });

  test('the cost includes the vetting fee on the shares', () => {
    const shares = parseUnits('1', 18);
    expect(chipCostWei(shares, ETH_RATE, 0n)).toBe(parseUnits('1.00087', 18));
    // 1% fee: 1.01 shares at 1.00087.
    expect(chipCostWei(shares, ETH_RATE, 100n)).toBe(parseUnits('1.0108787', 18));
  });

  test('no rate means no share chips (the caller keeps its plain chips)', () => {
    expect(shareChips(['1'], undefined, { stable: false })).toBeNull();
    expect(shareChips(['1'], { ...ETH_RATE, assetsPerShare: 0n }, { stable: false })).toBeNull();
    expect(shareChips(['0.1', '1', '5', '10', '100'], ETH_RATE, { stable: false })!.map((c) => c.shares)).toEqual(['0.1', '1', '5', '10', '100']);
  });
});

describe('the chip target stays in force only for its own amount and share', () => {
  const target = { shares: '1', amount: '1.00087', share: SHARE };
  test('a typed edit, or another share token, drops it', () => {
    expect(activeChipTarget(target, '1.00087', SHARE)).toEqual(target);
    expect(activeChipTarget(target, '1.00087', SHARE.toUpperCase().replace('0X', '0x'))).toEqual(target);
    expect(activeChipTarget(target, '1.0009', SHARE)).toBeNull();
    expect(activeChipTarget(target, '1.00087', '0x00000000000000000000000000000000000000bb')).toBeNull();
    expect(activeChipTarget(target, '1.00087', undefined)).toBeNull();
    expect(activeChipTarget(null, '1.00087', SHARE)).toBeNull();
  });
});

describe('the spend cap keeps the share count through a rate tick', () => {
  const reviewed = parseUnits('1.00087', 18);
  const ceiling = reviewed + (reviewed * CHIP_RATE_HEADROOM_PPM + 999_999n) / 1_000_000n + CHIP_HEADROOM_UNITS;

  test('quote unchanged: the cap is the reviewed amount plus the headroom (refunded)', () => {
    expect(sizeChipSpendCap({ quoteNeeded: reviewed, reviewedAmount: reviewed, walletBalance: parseUnits('5', 18), underlyingSymbol: 'ETH' })).toBe(ceiling);
  });

  test('the rate ticked up inside the headroom: same cap, the deposit goes ahead', () => {
    const ticked = reviewed + reviewed / 100_000n; // +10 ppm
    expect(sizeChipSpendCap({ quoteNeeded: ticked, reviewedAmount: reviewed, walletBalance: parseUnits('5', 18), underlyingSymbol: 'ETH' })).toBe(ceiling);
  });

  test('the rate moved past the headroom: ask again, never shrink the shares', () => {
    expect(() => sizeChipSpendCap({ quoteNeeded: ceiling + 1n, reviewedAmount: reviewed, walletBalance: parseUnits('5', 18), underlyingSymbol: 'ETH' }))
      .toThrow(new ShareChipRateMovedError().message);
  });

  test('a wallet between the quote and the ceiling caps at the wallet', () => {
    const wallet = reviewed + 10n;
    expect(sizeChipSpendCap({ quoteNeeded: reviewed, reviewedAmount: reviewed, walletBalance: wallet, underlyingSymbol: 'ETH' })).toBe(wallet);
  });

  test('a wallet under the quote is refused in words', () => {
    expect(() => sizeChipSpendCap({ quoteNeeded: reviewed, reviewedAmount: reviewed, walletBalance: reviewed - 1n, underlyingSymbol: 'ETH' }))
      .toThrow(new ShareChipBalanceError('ETH').message);
  });
});

describe('a Withdraw chip on a yield pool spends exactly its share count', () => {
  test('the chip is the share amount, not an underlying amount converted at the rate', () => {
    expect(withdrawChipShares('1', 18)).toBe('1');
    expect(withdrawChipShares('0.1', 18)).toBe('0.1');
    expect(withdrawChipShares('100000', 18)).toBe('100000');
    expect(withdrawChipShares('0', 18)).toBeNull();
    expect(withdrawChipShares('abc', 18)).toBeNull();
  });

  test('it reads as the same round label as the Shield chip', () => {
    expect(withdrawChipLabel('1', ETH_RATE, false)).toBe('1 ETH');
    expect(withdrawChipLabel('100000', USDC_RATE, true)).toBe('100,000 USDC');
    expect(withdrawChipLabel('1', undefined, false)).toBeNull();
  });
});

test('the review names the share count without naming the share token', () => {
  expect(chipShareCountText('1')).toBe('1 share');
  expect(chipShareCountText('1000')).toBe('1,000 shares');
});

describe('the flows are wired to the exact share count', () => {
  test('the deposit quotes the router for the chip shares and sizes the cap from that quote', () => {
    const src = read('components/deposit-modal-provider.tsx');
    expect(src).toContain('const chip = activeChipTarget(chipTargetRef.current, amount, liveDeployment!.ppUSDC);');
    expect(src).toContain('shares = parseUnits(chip.shares, liveDeployment!.ppUSDCDecimals);');
    expect(src).toContain('yieldSpendCap = sizeChipSpendCap({');
  });

  test('the hub hands the deposit the chip target on the plain wrap', () => {
    const hub = read('components/home/action-hub.tsx');
    expect(hub).toContain('exactShares: shieldExactShares');
    expect(hub).toContain('withdrawChipShares(preset, tokenMeta.decimals)');
  });

  test('the Withdraw modal spends the chip share count as is', () => {
    const src = read('components/withdraw-modal-provider.tsx');
    expect(src).toContain('withdrawChipShares(preset, selectedTokenDecimals)');
    expect(src).toContain('applyShareAmount(exact ?? amountField.toShares(value));');
  });

  test('the hub and both modals show the share hint beside yield-pool chips', () => {
    expect(read('components/home/action-hub.tsx')).toContain('hint={chipItems.some((item) => item.chip) ? SHARE_CHIP_HINT :');
    expect(read('components/deposit-modal-provider.tsx')).toContain('<HoverHint hint={SHARE_CHIP_HINT} wrap testID="deposit-recommended-amounts-hint">');
    expect(read('components/withdraw-modal-provider.tsx')).toContain('<HoverHint hint={SHARE_CHIP_HINT} wrap testID="withdraw-recommended-amounts-hint">');
  });
});
