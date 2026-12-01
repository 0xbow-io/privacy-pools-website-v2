/** App-facing design tokens. Light and dark share one design system. */
import { FontFaces, type ThemeFontAlias } from './theme-data';
export { Colors, PoolChartColors, TokenHues, Glow } from './theme-data';
export { ThemeAccess } from './theme-access';

export const Fonts = FontFaces;

/** Geist faces include their weight; normal avoids applying a second synthetic weight. */
export const FontWeights = Object.fromEntries(
  Object.keys(FontFaces).map(alias => [alias, 'normal']),
) as Record<ThemeFontAlias, 'normal'>;
