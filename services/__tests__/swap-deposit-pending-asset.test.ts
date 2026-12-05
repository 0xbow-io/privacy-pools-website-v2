import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  buildOptimisticDepositEvent,
  pendingAssetOnShare,
  pendingRowOnShare,
  swapDepositPendingAsset,
  underlyingRawAsShareRaw,
} from '../feed-reconciliation';

const ETH = { address: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', symbol: 'ETH', decimals: 18, amountRaw: '1000000000000000000' };
const PPETH = '0x1111111111111111111111111111111111111111';
const PPUSDC = '0x3333333333333333333333333333333333333333';
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const lookup = (addr: string) => (addr.toLowerCase() === PPETH ? { symbol: 'ppETH', decimals: 18 } : undefined);
const ETH_SHARE = { address: PPETH, symbol: 'ppETH', decimals: 18 };

describe('swapDepositPendingAsset', () => {
  test('a swap into the ETH share is filed under the share, at the share value', () => {
    expect(swapDepositPendingAsset({ tokenId: PPETH, value: '0x0de0b6b3a7640000' }, ETH, lookup)).toEqual({
      tokenAddress: PPETH, tokenSymbol: 'ppETH', denomination: 18, amountRaw: '1000000000000000000',
    });
  });

  test('no note, the same asset, or an unknown token keeps the chosen asset when it is not superseded', () => {
    const kept = { tokenAddress: ETH.address, tokenSymbol: 'ETH', denomination: 18, amountRaw: ETH.amountRaw };
    expect(swapDepositPendingAsset(undefined, ETH, lookup)).toEqual(kept);
    expect(swapDepositPendingAsset({ tokenId: ETH.address.toLowerCase(), value: '0x1' }, ETH, lookup)).toEqual(kept);
    expect(swapDepositPendingAsset({ tokenId: '0x2222222222222222222222222222222222222222', value: '0x1' }, ETH, lookup)).toEqual(kept);
    expect(swapDepositPendingAsset({ tokenId: PPETH }, ETH, lookup)).toEqual(kept);
    expect(swapDepositPendingAsset({ tokenId: PPETH, value: '0x0' }, ETH, lookup)).toEqual(kept);
  });

  test('DEV-416: without a usable note, a superseded plain token still files under its share', () => {
    const onShare = { tokenAddress: PPETH, tokenSymbol: 'ppETH', denomination: 18, amountRaw: ETH.amountRaw };
    expect(swapDepositPendingAsset(undefined, ETH, lookup, ETH_SHARE)).toEqual(onShare);
    expect(swapDepositPendingAsset({ tokenId: ETH.address, value: '0x1' }, ETH, lookup, ETH_SHARE)).toEqual(onShare);
    expect(swapDepositPendingAsset({ tokenId: '0x2222222222222222222222222222222222222222', value: '0x1' }, ETH, lookup, ETH_SHARE)).toEqual(onShare);
  });

  test('the SDK note still wins over the share fallback', () => {
    expect(swapDepositPendingAsset({ tokenId: PPETH, value: '0x5' }, ETH, lookup, ETH_SHARE).amountRaw).toBe('5');
  });
});

describe('underlyingRawAsShareRaw', () => {
  test('uses the live rate when known', () => {
    // 1 share = 1.25 USDC (6 decimals), share has 18 decimals: 10 USDC = 8 shares.
    expect(underlyingRawAsShareRaw(10_000_000n, 6, { decimals: 18, assetsPerShare: 1_250_000n })).toBe(8n * 10n ** 18n);
  });

  test('scales 1:1 across decimals without a rate', () => {
    expect(underlyingRawAsShareRaw(10_000_000n, 6, { decimals: 18 })).toBe(10n * 10n ** 18n);
    expect(underlyingRawAsShareRaw(10n ** 18n, 18, { decimals: 6 })).toBe(1_000_000n);
    expect(underlyingRawAsShareRaw(42n, 18, { decimals: 18, assetsPerShare: 0n })).toBe(42n);
  });
});

describe('pendingAssetOnShare', () => {
  const asset = { tokenAddress: USDC, tokenSymbol: 'USDC', denomination: 6, amountRaw: '15000000' };

  test('no share or the share itself: unchanged', () => {
    expect(pendingAssetOnShare(asset, undefined)).toBe(asset);
    expect(pendingAssetOnShare(asset, { address: USDC.toLowerCase(), symbol: 'USDC', decimals: 6 })).toBe(asset);
  });

  test('moves to the share in share units', () => {
    expect(pendingAssetOnShare(asset, { address: PPUSDC, symbol: 'ppUSDC', decimals: 18 })).toEqual({
      tokenAddress: PPUSDC, tokenSymbol: 'ppUSDC', denomination: 18, amountRaw: (15n * 10n ** 18n).toString(),
    });
  });

  test('an unparseable amount stays put rather than guess', () => {
    const bad = { ...asset, amountRaw: 'nope' };
    expect(pendingAssetOnShare(bad, { address: PPUSDC, symbol: 'ppUSDC', decimals: 18 })).toBe(bad);
  });
});

describe('pendingRowOnShare (display guard)', () => {
  // The real producer, as the swap path wrote it before DEV-416: plain ETH.
  const row = buildOptimisticDepositEvent({
    chainId: 1,
    chainName: 'Ethereum',
    address: '0x000000000000000000000000000000000000dEaD',
    txHash: '0xabc',
    amountRaw: '5530000000000000',
    tokenAddress: ETH.address,
    tokenSymbol: 'ETH',
    denomination: 18,
    now: 1_700_000_000_000,
  });

  test('a pending row on the superseded plain pool is re-keyed onto the share', () => {
    const moved = pendingRowOnShare(row, { ...ETH_SHARE, assetsPerShare: 10n ** 18n });
    expect(moved.asset.tokenAddress).toBe(PPETH);
    expect(moved.asset.assetAddress).toBe(PPETH);
    expect(moved.asset.asset).toBe(PPETH);
    expect(moved.asset.tokenSymbol).toBe('ppETH');
    expect(moved.asset.denomination).toBe(18);
    expect(moved.asset.chainId).toBe(1);
    expect(moved.amount).toBe('5530000000000000');
    // The reconciliation key is untouched.
    expect(moved.txHash).toBe(row.txHash);
    expect(moved.type).toBe('deposit');
  });

  test('no share: the same object', () => {
    expect(pendingRowOnShare(row, undefined)).toBe(row);
  });
});

describe('pools-provider wiring (DEV-416)', () => {
  const SOURCE = readFileSync(join(new URL('.', import.meta.url).pathname, '..', '..', 'components/pools-provider.tsx'), 'utf8');

  test('own pending rows go through the share guard before balances and activity read them', () => {
    expect(SOURCE).toContain('const feedEvents = [...ownPendingRows, ...publicRows];');
    expect(SOURCE).toContain('...ownPendingRows.map((e) => ({ ...mapEventToTransaction(');
    expect(SOURCE).toContain('return pendingRowOnShare(row, {');
  });

  test('live notes are filed under the chain they were loaded for, not the route chain', () => {
    expect(SOURCE).toContain('const liveNotesChainId = nonEvmAsset ? nonEvmAsset.chainId : liveChainId;');
    expect(SOURCE).toContain('if (cid === liveNotesChainId) continue;');
    expect(SOURCE).not.toContain('const sessionChainId = nonEvmAsset ? nonEvmAsset.chainId : defaultChain.id;');
  });
});
