import { NEUTRAL_CONTROL_FACE } from './action-card-styles';
import { AppIcon } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import type { ReactNode } from 'react';
import { forwardRef, useEffect, useRef, useState } from 'react';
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
    {arrow && (filter ? <FilterIndicator expanded={expanded} /> : <SelectorArrow expanded={expanded} />)}
  </Pressable>;
});

/** The Geist arrow marks an asset or pool picker. */
export function SelectorArrow({ expanded = false, compact = false, testID }: { expanded?: boolean; compact?: boolean; testID?: string }) {
  const glyph = `text-center text-[18px] leading-[24px] text-text ${compact ? 'w-[16px] font-pp-sans' : 'w-[20px] font-pp-sans-medium'}`;
  if (Platform.OS !== 'web') return <NativeMenuTurn expanded={expanded}><Text testID={testID} className={glyph}>↓</Text></NativeMenuTurn>;
  return <Text accessible={false} aria-hidden testID={testID}
    className={`menu-state-arrow ${expanded ? 'menu-state-arrow-open' : ''} ${glyph}`}>↓</Text>;
}

function NativeMenuTurn({ expanded, children }: { expanded: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(expanded ? 1 : 0));
  const previous = useRef(expanded);
  useEffect(() => {
    const changed = previous.current !== expanded;
    previous.current = expanded;
    const toValue = expanded ? 1 : 0;
    if (reduced || !changed) {
      turn.setValue(toValue);
      return;
    }
    const animation = Animated.timing(turn, {
      toValue, duration: 90, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true, isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [expanded, reduced, turn]);
  // nw-keep(animated): native dropdown rotation tracks the animated expansion value.
  return <Animated.View accessible={false} aria-hidden pointerEvents="none"
    style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] }}>{children}</Animated.View>;
}

export function FilterIndicator({ expanded, size = 16, color }: { expanded: boolean; size?: number; color?: string }) {
  const { colorScheme } = useTheme();
  const icon = <AppIcon name="chevron-down" size={size} color={color ?? Colors[colorScheme].textSecondary} />;
  if (Platform.OS !== 'web') return <NativeMenuTurn expanded={expanded}>{icon}</NativeMenuTurn>;
  return <View accessible={false} aria-hidden pointerEvents="none"
    className={`menu-state-arrow menu-state-chevron ${expanded ? 'menu-state-arrow-open' : ''}`}>{icon}</View>;
}
