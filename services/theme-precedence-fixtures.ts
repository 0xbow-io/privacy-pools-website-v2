import type { ColorScheme } from '@/constants/theme-data';
export interface ThemePrecedenceFixture {
  name: string; search: string; searchThrows?: boolean;
  stored?: Record<string,string>; storageThrows?: 'get'|'set'|'all';
  systemDark: boolean; expected: ColorScheme; expectedStored?: Record<string,string>;
}
export const THEME_PRECEDENCE_FIXTURES: ThemePrecedenceFixture[] = [
  {
    "name": "system light",
    "search": "",
    "systemDark": false,
    "expected": "light",
    "expectedStored": {}
  },
  {
    "name": "system dark",
    "search": "",
    "systemDark": true,
    "expected": "dark",
    "expectedStored": {}
  },
  {
    "name": "URL beats storage and persists",
    "search": "?color=light",
    "stored": {
      "ppv2_theme_preference": "dark"
    },
    "systemDark": true,
    "expected": "light",
    "expectedStored": {
      "ppv2_theme_preference": "light"
    }
  },
  {
    "name": "invalid URL uses saved preference",
    "search": "?color=blue",
    "stored": {
      "ppv2_theme_preference": "dark"
    },
    "systemDark": false,
    "expected": "dark"
  },
  {
    "name": "saved preference beats system",
    "search": "",
    "stored": {
      "ppv2_theme_preference": "light"
    },
    "systemDark": true,
    "expected": "light"
  },
  {
    "name": "invalid saved preference uses system",
    "search": "",
    "stored": {
      "ppv2_theme_preference": "blue"
    },
    "systemDark": true,
    "expected": "dark"
  },
  {
    "name": "broken reads do not affect URL",
    "search": "?color=dark",
    "storageThrows": "get",
    "systemDark": false,
    "expected": "dark"
  },
  {
    "name": "broken writes do not affect URL",
    "search": "?color=dark",
    "storageThrows": "set",
    "systemDark": false,
    "expected": "dark"
  },
  {
    "name": "broken storage uses system",
    "search": "",
    "storageThrows": "all",
    "systemDark": true,
    "expected": "dark"
  },
  {
    "name": "hostile location uses saved preference",
    "search": "?color=light",
    "searchThrows": true,
    "stored": {
      "ppv2_theme_preference": "dark"
    },
    "systemDark": false,
    "expected": "dark"
  },
  {
    "name": "retired design selection is ignored",
    "search": "?theme=1&color=dark",
    "stored": {
      "ppv2_design_variant": "2"
    },
    "systemDark": false,
    "expected": "dark",
    "expectedStored": {
      "ppv2_design_variant": "2",
      "ppv2_theme_preference": "dark"
    }
  }
];
