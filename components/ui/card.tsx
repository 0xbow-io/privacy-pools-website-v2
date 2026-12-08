import { FilterIndicator } from '@/components/ui/selector-trigger';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { Pressable, Text, View, ViewProps } from 'react-native';
import { CARD_SHADOW } from './web-style-shims';

export const CARD_SURFACE = 'rounded-card border border-border bg-card-background';

export const CARD_CONTENT_INSET = 'px-[16px] min-[640px]:px-[24px]';

export const CARD_CONTENT_PADDING = `${CARD_CONTENT_INSET} pt-[16px] pb-[16px] min-[640px]:pt-[20px] min-[640px]:pb-[24px]`;

type CardProps = ViewProps & {
  ref?: React.Ref<View>;
  children: React.ReactNode;
  noPadding?: boolean;
  overflowVisible?: boolean;
};

export function Card({ children, style, className, noPadding, overflowVisible = false, ...props }: CardProps) {
  const { colorScheme } = useTheme();
  return (
    <View
      className={`${overflowVisible ? 'overflow-visible' : 'overflow-hidden'} ${CARD_SURFACE}${
        noPadding ? '' : ` ${CARD_CONTENT_PADDING}`
      }${className ? ` ${className}` : ''}`}
      // nw-keep(forwarded-style-contract): compose the theme shadow with caller layout styles.
      style={[CARD_SHADOW[colorScheme], style]}
      {...props}
    >
      {children}
    </View>
  );
}

/** Standard card heading. Layout belongs to the header; typography is shared. */
export function CardTitle({ children, level = 2 }: { children: React.ReactNode; level?: 2 | 3 | 4 | 5 | 6 }) {
  return <Text accessibilityRole="header" aria-level={level} className="font-pp-sans-medium text-[16px] leading-[20px] text-text-secondary">{children}</Text>;
}

export function CardHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View className="min-w-0 shrink">
    <CardTitle>{title}</CardTitle>
    {subtitle ? <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary">{subtitle}</Text> : null}
  </View>;
}

/** Counts share the title baseline but keep primary, regular-weight figures. */
export function CardCount({ children }: { children: React.ReactNode }) {
  return <Text className="font-pp-sans text-[16px] leading-[20px] text-text">{children}</Text>;
}

/** Toolbar titles share a baseline whether or not a filter/scope control is present. */
export const CARD_TOOLBAR_ROW = 'min-h-[32px] flex-row flex-wrap items-center content-center';
// Centering the title adds 6px on either side of its 20px line.
export const CARD_TOOLBAR_GAP = 'gap-[10px]';

/** Owns the title band and its clearance before a ledger's first control. */
export function LedgerHeadingRow({ children, disclosure = false, compactTop = false, summary = false, keepActionsInline = false }: { children: React.ReactNode; disclosure?: boolean; compactTop?: boolean; summary?: boolean; keepActionsInline?: boolean }) {
  return <View className={disclosure ? 'py-[6px]' : compactTop ? 'py-[7px]' : summary ? `pt-[14px] pb-[4px] ${keepActionsInline ? 'max-[540px]:pb-0' : ''}` : 'pt-[14px] pb-[10px]'}>
    <View className={`${keepActionsInline ? 'min-h-[32px] flex-row items-center' : CARD_TOOLBAR_ROW} justify-between gap-[12px]`}>{children}</View>
  </View>;
}

export function DisclosureChevron({ expanded, testID }: { expanded: boolean; testID?: string }) {
  const { colorScheme } = useTheme();
  return <View pointerEvents="none" testID={testID}
    className="h-[28px] w-[28px] shrink-0 items-center justify-center rounded-control interaction-control active:bg-selection-surface">
    {/* nw-keep(data-color): chevron uses the active theme's secondary text color. */}
    <FilterIndicator expanded={expanded} size={16} color={Colors[colorScheme].textSecondary} />
  </View>;
}

/** The whole header toggles; count and optional status stay inside its accessible name. */
export function CardDisclosureHeader({ title, count, detail, expanded, onPress, testID, label, inset = false }: {
  title: string; count?: number; detail?: React.ReactNode; expanded: boolean;
  onPress: () => void; testID: string; label?: string; inset?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? [title, count].filter(v => v != null).join(' ')}
    accessibilityState={{ expanded }} aria-expanded={expanded} onPress={onPress} testID={testID}
    hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
    className={inset ? "menu-option-focus justify-center" : "menu-option-focus justify-center px-[20px]"}>
    <LedgerHeadingRow disclosure>
      <View className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-[8px]">
        <CardTitle>{title}</CardTitle>
        {count != null && <CardCount>{count}</CardCount>}
      </View>
      {detail}
      <DisclosureChevron expanded={expanded} testID={`${testID}-arrow`} />
    </LedgerHeadingRow>
  </Pressable>;
}
