// Generate CSS, native vars and Tailwind scales from the shared token source.
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Colors,
  FontFaces,
  Glow,
  Radii,
  TokenHues,
  type ColorScheme,
  type ThemeColorTokens,
  type ThemeFontAlias,
} from '../constants/theme-data';

const ROOT = path.resolve(new URL('.', import.meta.url).pathname, '..');
const GLOBAL_CSS = path.join(ROOT, 'global.css');
const NATIVE_VARS_OUT = path.join(ROOT, 'constants', 'theme-vars.generated.ts');
const SCALES_OUT = path.join(ROOT, 'constants', 'theme-scales.generated.js');

export const CSS_MARKER_START = '/* @generated theme-vars start — bun scripts/generate-theme-vars.ts; DO NOT EDIT this region by hand */';
export const CSS_MARKER_END = '/* @generated theme-vars end */';

const SCHEMES: ColorScheme[] = ['light', 'dark'];

/**
 * Opaque tokens that need Tailwind slash-opacity (`bg-x/50`) get an extra
 * `--pp-*-rgb` channel triplet. EMPTY by design until a migration wave needs
 * one — see the policy note in the header. Typed against the real token set
 * (typos fail typecheck) AND runtime-validated (validateSlashOpacityTokens:
 * unknown/duplicate entries throw; opacity is enforced across both schemes).
 */
export const SLASH_OPACITY_TOKENS: readonly (keyof ThemeColorTokens)[] = [];

// ---------------------------------------------------------------------------
// Color parser
// ---------------------------------------------------------------------------

export interface ParsedColor {
  r: number;
  g: number;
  b: number;
  /** 0..1 */
  a: number;
}

export function parseColor(value: string): ParsedColor {
  const v = value.trim();
  if (v === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  let m = /^#([0-9a-fA-F]{3})([0-9a-fA-F])?$/.exec(v);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    // #RGBA: the short-alpha form browsers/minifiers emit (e.g. #0009).
    return { r, g, b, a: m[2] !== undefined ? parseInt(m[2] + m[2], 16) / 255 : 1 };
  }
  m = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(v);
  if (m) {
    const n = parseInt(m[1], 16);
    return {
      r: (n >> 16) & 0xff,
      g: (n >> 8) & 0xff,
      b: n & 0xff,
      a: m[2] !== undefined ? parseInt(m[2], 16) / 255 : 1,
    };
  }
  m = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(v);
  if (m) {
    const [r, g, b] = [m[1], m[2], m[3]].map(Number);
    if ([r, g, b].some((c) => c > 255)) throw new Error(`channel out of range in ${JSON.stringify(value)}`);
    return { r, g, b, a: 1 };
  }
  m = /^rgba\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(0|1|0?\.\d+|1\.0+)\s*\)$/.exec(v);
  if (m) {
    const [r, g, b] = [m[1], m[2], m[3]].map(Number);
    if ([r, g, b].some((c) => c > 255)) throw new Error(`channel out of range in ${JSON.stringify(value)}`);
    return { r, g, b, a: Number(m[4]) };
  }
  throw new Error(
    `unsupported color ${JSON.stringify(value)} — theme tokens must be #RGB/#RRGGBB/#RRGGBBAA/rgb()/rgba()/'transparent'`,
  );
}

// ---------------------------------------------------------------------------
// Naming
// ---------------------------------------------------------------------------

export const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const colorVar = (token: string) => `--pp-${kebab(token)}`;
const hueVar = (symbol: string, part: 'fg' | 'bg') => `--pp-hue-${symbol.toLowerCase()}-${part}`;
const fontVar = (alias: string) => `--pp-font-${kebab(alias)}`;
const fontWeightVar = (alias: string) => `--pp-fontw-${kebab(alias)}`;
const radiusVar = (key: string) => `--pp-radius-${key}`;
const sortedKeys = (o: Record<string, unknown>) => Object.keys(o).sort();

interface VarSets {
  /** Scheme-invariant vars (fonts, radii, shared radii) — web strings. */
  invariant: Map<string, string>;
  /** Scheme-dependent vars (colors, hues, glow) per scheme — web strings. */
  byScheme: Record<ColorScheme, Map<string, string>>;
}

function validateThemeShape(): void {
  for (const scheme of SCHEMES) {
    if (sortedKeys(Colors[scheme]).join() !== sortedKeys(Colors.light).join()) throw new Error(`Color keys differ for ${scheme}`);
    if (sortedKeys(TokenHues[scheme]).join() !== sortedKeys(TokenHues.light).join()) throw new Error(`Hue keys differ for ${scheme}`);
  }
}

/**
 * Slash-opacity allowlist validation (codex F-C review, finding 7): every
 * entry must name a real color token (typos are rejected, not silently
 * ignored) and appear only once; opacity is enforced per scheme in
 * buildThemeVarSets (both schemes, since every set is built).
 */
export function validateSlashOpacityTokens(
  list: readonly string[] = SLASH_OPACITY_TOKENS,
  colorKeys: readonly string[] = Object.keys(Colors.light),
): void {
  const known = new Set(colorKeys);
  const seen = new Set<string>();
  for (const token of list) {
    if (!known.has(token)) {
      throw new Error(`SLASH_OPACITY_TOKENS entry ${JSON.stringify(token)} is not a color token`);
    }
    if (seen.has(token)) {
      throw new Error(`SLASH_OPACITY_TOKENS has a duplicate entry ${JSON.stringify(token)}`);
    }
    seen.add(token);
  }
}

export function buildThemeVarSets(
  slashTokens: readonly string[] = SLASH_OPACITY_TOKENS,
): VarSets {
  validateThemeShape();
  validateSlashOpacityTokens(slashTokens);
  const slash = new Set(slashTokens);
  const invariant = new Map<string, string>();
  for (const alias of sortedKeys(FontFaces) as ThemeFontAlias[]) {
    const face = FontFaces[alias];
    invariant.set(fontVar(alias), face);
    // Geist faces already encode their weight.
    invariant.set(fontWeightVar(alias), 'normal');
  }
  const radii = Radii;
  for (const key of sortedKeys(radii)) {
    invariant.set(radiusVar(key), `${radii[key as keyof typeof radii]}px`);
  }
  const byScheme = {} as Record<ColorScheme, Map<string, string>>;
  for (const scheme of SCHEMES) {
    const map = new Map<string, string>();
    const colors = Colors[scheme] as Record<string, string>;
    for (const token of sortedKeys(colors)) {
      const value = colors[token];
      const parsed = parseColor(value); // validates
      map.set(colorVar(token), value);
      if (slash.has(token)) {
        if (parsed.a !== 1) {
          throw new Error(
            `SLASH_OPACITY_TOKENS entry ${token} (${scheme}) is not opaque (${value}) — ` +
              `triplets are for opaque tokens only; embedded-alpha tokens keep their alpha`,
          );
        }
        map.set(`${colorVar(token)}-rgb`, `${parsed.r} ${parsed.g} ${parsed.b}`);
      }
    }
    const hues = TokenHues[scheme];
    for (const symbol of sortedKeys(hues)) {
      parseColor(hues[symbol].fg);
      parseColor(hues[symbol].bg);
      map.set(hueVar(symbol, 'fg'), hues[symbol].fg);
      map.set(hueVar(symbol, 'bg'), hues[symbol].bg);
    }
    parseColor(Glow[scheme]);
    map.set('--pp-glow', Glow[scheme]);
    byScheme[scheme] = map;
  }
  return { invariant, byScheme };
}

// ---------------------------------------------------------------------------
// Renderers
// ---------------------------------------------------------------------------

export function renderCssRegion(): string {
  const lines: string[] = [CSS_MARKER_START];
  lines.push(
    '/*',
    ' * Shared tokens on :root; the theme provider and pre-paint bootstrap',
    ' * set the dark class on <html>. RN-Web Modals portal to',
    ' * document.body, which is why the classes live on the root element.',
    ' * Base block = scheme-invariant vars + light colors; the .dark block only',
    ' * carries values that differ from light (the base still applies to the',
    ' * same element, so identical values are inherited, not repeated).',
    ' */',
  );
  {
    const sets = buildThemeVarSets();
    lines.push(':root {');
    for (const [name, value] of sets.invariant) {
      lines.push(`  ${name}: ${value};`);
    }
    for (const [name, value] of sets.byScheme.light) lines.push(`  ${name}: ${value};`);
    lines.push('}');
    lines.push(':root.dark {');
    for (const [name, value] of sets.byScheme.dark) {
      if (sets.byScheme.light.get(name) !== value) lines.push(`  ${name}: ${value};`);
    }
    lines.push('}');
  }
  lines.push(
    '',
    '/*',
    ' * Geist aliases carry normal weight to avoid synthetic bold on weighted faces.',
    ' */',
    '@layer utilities {',
  );
  for (const alias of sortedKeys(FontFaces) as ThemeFontAlias[]) {
    const fallback = 'normal';
    lines.push(`  .font-pp-${kebab(alias)} { font-weight: var(${fontWeightVar(alias)}, ${fallback}); }`);
  }
  lines.push('}');
  lines.push(CSS_MARKER_END);
  return lines.join('\n');
}

export function renderGlobalCss(existing: string): string {
  const region = renderCssRegion();
  // Marker integrity (codex F-C review, finding 6): a duplicate/stale region
  // later in the cascade would regenerate byte-for-byte and pass --check
  // while its declarations win in the browser. Require EXACTLY one start and
  // one end marker, correctly ordered; reject duplicates, reversed pairs,
  // and dangling markers.
  const countOf = (needle: string) => existing.split(needle).length - 1;
  const startCount = countOf(CSS_MARKER_START);
  const endCount = countOf(CSS_MARKER_END);
  if (startCount === 0 && endCount === 0) {
    return existing.replace(/\s*$/, '\n\n') + region + '\n';
  }
  if (startCount !== 1 || endCount !== 1) {
    throw new Error(
      `global.css generated-region markers are malformed: ${startCount} start / ${endCount} end markers ` +
        `(expected exactly one of each) — repair the file by hand before regenerating`,
    );
  }
  const start = existing.indexOf(CSS_MARKER_START);
  const end = existing.indexOf(CSS_MARKER_END);
  if (end < start) {
    throw new Error('global.css generated-region markers are reversed (end marker before start marker)');
  }
  return existing.slice(0, start) + region + existing.slice(end + CSS_MARKER_END.length);
}

/**
 * The plain native var maps behind the generated module — exposed so tests
 * can compare the COMMITTED module exhaustively (every key, value, and
 * number-vs-string type, both schemes) against this in-memory source.
 * Native lengths are unitless numbers (px is a web-only unit here).
 */
export function buildNativeVarMaps(): Record<ColorScheme, Record<string, string | number>> {
  const sets = buildThemeVarSets();
  const out: Record<ColorScheme, Record<string, string | number>> = { light: {}, dark: {} };
  for (const scheme of SCHEMES) {
    for (const [name, value] of sets.invariant) {
      out[scheme][name] = value.endsWith('px') ? Number(value.slice(0, -2)) : value;
    }
    for (const [name, value] of sets.byScheme[scheme]) out[scheme][name] = value;
  }
  return out;
}

/** Native light/dark token maps. */
export function renderNativeVarsModule(): string {
  const maps = buildNativeVarMaps();
  const emitScheme = (scheme: ColorScheme): string =>
    Object.entries(maps[scheme])
      .map(([name, value]) => `    '${name}': ${typeof value === 'number' ? value : `'${value}'`},`)
      .join('\n');
  return [
    '// AUTO-GENERATED by `bun scripts/generate-theme-vars.ts` — DO NOT EDIT.',
    '// Shared light/dark tokens for the native root.',
    "import { vars } from 'nativewind';",
    '',
    'export const NativeThemeVars = {',
    '  light: vars({',
    emitScheme('light'),
    '  }),',
    '  dark: vars({',
    emitScheme('dark'),
    '  }),',
    '} as const;',
    '',
  ].join('\n');
}

/** Tailwind theme.extend scales (required by tailwind.config.js). */
export function renderScalesModule(): string {
  const colorTokens = sortedKeys(Colors.light);
  const slash: ReadonlySet<string> = new Set(SLASH_OPACITY_TOKENS);
  const colorEntries = colorTokens.map((token) => {
    const value = slash.has(token)
      ? `rgb(var(${colorVar(token)}-rgb) / <alpha-value>)`
      : `var(${colorVar(token)})`;
    return `    '${kebab(token)}': '${value}',`;
  });
  const hueEntries = sortedKeys(TokenHues.light).flatMap((symbol) => [
    `    'hue-${symbol.toLowerCase()}': 'var(${hueVar(symbol, 'fg')})',`,
    `    'hue-${symbol.toLowerCase()}-bg': 'var(${hueVar(symbol, 'bg')})',`,
  ]);
  const fontEntries = sortedKeys(FontFaces).map(
    // `pp-` prefix on purpose: bare alias keys would collide with Tailwind's
    // CORE fontWeight utilities (`font-medium`, `font-bold`) and silently
    // change their meaning.
    //
    // Plain string on purpose: Tailwind 3.4's fontFamily tuple drops every
    // second-element key except fontFeatureSettings/fontVariationSettings,
    // so a { fontWeight } there is a silent no-op. The alias weight is
    // emitted as explicit .font-pp-* rules in the generated global.css
    // region instead (see renderCssRegion).
    (alias) => `    'pp-${kebab(alias)}': 'var(${fontVar(alias)})',`,
  );
  const radiusEntries = [
    ...sortedKeys(Radii).map((key) => `    '${key}': 'var(${radiusVar(key)})',`),
  ];
  return [
    '// AUTO-GENERATED by `bun scripts/generate-theme-vars.ts` — DO NOT EDIT.',
    '// Tailwind theme.extend scales reading the generated `--pp-*` vars',
    '// (see global.css). Consumed by tailwind.config.js. CommonJS on purpose:',
    '// the Tailwind config is a CJS module.',
    'module.exports = {',
    '  colors: {',
    ...colorEntries,
    ...hueEntries,
    "    glow: 'var(--pp-glow)',",
    '  },',
    '  fontFamily: {',
    ...fontEntries,
    '  },',
    '  borderRadius: {',
    ...radiusEntries,
    '  },',
    '};',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

interface Output {
  file: string;
  content: string;
}

export function generateAll(): Output[] {
  const existingCss = fs.readFileSync(GLOBAL_CSS, 'utf8');
  return [
    { file: GLOBAL_CSS, content: renderGlobalCss(existingCss) },
    { file: NATIVE_VARS_OUT, content: renderNativeVarsModule() },
    { file: SCALES_OUT, content: renderScalesModule() },
  ];
}

function main(): void {
  const check = process.argv.includes('--check');
  const outputs = generateAll();
  let drift = 0;
  for (const { file, content } of outputs) {
    const rel = path.relative(ROOT, file);
    const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (check) {
      if (existing !== content) {
        drift++;
        console.error(`DRIFT: ${rel} does not match the generator output — run: bun scripts/generate-theme-vars.ts`);
      } else {
        console.log(`ok ${rel}`);
      }
    } else if (existing === content) {
      console.log(`unchanged ${rel}`);
    } else {
      fs.writeFileSync(file, content);
      console.log(`wrote ${rel} (${content.length} bytes)`);
    }
  }
  if (check && drift > 0) process.exit(1);
}

// Bun sets `import.meta.main`; the field isn't in the ambient ImportMeta type.
if ((import.meta as ImportMeta & { main?: boolean }).main) main();
