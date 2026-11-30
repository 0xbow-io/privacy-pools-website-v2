import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

describe('portfolio loading style', () => {
  const files = [
    'components/portfolio/portfolio-stats.tsx',
    'components/portfolio/all-positions.tsx',
    'components/portfolio-provider.tsx',
    'services/yield-earned.ts',
  ];

  test('no spinner and no "-.--" placeholder for yield earned or pending', () => {
    for (const f of files) {
      const src = read(f);
      expect(src).not.toContain('ActivityIndicator');
      expect(src).not.toContain('-.--');
      expect(src).not.toContain('LOADING_USD');
    }
  });

  test('pending and yield show the shared full-value placeholder throughout loading', () => {
    const stats = read('components/portfolio/portfolio-stats.tsx');
    expect(stats).toContain('loading={yieldEarnedLoading}');
    expect(stats).toContain('loading={pendingLoading}');
    expect(read('components/ui/asset-ledger.tsx')).toContain('loading ? <MetricPlaceholder');
  });
});
