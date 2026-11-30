// Ratchet (QA 2026-10-12): a connected but signed-out wallet saw $0 and "No
// positions yet" on Portfolio over real deposits. The page must gate its
// figures on the same unlock signal and action My balances uses.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(process.cwd(), 'components/portfolio/portfolio-page-content.tsx'), 'utf8');

describe('portfolio signed-out gate', () => {
  test('uses the shared unlock gate and the My balances sign-in action', () => {
    expect(src).toContain('useWalletUnlockGate()');
    expect(src).toMatch(/const signedOut = requiresWalletUnlock \|\| keyInitFailed;/);
    expect(src).toContain('openSeedDerivationModal()');
    expect(src).toContain('portfolio-sign-in');
  });

  test('sign-in is an action in the header and keeps the portfolio mounted', () => {
    expect(src).toContain('<PortfolioProvider locked={signedOut}>');
    expect(src).toContain('signInAction={signInAction}');
    expect(src).not.toContain('{signedOut ? (');
    for (const tag of ['<PortfolioStats', '<AllPositions', '<PortfolioHistory', '<MyTransactionsSection']) {
      expect(src.split(tag).length - 1).toBe(1);
    }
  });
});

describe('yield earned recomputes when the snapshot lands', () => {
  const hook = readFileSync(join(process.cwd(), 'hooks/use-yield-earned.ts'), 'utf8');
  test('a snapshot change runs the current tick, not only the 60s interval', () => {
    expect(hook).toMatch(/useEffect\(\(\) => \{\s*tickRef\.current\?\.\(\);\s*\}, \[params\.snapshot, params\.notes, params\.syncedHoldings\]\);/);
    expect(hook).toContain('tickRef.current = null;');
  });
});
