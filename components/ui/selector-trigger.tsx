import { NEUTRAL_CONTROL_FACE } from './action-card-styles';
import { AppIcon } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import type { ReactNode } from 'react';
import { forwardRef, useEffect, useState } from 'react';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { Animated, Easing, Platform, Pressable, Text, View, type PressableProps } from 'react-native';
import { controlAriaState } from './control-accessibility';

/** Raised selector material for overview navigation and chain filters. */
export const SelectorTrigger = forwardRef<View, PressableProps & { children: ReactNode; arrow?: boolean; filter?: boolean; inline?: boolean; expanded?: boolean; className?: string }>(function SelectorTrigger({ children, arrow = true, filter = false, inline = false, expanded = false, className = '', ...props }, ref) {
  // nw-keep(forwarded-style-contract): preserve caller native Pressable props and styles.
  return <Pressable {...props} ref={ref} accessibilityRole="button" accessibilityState={{ expanded }} {...controlAriaState({ expanded })}
    className={`${inline
      ? 'menu-option-focus flex-row items-center rounded-control active:bg-control-pressed interaction-feedback min-h-[44px] min-w-0 shrink gap-[10px] px-[6px]'
      : `${NEUTRAL_CONTROL_FACE} gap-[8px]`} ${className}`}>
    {children}
    {arrow && (filter ? <FilterIndicator /> : <SelectorArrow expanded={expanded} />)}
  </Pressable>;
});

/** The Geist arrow marks an asset or pool picker. */
export function SelectorArrow({ expanded = false }: { expanded?: boolean }) {
  if (Platform.OS !== 'web') return <NativeSelectorArrow expanded={expanded} />;
  return <Text accessible={false} aria-hidden className={`menu-state-arrow ${expanded ? 'menu-state-arrow-open' : ''} w-[20px] text-center font-pp-sans-medium text-[18px] leading-[24px] text-text`}>↓</Text>;
}

function NativeSelectorArrow({ expanded }: { expanded: boolean }) {
  const reduced = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(expanded ? 1 : 0));
  useEffect(() => {
    const toValue = expanded ? 1 : 0;
    if (reduced) {
      turn.setValue(toValue);
      return;
    }
    const animation = Animated.timing(turn, {
      toValue, duration: 160, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [expanded, reduced, turn]);
  // nw-keep(animated): native dropdown rotation tracks the animated expansion value.
  return <Animated.Text accessible={false} aria-hidden className="w-[20px] text-center font-pp-sans-medium text-[18px] leading-[24px] text-text"
    style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>↓</Animated.Text>;
}

export function FilterIndicator({ size = 20, color }: { size?: number; color?: string }) {
  const { colorScheme } = useTheme();
  return <View accessible={false} aria-hidden pointerEvents="none">
    {/* A chevron, not the up-down selector, which reads as a sort control in a column heading. */}
    <AppIcon name="chevron-down" size={size} strokeWidth={2.5} color={color ?? Colors[colorScheme].textSecondary} />
  </View>;
}
