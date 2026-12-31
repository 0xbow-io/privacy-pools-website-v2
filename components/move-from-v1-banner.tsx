import { usePathname, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { AppIcon } from '@/components/ui/app-icon';
import { useTheme } from '@/components/theme-provider';
import { MOVE_FROM_V1_ENABLED } from '@/config/v1-move';
import { Colors } from '@/constants/theme';
import { showsMoveBanner } from '@/services/v1-move/banner-routes';
import { v1MoveAvailable } from '@/services/v1-move/public-feed';

const AVAILABLE = MOVE_FROM_V1_ENABLED && Platform.OS === 'web' && v1MoveAvailable();

/**
 * Strip above the app that opens /move-from-v1. Shown to everyone, so it says
 * nothing about who has v1 deposits, and it makes no request. The app keeps the
 * same place in the tree with or without the strip, so a page change never
 * remounts it.
 */
export function MoveFromV1BannerFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { colorScheme } = useTheme();
  if (!AVAILABLE) return <>{children}</>;
  return (
    <View className="flex-1 bg-background">
      {showsMoveBanner(pathname) ? (
        <Pressable
          testID="move-from-v1-banner"
          accessibilityRole="link"
          className="interaction-action flex-row flex-wrap items-center justify-center gap-x-[12px] gap-y-[2px] bg-button-action px-[16px] py-[12px] active:bg-button-action-pressed"
          onPress={() => router.push('/move-from-v1')}
        >
          <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-button-action-text min-[541px]:text-[16px]">Have funds in v1?</Text>
          <View className="flex-row items-center gap-[4px]">
            <Text className="font-pp-sans-semi-bold text-[14px] leading-[20px] text-button-action-text underline min-[541px]:text-[16px]">Move them to v2</Text>
            {/* nw-keep(data-color): glyph color is a theme token into the AppIcon sink (no className path) */}
            <AppIcon name="arrow-right" size={16} color={Colors[colorScheme].buttonActionText} />
          </View>
        </Pressable>
      ) : null}
      <View className="flex-1">{children}</View>
    </View>
  );
}
