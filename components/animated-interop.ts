/** Register animated components before app rendering so NativeWind className styles reach them. */
import type { ComponentType } from 'react';
import { Animated, Pressable } from 'react-native';
import { cssInterop } from 'nativewind';

cssInterop(Animated.View, { className: 'style' });
// Cast: tsc chokes on Animated.Text's animated-prop union ("union type too
// complex to represent", TS2590) — the runtime registration only needs the
// component reference and its style prop names, so narrow the generic to
// just those. Behavior is probed, not typed.
type StyleTargets = ComponentType<{ style?: unknown; contentContainerStyle?: unknown }>;
cssInterop(Animated.Text as StyleTargets, { className: 'style' });
// Mirror NativeWind's own ScrollView mapping so the content container stays
// class-addressable on the animated variant too.
cssInterop(Animated.ScrollView as StyleTargets, {
  className: 'style',
  contentContainerClassName: 'contentContainerStyle',
});
/**
 * Animated Pressable — the one createAnimatedComponent in the app. Created here
 * so this module's registration and every consumer share one instance;
 * created at a call site it would be a different component type and its
 * classes would be dropped again.
 */
export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
cssInterop(AnimatedPressable as StyleTargets, { className: 'style' });
