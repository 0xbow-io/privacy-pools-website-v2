import { describe, expect, test } from 'bun:test';
import {
  THEME_PRECEDENCE_FIXTURES,
  type ThemePrecedenceFixture,
} from '../theme-precedence-fixtures';
import { resolveColorScheme } from '../theme-precedence';
import { applyRootThemeClasses } from '../theme-dom';
import { THEME_BOOTSTRAP_SCRIPT } from '../theme-bootstrap';

function makeStorage(fixture: ThemePrecedenceFixture) {
  const data: Record<string, string> = { ...(fixture.stored ?? {}) };
  const throws = fixture.storageThrows;
  return {
    data,
    getItem(key: string): string | null {
      if (throws === 'get' || throws === 'all') throw new Error('storage unavailable');
      return key in data ? data[key] : null;
    },
    setItem(key: string, value: string): void {
      if (throws === 'set' || throws === 'all') throw new Error('storage unavailable');
      data[key] = value;
    },
  };
}

/** Evaluate the inline bootstrap against a minimal fake browser environment. */
function runBootstrap(fixture: ThemePrecedenceFixture, initialClassName = '') {
  const storage = makeStorage(fixture);
  const documentElement = { className: initialClassName };
  const location = fixture.searchThrows
    ? Object.defineProperty({}, 'search', {
        get() {
          throw new Error('hostile location');
        },
      })
    : { search: fixture.search };
  const fakeWindow = {
    location,
    localStorage: storage,
    matchMedia: (query: string) => ({ matches: query.includes('dark') && fixture.systemDark }),
  };
  const fakeDocument = { documentElement };
  // The script is an IIFE referencing only `window` and `document`.
  new Function('window', 'document', THEME_BOOTSTRAP_SCRIPT)(fakeWindow, fakeDocument);
  return { documentElement, storage };
}

function classesOf(className: string): string[] {
  return className.split(/\s+/).filter(Boolean);
}

describe('theme precedence. Pure resolvers vs pre-paint bootstrap (shared fixtures)', () => {
  for (const fixture of THEME_PRECEDENCE_FIXTURES) {
    test(fixture.name, () => {
      // A. pure resolvers
      const pureStorage = makeStorage(fixture);
      const resolved = resolveColorScheme({
        getSearch: () => {
          if (fixture.searchThrows) throw new Error('hostile location');
          return fixture.search;
        },
        getItem: (k) => pureStorage.getItem(k),
        setItem: (k, v) => pureStorage.setItem(k, v),
        systemDark: fixture.systemDark,
      });
      expect(resolved).toEqual(fixture.expected);
      if (fixture.expectedStored) expect(pureStorage.data).toEqual(fixture.expectedStored);

      // B. bootstrap script — must land on the SAME scheme (via the
      // root classes it writes) and the SAME persistence side-effects.
      const { documentElement, storage } = runBootstrap(fixture);
      const classes = classesOf(documentElement.className);
      expect(classes.filter((c) => /^pp-v\d+$/.test(c))).toHaveLength(0);
      expect(classes.includes('dark')).toBe(fixture.expected === 'dark');
      if (fixture.expectedStored) expect(storage.data).toEqual(fixture.expectedStored);

      // C. the provider-side class algorithm agrees byte-for-byte with the
      // bootstrap output for a clean root.
      const el = { className: '' };
      applyRootThemeClasses(el, fixture.expected);
      expect(el.className).toBe(documentElement.className);
    });
  }
});

describe('root class management', () => {
  test('obsolete classes are removed, foreign classes survive repeated toggles', () => {
    const el={className:'pp-v2 pp-v4 dark keep-me'};
    applyRootThemeClasses(el,'light'); expect(el.className).toBe('keep-me');
    applyRootThemeClasses(el,'dark'); applyRootThemeClasses(el,'dark'); expect(el.className).toBe('keep-me dark');
    const fixture=THEME_PRECEDENCE_FIXTURES[0];
    expect(runBootstrap(fixture,'pp-v1 dark keep-me').documentElement.className).toBe('keep-me');
  });
  test('bootstrap works without storage or matchMedia', () => {
    const documentElement={className:''};
    new Function('window','document',THEME_BOOTSTRAP_SCRIPT)({location:{search:''}},{documentElement});
    expect(documentElement.className).toBe('');
  });
});
