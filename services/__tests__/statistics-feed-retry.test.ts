import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Explore has nothing to show until these feeds first answer, and their grid
// ticks every two minutes. One lost call must not cost a load that long.

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');

describe('statistics feeds', () => {
  const feeds = readFileSync(join(ROOT, 'services/public-feeds.ts'), 'utf8');

  for (const key of ['FEED_ASSETS_STATS_ALL', 'FEED_GLOBAL_STATISTICS']) {
    test(`${key} retries a failed first load`, () => {
      expect(feeds).toMatch(new RegExp(`key: ${key},[^}]*?\\n\\s*retryMs: 30_000,[^}]*?fetch:`));
    });
  }
});
