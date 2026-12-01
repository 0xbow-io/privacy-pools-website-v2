import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

const source = (path: string) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

describe('transaction status', () => {
  test('both swap paths report the live execution label exactly once', () => {
    const swap = source('components/swap-modal-provider.tsx');
    expect(swap.match(/<FlowProgress message=\{executingLabel\}/g)).toHaveLength(2);
    expect(swap).not.toContain('>{executingLabel}</Text>');
  });

  test('updates are announced even with reduced motion', () => {
    const progress = source('components/ui/flow-progress.tsx');
    expect(progress).toContain('accessibilityLiveRegion="polite"');
    expect(source('components/ui/progress-indicator.tsx')).toContain('if (reduced) return;');
  });
});
