import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { Animated, Easing } from 'react-native';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { DEFAULT_COLORS } from 'skullet';

const NativeMode = createContext<'light' | 'dark'>('light');

// One native-driver clock for every visible skeleton. Nothing ticks between loads.
const phase = new Animated.Value(0);
const opacity = phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.45, 1] });
let subscribers = 0;
let animation: Animated.CompositeAnimation | undefined;
function subscribePulse() {
  if (++subscribers === 1) {
    animation = Animated.loop(Animated.timing(phase, {
      toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
  }
  return () => {
    if (--subscribers === 0) {
      animation?.stop();
      phase.setValue(0);
    }
  };
}

/** Geometry and accessible name shared with the web renderer. */
export type SkulletBoxProps = { width: number | '100%'; height?: number; radius: number; inline?: boolean; className?: string; testID?: string; accessibilityLabel?: string };
export function SkulletBox({ width, height, radius, className, testID, accessibilityLabel }: SkulletBoxProps) {
  const mode = useContext(NativeMode);
  const reduced = useReducedMotion();
  useEffect(() => reduced ? undefined : subscribePulse(), [reduced]);
  return <Animated.View className={className} testID={testID} accessible accessibilityRole="progressbar"
    accessibilityLabel={accessibilityLabel ?? 'Loading'}
    // nw-keep(third-party-style-api): use Skullet’s theme color and the caller’s reserved dimensions.
    style={{ opacity: reduced ? 1 : opacity, width, maxWidth: '100%', ...(height === undefined ? {} : { height }), flexShrink: 0, borderRadius: radius, backgroundColor: DEFAULT_COLORS[mode].base }} />;
}

export function SkeletonTheme({ mode, children }: { mode: 'light' | 'dark'; children: ReactNode }) {
  return <NativeMode.Provider value={mode}>{children}</NativeMode.Provider>;
}
