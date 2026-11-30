import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

const preference = '(prefers-reduced-motion: reduce)';
let media: MediaQueryList | undefined;
function mediaQuery() {
  return media ??= typeof window === 'undefined' ? undefined : window.matchMedia?.(preference);
}

function webSnapshot() {
  return mediaQuery()?.matches ?? false;
}
function subscribeWeb(notify: () => void) {
  const query = mediaQuery();
  query?.addEventListener('change', notify);
  return () => query?.removeEventListener('change', notify);
}

const listeners = new Set<() => void>();
let nativeReduced = true;
let stopNative: (() => void) | undefined;
function subscribeNative(notify: () => void) {
  listeners.add(notify);
  if (!stopNative) {
    let acceptInitialRead = true;
    const publish = (value: boolean) => {
      if (nativeReduced === value) return;
      nativeReduced = value;
      listeners.forEach(listener => listener());
    };
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => {
      acceptInitialRead = false;
      publish(value);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (acceptInitialRead) publish(value);
    }).catch(() => {});
    stopNative = () => {
      acceptInitialRead = false;
      subscription.remove();
      nativeReduced = true;
    };
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      stopNative?.();
      stopNative = undefined;
    }
  };
}

const nativeSnapshot = () => nativeReduced;
const serverSnapshot = () => true;

/** All native motion consumers share one preference read and subscription. */
export function useReducedMotion() {
  return useSyncExternalStore(
    Platform.OS === 'web' ? subscribeWeb : subscribeNative,
    Platform.OS === 'web' ? webSnapshot : nativeSnapshot,
    serverSnapshot,
  );
}
