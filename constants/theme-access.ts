/** Typed tokens for icon, SVG, placeholder and other non-class styling. */
import {
  Colors,
  FontFaces,
  Glow,
  Radii,
  TokenHues,
  type ColorScheme,
  type ThemeColorTokens,
  type ThemeFontAlias,
  type TokenHue,
} from './theme-data';

export interface ThemeAccessor {
  /** A single color token, e.g. `color('danger', scheme)` for an icon prop. */
  color(token: keyof ThemeColorTokens, scheme: ColorScheme): string;
  /** The full token object for one scheme (drop-in for `Colors[scheme]`). */
  colors(scheme: ColorScheme): ThemeColorTokens;
  /** Per-asset identity hue; falls back to ETH like every existing call site. */
  tokenHue(symbol: string, scheme: ColorScheme): TokenHue;
  /** Geist font face with its weight baked in. */
  font(alias: ThemeFontAlias): string;
  radius(key: keyof typeof Radii): number;
  glow(scheme: ColorScheme): string;
}

export const ThemeAccess: ThemeAccessor = {
  color: (token, scheme) => Colors[scheme][token],
  colors: (scheme) => Colors[scheme],
  tokenHue: (symbol, scheme) => {
    const hues = TokenHues[scheme];
    return hues[symbol.toUpperCase()] ?? hues.ETH;
  },
  font: (alias) => FontFaces[alias],
  radius: (key) => Radii[key],
  glow: (scheme) => Glow[scheme],
};
