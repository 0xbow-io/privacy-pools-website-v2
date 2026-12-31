import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { v1BannerOn } from '@/config/v1-banner';

describe('the v1 banner', () => {
  test('is on the app\'s own pages', () => {
    for (const path of ['/', '/portfolio', '/explore', '/explore/pools', '/ecosystem', '/chains/ethereum/usdc']) {
      expect(v1BannerOn(path)).toBe('shown');
    }
  });

  test('is not on the migration itself, nor on the documents', () => {
    for (const path of ['/move-from-v1', '/terms', '/privacy', '/explorer', '/payment']) expect(v1BannerOn(path)).toBe('hidden');
  });

  test('keeps its place behind every dialog route', () => {
    const layout = readFileSync(new URL('../../app/_layout.tsx', import.meta.url), 'utf8');
    const names = layout.match(/\{\[(.+)\]\.map\(name => \(\s*<Stack\.Screen key=\{name\} name=\{name\} options=\{\{\s*presentation: 'transparentModal'/)![1];
    const routes = [...names.matchAll(/'([^']+)'/g)].map(([, name]) => `/${name.replace(/\/index$/, '').replace('[encoded]', 'abc')}`);
    expect(routes.length).toBeGreaterThan(5);
    for (const path of routes) expect(v1BannerOn(path)).toBe('behind');
  });
});
