import type { ReactNode } from 'react';
import { Skeleton } from './skeleton';
import { Linking, Platform, Text, View } from 'react-native';

/** Inline source credit: retain the surrounding type metrics and underline. */
export function AttributionLink({ href, children }: { href: string; children: ReactNode }) {
  const linkProps = Platform.OS === 'web'
    ? ({ href, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } } as object)
    : { onPress: () => { void Linking.openURL(href); } };
  // nw-keep(platform-css): web hover and keyboard-focus pseudo states have no native equivalent.
  return <Text accessibilityRole="link"
    className={`text-text-secondary underline active:text-text ${Platform.OS === 'web' ? 'hover:text-text focus-visible:text-text' : ''}`}
    {...linkProps}>{children}</Text>;
}

export function ChartCaption({ children }: { children: ReactNode }) {
  return <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">{children}</Text>;
}

/** Keep the date together when a narrow card wraps its source credit. */
export function StatisticsAttribution({ date, loadingLabel, testnet = false, reserveOnly = false }: {
  date: string | null; loadingLabel: string; testnet?: boolean; reserveOnly?: boolean;
}) {
  return <View aria-hidden={reserveOnly} className={`flex-row flex-wrap items-center gap-x-[4px] ${reserveOnly ? 'opacity-0' : ''}`}>
    <ChartCaption>{reserveOnly ? '0xbow.io' : <AttributionLink href="https://0xbow.io">0xbow.io</AttributionLink>}{testnet ? ' testnet figures as of' : ' figures as of'}</ChartCaption>
    <View className="min-h-[20px] min-w-[128px] justify-center">
      {reserveOnly ? null : date ? <ChartCaption>{date}</ChartCaption>
        : <Skeleton width={100} height={10} accessibilityLabel={loadingLabel} />}
    </View>
  </View>;
}
