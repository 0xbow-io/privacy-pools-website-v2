import { describe, expect, test } from 'bun:test';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Colors, FontFaces, Radii, TokenHues, Glow } from '../constants/theme-data';
import { CSS_MARKER_START, CSS_MARKER_END, generateAll, buildThemeVarSets, buildNativeVarMaps, renderCssRegion, renderGlobalCss, parseColor, validateSlashOpacityTokens, kebab } from './generate-theme-vars';
const ROOT = path.resolve(new URL('.', import.meta.url).pathname, '..');

test('all generated outputs match the source and are deterministic', () => {
  for (const {file,content} of generateAll()) expect(fs.readFileSync(file,'utf8')).toBe(content);
  expect(renderCssRegion()).toBe(renderCssRegion());
});

test('CSS resolves every current token in both schemes without numbered classes', () => {
  const css = fs.readFileSync(path.join(ROOT,'global.css'),'utf8');
  const block = (selector: string) => Object.fromEntries([...css.slice(css.indexOf(selector+' {')).split('}')[0].matchAll(/(--[\w-]+):\s*(.+);/g)].map(m=>[m[1],m[2]]));
  const light = block(':root');
  const dark = {...light,...block(':root.dark')};
  expect(css).not.toMatch(/\.pp-v\d|--pp-cr-/);
  for (const [scheme,values] of [['light',light],['dark',dark]] as const) {
    for (const [key,value] of Object.entries(Colors[scheme])) expect(values[`--pp-${kebab(key)}`]).toBe(value);
    for (const [key,value] of Object.entries(FontFaces)) expect(values[`--pp-font-${kebab(key)}`]).toBe(value);
    for (const [key,value] of Object.entries(Radii)) expect(values[`--pp-radius-${key}`]).toBe(`${value}px`);
    for (const [symbol,hue] of Object.entries(TokenHues[scheme])) for (const part of ['fg','bg'] as const) expect(values[`--pp-hue-${symbol.toLowerCase()}-${part}`]).toBe(hue[part]);
    expect(values['--pp-glow']).toBe(Glow[scheme]);
  }
  expect(light['--pp-button-primary']).toBe('#161616');
  expect(dark['--pp-button-primary']).toBe('#FFFFFF');
});

test('native output preserves every value and uses unitless radii', () => {
  const source=fs.readFileSync(path.join(ROOT,'constants/theme-vars.generated.ts'),'utf8');
  const expected=buildNativeVarMaps();
  for(const scheme of ['light','dark'] as const) {
    const block=new RegExp(`${scheme}: vars\\(\\{\\n([\\s\\S]*?)\\n  \\}\\)`).exec(source)!;
    expect(block).not.toBeNull();
    const actual=Object.fromEntries([...block[1].matchAll(/'(--[\w-]+)': (?:'([^']*)'|([\d.]+)),/g)].map(m=>[m[1],m[2]??Number(m[3])]));
    expect(actual).toEqual(expected[scheme]);
    expect(actual['--pp-radius-card']).toBe(16);
  }
});

test('Tailwind scales retain font weights, colours and only used radius names', () => {
  const scales=require('../constants/theme-scales.generated.js');
  expect(scales.colors.text).toBe('var(--pp-text)');
  expect(Object.keys(scales.borderRadius).sort()).toEqual(['card','control','inner','pill']);
  expect(Object.keys(scales.fontFamily)).toHaveLength(9);
  for(const alias of Object.keys(FontFaces)) expect(renderCssRegion()).toContain(`.font-pp-${kebab(alias)} { font-weight: var(--pp-fontw-${kebab(alias)}, normal); }`);
});

test('slash opacity rejects unknown, duplicate and alpha-bearing tokens', () => {
  expect(()=>validateSlashOpacityTokens(['not-a-token'])).toThrow(/not a color token/);
  expect(()=>validateSlashOpacityTokens(['accent','accent'])).toThrow(/duplicate/);
  expect(()=>buildThemeVarSets(['primarySoft'])).toThrow(/not opaque/);
  const sets=buildThemeVarSets(['background']);
  for(const scheme of ['light','dark'] as const) expect(sets.byScheme[scheme].get('--pp-background-rgb')).toMatch(/^\d+ \d+ \d+$/);
});

describe('color parser', () => {
  test('accepts the documented forms', () => {
    expect(parseColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseColor('#00daf8')).toEqual({ r: 0, g: 218, b: 248, a: 1 });
    expect(parseColor('#00daf880').a).toBeCloseTo(128 / 255, 5);
    expect(parseColor('#0009')).toEqual({ r: 0, g: 0, b: 0, a: 153 / 255 }); // #RGBA (minifier form)
    expect(parseColor('rgb(1, 2, 3)')).toEqual({ r: 1, g: 2, b: 3, a: 1 });
    expect(parseColor('rgba(0, 0, 0, 0.45)')).toEqual({ r: 0, g: 0, b: 0, a: 0.45 });
    expect(parseColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
  });
  test('rejects everything else', () => {
    for (const bad of ['hsl(0, 0%, 0%)', 'red', '#12345', 'rgb(300, 0, 0)', 'rgba(0,0,0)', 'var(--x)', '']) {
      expect(() => parseColor(bad)).toThrow();
    }
  });
});

describe('generated-region marker integrity (finding 6)', () => {
  const region = () => renderCssRegion();
  const directives = '@tailwind base;\n@tailwind components;\n@tailwind utilities;\n';

  test('well-formed file regenerates; empty file gets the region appended', () => {
    expect(renderGlobalCss(`${directives}\n${region()}\n`)).toContain(CSS_MARKER_START);
    expect(renderGlobalCss(directives)).toContain(CSS_MARKER_END);
  });

  test('duplicate stale region (two start+end pairs) is rejected', () => {
    const malformed = `${directives}\n${region()}\n\n${region()}\n`;
    expect(() => renderGlobalCss(malformed)).toThrow(/markers are malformed: 2 start \/ 2 end/);
  });

  test('duplicate start marker is rejected', () => {
    const malformed = `${directives}\n${CSS_MARKER_START}\n${region()}\n`;
    expect(() => renderGlobalCss(malformed)).toThrow(/malformed/);
  });

  test('dangling marker (start without end) is rejected', () => {
    const malformed = `${directives}\n${CSS_MARKER_START}\n:root { --pp-text: #000; }\n`;
    expect(() => renderGlobalCss(malformed)).toThrow(/malformed/);
  });

  test('reversed markers are rejected', () => {
    const malformed = `${directives}\n${CSS_MARKER_END}\nstale\n${CSS_MARKER_START}\n`;
    expect(() => renderGlobalCss(malformed)).toThrow(/reversed/);
  });
});
