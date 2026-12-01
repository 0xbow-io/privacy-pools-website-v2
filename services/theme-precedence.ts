/** Color scheme precedence: URL → saved preference → system. */
import type { ColorScheme } from '@/constants/theme-data';
export const THEME_PREFERENCE_KEY = 'ppv2_theme_preference';

export interface ThemePrecedenceEnv {
  /** URL query on web; empty on native. May throw. */
  getSearch(): string;
  /** Storage read — MAY THROW (private mode etc.); falls back gracefully. */
  getItem(key: string): string | null;
  /** Storage write — MAY THROW; falls back gracefully. */
  setItem(key: string, value: string): void;
  /** OS-level scheme at resolution time. */
  systemDark: boolean;
}

export function resolveColorScheme(env: ThemePrecedenceEnv): ColorScheme {
  let urlOverride: ColorScheme | null = null;
  try {
    const value = new URLSearchParams(env.getSearch()).get('color');
    urlOverride = value === 'light' || value === 'dark' ? value : null;
  } catch {
    urlOverride = null;
  }
  if (urlOverride) {
    try {
      env.setItem(THEME_PREFERENCE_KEY, urlOverride);
    } catch {
      // Non-fatal: the forced scheme still applies for the current session.
    }
    return urlOverride;
  }
  let stored: ColorScheme | null = null;
  try {
    const value = env.getItem(THEME_PREFERENCE_KEY);
    stored = value === 'light' || value === 'dark' ? value : null;
  } catch {
    stored = null;
  }
  if (stored) return stored;
  return env.systemDark ? 'dark' : 'light';
}
