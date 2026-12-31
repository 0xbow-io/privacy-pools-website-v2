import { Link, usePathname, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Text, View } from 'react-native';
import { AppIcon } from '@/components/ui/app-icon';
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
        <View testID="move-from-v1-banner" aria-hidden={on === 'behind'} className={`flex-row items-center justify-center gap-[10px] bg-[#F5C542] px-[16px] py-[12px] ${on === 'behind' ? 'pointer-events-none opacity-40' : ''}`}>
          {/* nw-keep(data-color): AppIcon takes a color prop, dark like the text */}
          <AppIcon name="alert-triangle" size={16} color="#171717" />
          <Text className="shrink font-pp-sans-medium text-[14px] leading-[20px] text-[#171717]">
            {V1_BANNER.map(({ text, href }) => !href ? text : on === 'behind'
              ? <Text key={text} className="font-pp-sans-semi-bold underline">{text}</Text>
              : <Link key={text} className="font-pp-sans-semi-bold underline" href={href as Href} target={href.startsWith('/') ? undefined : '_blank'} rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}>{text}</Link>)}
          </Text>
        </View>
      )}
      <View className="flex-1">{children}</View>
    </View>
  );
}
