import { describe, expect, test } from 'bun:test';
import { showsMoveBanner } from '@/services/v1-move/banner-routes';

describe('the "Move from v1" banner', () => {
  test('is on the app\'s own pages', () => {
    for (const path of ['/', '/portfolio', '/explore', '/explore/pools', '/ecosystem', '/chains/ethereum/usdc']) {
      expect(showsMoveBanner(path)).toBe(true);
    }
  });

  test('is not on the move itself, nor on a link someone was sent', () => {
    for (const path of ['/move-from-v1', '/pay', '/pay/abc', '/receive/abc', '/import-note/abc', '/verify', '/audit/abc', '/terms', '/explorer']) {
      expect(showsMoveBanner(path)).toBe(false);
    }
  });
});
