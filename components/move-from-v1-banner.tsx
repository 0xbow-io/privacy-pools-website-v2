import { Link, usePathname, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Text, View } from 'react-native';
import { V1_BANNER, v1BannerOn } from '@/config/v1-banner';
import { MOVE_FROM_V1_ENABLED } from '@/config/v1-move';
import { v1MoveAvailable } from '@/services/v1-move/public-feed';

const AVAILABLE = MOVE_FROM_V1_ENABLED && Platform.OS === 'web' && v1MoveAvailable();

/**
 * Strip above the app that leads to /move-from-v1. Shown to everyone, so it says
 * nothing about who has v1 deposits, and it makes no request. The app keeps the
 * same place in the tree with or without the strip, so a page change never
 * remounts it.
 */
export function MoveFromV1BannerFrame({ children }: { children: ReactNode }) {
  const on = v1BannerOn(usePathname());
  if (!AVAILABLE) return <>{children}</>;
  return (
    <View className="flex-1 bg-background">
      {on !== 'hidden' && (
        <View testID="move-from-v1-banner" aria-hidden={on === 'behind'} className={`bg-[#D00000] px-[16px] py-[12px] ${on === 'behind' ? 'pointer-events-none opacity-40' : ''}`}>
          <Text className="text-center font-pp-sans-semi-bold text-[14px] leading-[20px] text-white min-[541px]:text-[16px]">
            {V1_BANNER.map(({ text, href }) => href && on === 'shown'
              ? <Link key={text} className="underline" href={href as Href} target={href.startsWith('/') ? undefined : '_blank'} rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}>{text}</Link>
              : text)}
          </Text>
        </View>
      )}
      <View className="flex-1">{children}</View>
    </View>
  );
}
