import { useState, type ComponentPropsWithRef } from 'react';
import { Platform, ScrollView } from 'react-native';

function AndroidRouteScrollView({ onScroll, showsVerticalScrollIndicator = true, ...props }: ComponentPropsWithRef<typeof ScrollView>) {
  const [scrolled, setScrolled] = useState(false);
  // Android flashes and fades the thumb after mounting a scrollable page.
  // Enable its normal indicator on the first scroll from any input device.
  // nw-keep(forwarded-style-contract): pass the route’s content styles, insets and ref to the native ScrollView.
  return <ScrollView {...props} showsVerticalScrollIndicator={showsVerticalScrollIndicator && scrolled}
    onScroll={scrolled || !showsVerticalScrollIndicator ? onScroll : event => {
      if (event.nativeEvent.contentOffset.y !== 0) setScrolled(true);
      onScroll?.(event);
    }} />;
}

export const RouteScrollView = Platform.OS === 'android' ? AndroidRouteScrollView : ScrollView;
