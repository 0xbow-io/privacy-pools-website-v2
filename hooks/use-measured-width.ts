import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Platform, type LayoutChangeEvent, type View } from 'react-native';

/** Use the mounted container's width before browser paint after a viewport change.
 * Observe container-only browser resizes directly. Native uses onLayout. */
export function useMeasuredWidth(estimatedWidth: number) {
  const element = useRef<View | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const [measuredWidth, setWidth] = useState(Platform.OS === 'web' ? estimatedWidth : 0);
  const observeWidth = useCallback(() => {
    const actual = (element.current as unknown as HTMLElement | null)?.offsetWidth;
    if (actual) setWidth(actual);
  }, []);
  const webObserver = Platform.OS === 'web' && typeof ResizeObserver !== 'undefined';
  const ref = useCallback((node: View | null) => {
    observer.current?.disconnect();
    element.current = node;
    if (webObserver && node) {
      observer.current = new ResizeObserver(([entry]) => {
        // The browser has already measured this box. Match the integer border-box
        // width from offsetWidth without another layout read on every resize.
        const width = entry?.borderBoxSize?.[0]?.inlineSize;
        if (width === undefined) observeWidth();
        else if (width > 0) setWidth(Math.round(width));
      });
      observer.current.observe(node as unknown as HTMLElement, { box: 'border-box' });
    }
  }, [observeWidth, webObserver]);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    observeWidth();
  }, [estimatedWidth, observeWidth]);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const actual = event.nativeEvent.layout.width;
    if (actual > 0) setWidth(actual);
  }, []);
  return { width: measuredWidth || estimatedWidth, ref, onLayout: webObserver ? undefined : onLayout };
}
