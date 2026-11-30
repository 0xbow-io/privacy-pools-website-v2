import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

// Three tiles and one open corner. Each move takes 248ms, then rests for
// 152ms. After twelve moves each tile is back at its original corner.
const MOVE_MS = 400;
const MOVE_COUNT = 12;
const SLIDE_FRACTION = 0.62;
const slideEase = Easing.bezier(0.4, 0, 0.16, 1);
const points = [[0, 0], [10, 0], [10, 10], [0, 10]] as const;
const stops = Array.from({ length: MOVE_COUNT + 1 }, (_, move) => move);
// Each tile keeps its own tone as it moves, including on tinted buttons.
const tiles = [1, 0.65, 0.34].map((opacity, start) => {
  let corner = start;
  const path = stops.map(move => {
    if (move > 0) {
      const empty = (4 - move % 4) % 4;
      if (corner === (empty + 3) % 4) corner = empty;
    }
    return points[corner];
  });
  return { x: path.map(p => p[0]), y: path.map(p => p[1]), opacity };
});
function slideClock(t: number) {
  const position = t * MOVE_COUNT;
  const move = Math.floor(position);
  return (move + slideEase(Math.min(1, (position - move) / SLIDE_FRACTION))) / MOVE_COUNT;
}

// The browser interpolates these transform keyframes on the compositor.
const frames = tiles.map(tile => stops.flatMap((move) => {
  const transform = `translate(${tile.x[move]}px, ${tile.y[move]}px)`;
  const end = { transform, offset: move / MOVE_COUNT };
  return move === 0 ? [{ ...end, easing: 'cubic-bezier(0.4, 0, 0.16, 1)' }] : [
    { transform, offset: (move - 1 + SLIDE_FRACTION) / MOVE_COUNT },
    { ...end, easing: 'cubic-bezier(0.4, 0, 0.16, 1)' },
  ];
}));

export function ProgressIndicator({ color, label }: { color?: string; label?: string }) {
  const container = useRef<View>(null);
  const reduced = useReducedMotion();
  const [clock] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    if (Platform.OS === 'web') {
      const node = container.current as unknown as HTMLElement | null;
      const animations = Array.from(node?.children ?? []).map((tile, i) =>
        tile.animate(frames[i], { duration: MOVE_COUNT * MOVE_MS, iterations: Infinity }));
      return () => animations.forEach(animation => animation.cancel());
    }
    const animation = Animated.loop(Animated.timing(clock, {
      toValue: MOVE_COUNT, duration: MOVE_COUNT * MOVE_MS, easing: slideClock,
      useNativeDriver: true, isInteraction: false,
    }));
    animation.start();
    return () => { animation.stop(); clock.setValue(0); };
  }, [clock, reduced]);

  return (
    <View ref={container} aria-hidden={!label} accessible={!!label} accessibilityRole={label ? "progressbar" : undefined} accessibilityLabel={label} className="h-[18px] w-[18px] shrink-0">
      {tiles.map((tile, index) => (
        <Animated.View key={index} className="absolute left-0 top-0 h-[8px] w-[8px] rounded-[2px] bg-text"
          // nw-keep(animated): only tile transforms change; reduced motion uses the resting positions.
          style={{ ...(color ? { backgroundColor: color } : {}), opacity: tile.opacity, transform: [
            { translateX: reduced || Platform.OS === 'web' ? tile.x[0] : clock.interpolate({ inputRange: stops, outputRange: tile.x }) },
            { translateY: reduced || Platform.OS === 'web' ? tile.y[0] : clock.interpolate({ inputRange: stops, outputRange: tile.y }) },
          ] }} />
      ))}
    </View>
  );
}
