import { NAV_SEGMENT_FACE, NAV_SEGMENT_INTERACTION, NAV_SEGMENT_LABEL, NAV_SEGMENT_THUMB, NAV_SEGMENT_TRACK } from './navbar-segment-styles';
import { useLayoutEffect, useRef } from 'react';
import { Platform, Pressable, Text, View, type LayoutChangeEvent } from 'react-native';
import { useIsFocused } from 'expo-router';
/* ANIMATION STORYBOARD
 *   0ms  Selection moves directly to the destination.
 * 120ms  Thumb opacity settles 0.94 → 1, like the action widget.
 * Reduced motion and initial layout are immediate.
 */
const NAVBAR_SETTLE = { duration: 120, initialOpacity: 0.94, easing: 'ease-out' };


// Headers belong to their routes. A click carries its visual start across
// those instances so the incoming header continues the same animation.
let navigationMotion: { viewportWidth: number; href: string; startedAt: number } | undefined;

/** Same compositor timeline survives route-owned header mounts. */
function animateHighlight(pill: HTMLElement, motion: NonNullable<typeof navigationMotion>) {
  const { duration, initialOpacity, easing } = NAVBAR_SETTLE;
  const now = Number(document.timeline.currentTime ?? performance.now());
  if (now - motion.startedAt >= duration || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const animation = pill.animate([
    { opacity: initialOpacity },
    { opacity: 1 },
  ], { duration, easing });
  animation.startTime = motion.startedAt;
  return animation;
}

export function NavbarTabs({ items, pathname, viewportWidth, onNavigate, onLayout }: {
  items: { label: string; href: string }[];
  pathname: string;
  viewportWidth: number;
  onNavigate: (href: string) => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const focused = useIsFocused();
  const rowRef = useRef<View>(null);
  const pillRef = useRef<View>(null);
  const selected = items.find(item => item.href === pathname || (item.href === '/' && !pathname)
    || (item.href !== '/' && pathname.startsWith(item.href)))?.href;
  const layoutKey = items.map(item => item.href).join('|');

  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !focused) return;
    const row = rowRef.current as unknown as HTMLElement | null;
    const pill = pillRef.current as unknown as HTMLElement | null;
    if (!row || !pill) return;
    const buttons = Array.from(row.querySelectorAll<HTMLElement>('[data-testid^="navbar-item-"]'));
    const button = buttons.find(button => button.dataset.testid === `navbar-item-${selected}`);
    const target = button?.getBoundingClientRect();
    if (!target?.width) { pill.style.opacity = '0'; return; }
    let left = target.left - row.getBoundingClientRect().left;
    let width = target.width;
    Object.assign(pill.style, { left: `${left}px`, width: `${target.width}px`, opacity: '1', transformOrigin: 'left center' });
    const motion = navigationMotion;
    let animation: Animation | undefined;
    pill.getAnimations().forEach(previous => previous.cancel());
    if (motion && motion.href === selected && motion.viewportWidth === viewportWidth) {
      animation = animateHighlight(pill, motion);
    }
    const cancelMotion = () => animation?.cancel();
    // Font loading can change label widths after the route commits. Follow
    // that layout directly rather than leaving the highlight on stale metrics.
    const observer = new ResizeObserver(() => {
      const next = button!.getBoundingClientRect();
      const nextLeft = next.left - row.getBoundingClientRect().left;
      if (!next.width || (Math.abs(nextLeft - left) < 0.5 && Math.abs(next.width - width) < 0.5)) return;
      cancelMotion();
      left = nextLeft;
      width = next.width;
      Object.assign(pill.style, { left: `${left}px`, width: `${width}px` });
    });
    observer.observe(row);
    observer.observe(button!);
    return () => {
      cancelMotion();
      observer.disconnect();
    };
  }, [focused, selected, viewportWidth, layoutKey]);

  return (
    <View ref={rowRef} testID="navbar-tabs" accessibilityRole="tablist" accessibilityLabel="Page navigation" onLayout={onLayout}
      className={`relative ${items.length ? NAV_SEGMENT_TRACK : ''}`}>
      {items.length > 0 && Platform.OS === 'web' && <View ref={pillRef} testID="navbar-highlight" pointerEvents="none"
        className={`absolute bottom-[4px] left-0 top-[4px] opacity-0 ${NAV_SEGMENT_THUMB}`} />}
      {items.map(item => {
        const active = item.href === selected;
        return <Pressable key={item.href} testID={`navbar-item-${item.href}`}
          accessibilityRole="tab" accessibilityState={{ selected: active }} aria-selected={active}
          className={`${NAV_SEGMENT_FACE} ${NAV_SEGMENT_INTERACTION} relative z-[99999] gap-[4px] px-[16px] ${
            active && Platform.OS !== 'web' ? NAV_SEGMENT_THUMB : ''}`}
          onPress={() => {
            if (Platform.OS === 'web' && !active) {
              const pill = pillRef.current as unknown as HTMLElement | null;
              const row = rowRef.current as unknown as HTMLElement | null;
              const rect = pill?.getBoundingClientRect();
              const destination = Array.from(row?.querySelectorAll<HTMLElement>('[data-testid^="navbar-item-"]') ?? [])
                .find(button => button.dataset.testid === `navbar-item-${item.href}`)?.getBoundingClientRect();
              navigationMotion = rect?.width ? { viewportWidth,
                href: item.href, startedAt: Number(document.timeline.currentTime ?? performance.now()) } : undefined;
              if (pill && row && destination?.width && navigationMotion) {
                pill.getAnimations().forEach(previous => previous.cancel());
                Object.assign(pill.style, { left: `${destination.left - row.getBoundingClientRect().left}px`, width: `${destination.width}px` });
                animateHighlight(pill, navigationMotion);
              }
            }
            onNavigate(item.href);
          }}>
          <Text className={`${NAV_SEGMENT_LABEL} ${active ? 'text-text' : 'text-text-secondary'}`}>{item.label}</Text>
        </Pressable>;
      })}
    </View>
  );
}
