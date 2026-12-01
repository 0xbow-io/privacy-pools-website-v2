import type { ReactNode } from 'react';
import { View } from 'react-native';

export function DisclosureBody({ expanded, children }: { expanded: boolean; children: ReactNode }) {
  return expanded ? <View className="pt-[4px]">{children}</View> : null;
}
