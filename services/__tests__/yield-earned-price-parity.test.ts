import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The balance header's "+$X yield earned" badge and the portfolio "Yield
// earned" tile sum the same rows. They must price them the same way, or the
// two figures can land on either side of a half cent ($0.14 vs $0.15, QA
// 2026-12-14). Both use underlyingPriceFor on the share's rate.
const read = (path: string) => readFileSync(join(__dirname, '../..', path), 'utf8');

describe('yield earned price parity', () => {
  test('the balance header prices earned yield with underlyingPriceFor', () => {
    expect(read('components/pools/my-privacy-pools.tsx')).toMatch(/underlyingPriceUsd:\s*rate \? underlyingPriceFor\(rate,/);
  });

  test('the portfolio tile and per-row column price earned yield with underlyingPriceFor', () => {
    const src = read('components/portfolio-provider.tsx');
    expect(src).toMatch(/return rate \? underlyingPriceFor\(rate, priceMap\)/);
    expect(src).toMatch(/earnedRows\.push\(\{ earned, underlyingPriceUsd: earnedPriceFor\(p\) \}\)/);
    expect(src).toMatch(/earnedUsd:[^\n]*cardYieldEarned\(earned, earnedPriceFor\(p\)\)/);
    // No earned-yield path left on the symbol lookup.
    expect(src).not.toMatch(/cardYieldEarned\(earned, priceFor\(/);
  });
});
