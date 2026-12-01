import { type IconName } from '@/components/ui/app-icon';

export type NativeBarTab = {
  key: 'card';
  icon: IconName;
  activeIcon: IconName;
  label: string;
  href: string;
};

/**
 * Bottom-bar tabs that exist only in the native app, each with its route.
 * Web has none; the native list lives in native-bar-tabs.native.ts so neither
 * the tabs nor their routes reach the web bundle.
 */
export const NATIVE_BAR_TABS: NativeBarTab[] = [];
