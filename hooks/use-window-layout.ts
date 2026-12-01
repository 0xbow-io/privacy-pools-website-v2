import { useSyncExternalStore } from 'react';
import { Dimensions, Platform, useWindowDimensions, type ScaledSize } from 'react-native';
import { compactPhoneLayout } from '@/services/header-nav';

function subscribe(notify: () => void) {
  const subscription = Dimensions.addEventListener('change', notify);
  return () => subscription.remove();
}

const skipSubscription = () => () => {};

/** Select a stable layout value. Retained screens can stop listening until focused. */
function useSelectedLayout<T>(select: (size: ScaledSize) => T, observe = true): T {
  const read = () => select(Dimensions.get('window'));
  return useSyncExternalStore(observe ? subscribe : skipSubscription, read, read);
}

// Preserve the native dimension update during Fabric layout.
function useNativeLayout<T>(select: (size: ScaledSize) => T): T {
  return select(useWindowDimensions());
}

export const useWindowLayout = Platform.OS === 'web' ? useSelectedLayout : useNativeLayout;

export function useCompactPhoneLayout() {
  return useSelectedLayout(({ width }) => compactPhoneLayout(width));
}
