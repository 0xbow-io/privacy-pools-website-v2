import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// The balance header's "+$X yield earned" badge and the portfolio "Yield
// earned" tile sum the same rows. They must price them the same way, or the
// two figures can land on either side of a half cent ($0.14 vs $0.15, QA
// 2026-12-14). Both use underlyingPriceFor on the share's rate.
const read = (path: string) => readFileSync(join(import.meta.dir, '..', '..', path), 'utf8');

describe('yield earned price parity', () => {
  it('the balance header prices earned yield with underlyingPriceFor', () => {
    expect(read('components/pools/my-privacy-pools.tsx')).toMatch(/underlyingPriceUsd:\s*rate \? underlyingPriceFor\(rate,/);
  });

  it('the portfolio tile prices earned yield with underlyingPriceFor', () => {
    expect(read('components/portfolio-provider.tsx')).toMatch(/earnedRows\.push\(\{ earned, underlyingPriceUsd: rate \? underlyingPriceFor\(rate, priceMap\)/);
  });
});
