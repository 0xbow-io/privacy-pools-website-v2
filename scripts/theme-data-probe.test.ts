import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { Colors, BrandColors, PositiveColors, YieldColors, FontFaces, Glow, Radii, TokenHues, type ThemeFontAlias } from '../constants/theme-data';
import { Fonts, FontWeights } from '../constants/theme';
import { ThemeAccess } from '../constants/theme-access';

test('token source stays pure and importable outside the app', () => {
  const source = readFileSync(new URL('../constants/theme-data.ts', import.meta.url), 'utf8');
  expect(source).not.toMatch(/^import\s+(?!type\b)/m);
  expect(source).not.toMatch(/\brequire\s*\(|\bwindow\b|\bdocument\b|\blocalStorage\b|\bSecureStore\b/);
});
test('light and dark expose the same complete token contracts', () => {
  expect(Object.keys(Colors.light)).toHaveLength(48);
  expect(Object.keys(Colors.dark).sort()).toEqual(Object.keys(Colors.light).sort());
  expect(Object.keys(FontFaces)).toHaveLength(9);
  for (const scheme of ['light', 'dark'] as const) {
    expect(Object.keys(TokenHues[scheme]).sort()).toEqual(['DAI', 'ETH', 'USDC', 'USDT']);
    for (const key of Object.keys(Colors[scheme]) as (keyof typeof Colors.light)[]) expect(ThemeAccess.color(key, scheme)).toBe(Colors[scheme][key]);
    expect(ThemeAccess.tokenHue('unknown', scheme)).toEqual(TokenHues[scheme].ETH);
    expect(ThemeAccess.glow(scheme)).toBe(Glow[scheme]);
  }
  for (const key of Object.keys(FontFaces) as ThemeFontAlias[]) expect(ThemeAccess.font(key)).toBe(FontFaces[key]);
  // @ts-expect-error Font aliases are case-sensitive.
  expect(ThemeAccess.font('semibold')).toBeUndefined();
});
test('current visual anchors remain unchanged', () => {
  expect(Colors.light.background).toBe('#FAFAF9');
  expect(Colors.dark.background).toBe('#181818');
  expect(Colors.dark.cardBackground).toBe('#212121');
  expect(Colors.light.buttonPrimary).toBe('#161616');
  expect(Colors.dark.buttonPrimary).toBe('#FFFFFF');
  expect(FontFaces.sans).toBe('Geist_400Regular');
  expect(Radii).toEqual({card:16, inner:12, control:8, pill:999});
});

test('all runtime font aliases use the same weighted Geist faces on every platform', () => {
  expect(Fonts).toEqual(FontFaces);
  expect(Object.keys(FontWeights).sort()).toEqual(Object.keys(FontFaces).sort());
  expect(Object.values(FontWeights).every(weight => weight === 'normal')).toBe(true);
});

test('brand and yield use CTA blue without changing success or the widget APY', () => {
  for (const scheme of ['light', 'dark'] as const) {
    expect(Colors[scheme].accent).toBe(BrandColors[scheme]);
    expect(YieldColors[scheme]).toBe(BrandColors[scheme]);
    expect(Colors[scheme].success).toBe(PositiveColors[scheme]);
    expect(Colors[scheme].success).not.toBe(YieldColors[scheme]);
  }
  expect(Colors.dark.buttonAction).toBe('#0072E5');
  expect(Colors.dark.accent).toBe('#4DA6FF');
  const widget = readFileSync(new URL('../components/home/shield-yield-summary.tsx', import.meta.url), 'utf8');
  expect(widget).not.toMatch(/YieldColors|text-accent/);
});
