// Native entry: preserve Reanimated registration alongside RN Animated.
import type { ComponentType } from 'react';
import Reanimated from 'react-native-reanimated';
import { cssInterop } from 'nativewind';
import './animated-interop';
export { AnimatedPressable } from './animated-interop';

type StyleTargets = ComponentType<{ style?: unknown; contentContainerStyle?: unknown }>;
cssInterop(Reanimated.View, { className: 'style' });
cssInterop(Reanimated.Text as StyleTargets, { className: 'style' });
cssInterop(Reanimated.ScrollView as StyleTargets, {
  className: 'style',
  contentContainerClassName: 'contentContainerStyle',
});
