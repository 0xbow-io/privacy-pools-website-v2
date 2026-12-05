import { CONTROL_HEIGHT } from './action-card-styles';
import { FilterIndicator } from '@/components/ui/selector-trigger';
import { useState, type ReactNode } from 'react';
import { Pressable, Text, View, type ViewProps } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { MetricLabel } from './asset-ledger';
import { AppIcon } from './app-icon';

/** Shared recessed strip for aligned ledger headings and filter controls. */
export function LedgerHeader({ className = '', ...props }: ViewProps) {
  // nw-keep(forwarded-style-contract): callers supply measured column gaps and header handlers.
  return <View {...props} className={`relative z-[99999] flex-row flex-wrap items-center rounded-control bg-background-secondary px-[12px] py-[2px] overflow-visible ${className}`} />;
}

/** The column owns its width and alignment; every label shares the same line box. */
export function LedgerHeadingCell({ label, hint, className = '' }: { label: string; hint?: string; className?: string }) {
  return <View className={`min-h-[28px] justify-center ${className}`}><MetricLabel dense hint={hint}>{label}</MetricLabel></View>;
}

/** Keep filters within reach on phones without covering the first rows of data. */
export function LedgerFilterDisclosure({ children, label, activeCount, closeMenu }: {
  children: ReactNode; label: string; activeCount: number; closeMenu: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  return <View className="gap-[8px] z-[99999]">
    <LedgerFilterButton label={label} activeCount={activeCount} expanded={expanded} onPress={() => { closeMenu(); setExpanded(value => !value); }} />
    {expanded && children}
  </View>;
}

export function LedgerFilterButton({ label, activeCount, expanded, onPress }: {
  label: string; activeCount: number; expanded: boolean; onPress: () => void;
}) {
  const { colorScheme } = useTheme();
  const color = Colors[colorScheme].textSecondary;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }} aria-expanded={expanded} onPress={onPress}
    className={`interaction-control self-start ${CONTROL_HEIGHT} px-[10px] flex-row items-center gap-[6px] rounded-control`}>
    <AppIcon name="adjustments-horizontal" size={18} color={color} />
    <Text className="font-pp-sans-medium text-[14px] text-text-secondary">Filters{activeCount ? ` · ${activeCount}` : ''}</Text>
    <FilterIndicator expanded={expanded} size={16} color={color} />
  </Pressable>;
}
