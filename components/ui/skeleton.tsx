import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SkulletBox, type SkulletBoxProps } from './skullet-box';

export function Skeleton({ radius = 4, ...props }: Omit<SkulletBoxProps, 'radius'> & { radius?: number }) {
  // nw-keep(forwarded-style-contract): forward the shared placeholder dimensions and accessibility props.
  return <SkulletBox {...props} radius={radius} />;
}

/** Present a group of decorative placeholders as one pending read. */
export function SkeletonGroup({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <View accessible accessibilityRole="progressbar" accessibilityLabel={label}>
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className={className}>
      {children}
    </View>
  </View>;
}
