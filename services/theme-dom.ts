/** Apply light/dark on the root for body portals, removing obsolete theme classes. */
import type { ColorScheme } from '@/constants/theme-data';

export interface ClassNameElement {
  className: string;
}

export function applyRootThemeClasses(el: ClassNameElement, scheme: ColorScheme): void {
  const kept = el.className
    .split(/\s+/)
    .filter((c) => c !== '' && !/^pp-v\d+$/.test(c) && c !== 'dark');
  if (scheme === 'dark') kept.push('dark');
  el.className = kept.join(' ');
}
