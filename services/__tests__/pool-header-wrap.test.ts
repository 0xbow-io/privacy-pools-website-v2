import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Keep the inline back button and asset picker inside the available width.
const src = readFileSync(join(process.cwd(), 'components/pools/pool-page-header.tsx'), 'utf8');

describe('pool page header wraps instead of overflowing', () => {
  test('title group can shrink to the available width', () => {
    const m = src.match(/testID="pool-header-title-group" className="([^"]+)"/);
    expect(m).not.toBeNull();
    const cls = m![1].split(/\s+/);
    for (const c of ['min-w-0', 'max-w-full']) expect(cls).toContain(c);
  });
  test('outer header row allows wrapping', () => {
    expect(src).toMatch(/className="relative flex-row flex-wrap items-start gap-\[20px\]/);
  });
});
