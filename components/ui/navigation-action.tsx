import { BUTTON_HEIGHT } from './action-card-styles';
import { AppIcon } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
// nw-keep(forwarded-style-contract): preserve caller Pressable handlers, accessibility and native style props.
import { Pressable, Text, type PressableProps } from 'react-native';

/** A prominent card destination; quiet inline utilities keep using InlineAction.
 * alignEnd aligns the glyph with the content edge, retaining 12px padding + 1px focus border. */
export function NavigationAction({ label, alignEnd = false, expanded, ...props }: Omit<PressableProps, 'children' | 'className'> & { label: string; alignEnd?: boolean; expanded?: boolean }) {
  const { colorScheme } = useTheme();
  return <Pressable hitSlop={6} {...props} accessibilityRole="button" accessibilityLabel={props.accessibilityLabel ?? label}
    className={`${expanded === undefined ? 'directional-action ' : ''}interaction-surface ${BUTTON_HEIGHT} flex-row items-center justify-center gap-[10px] rounded-control border border-transparent interaction-focus-border px-[12px] ${alignEnd ? '-mr-[13px]' : ''}`}>
    <Text className="font-pp-sans-medium text-[16px] leading-[24px] text-text">{label}</Text>
    {expanded !== undefined ? <AppIcon name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={Colors[colorScheme].textSecondary} /> : <Text className="directional-action-arrow w-[20px] text-center font-pp-sans-medium text-[20px] leading-[24px] text-text" testID="navigation-action-arrow" accessible={false} aria-hidden>
      →
    </Text>}
  </Pressable>;
}

/** Inset back navigation with a full touch target and the shared Geist arrow. */
export function BackNavigationButton({ inline = false, ...props }: Omit<PressableProps, 'children' | 'className'> & { inline?: boolean }) {
  return <Pressable {...props} accessibilityRole="button" accessibilityLabel={props.accessibilityLabel ?? 'Go back'}
    className={`h-[44px] w-[44px] items-center justify-center rounded-control ${inline ? 'interaction-feedback menu-option-focus' : 'border border-control-border bg-background-secondary interaction-control'} interaction-focus-border`}>
    <Text accessible={false} aria-hidden className="font-pp-sans-medium text-[20px] leading-[24px] text-text">←</Text>
  </Pressable>;
}
