import { NAVIGATION_SHADOW } from '@/components/ui/web-style-shims';
import { AppIcon, type IconName } from '@/components/ui/app-icon';
import { useMemo } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { NATIVE_BAR_TABS } from '@/services/native-bar-tabs';
import { TAB_BAR_TRACK_HEIGHT, tabBarBottomOffset } from '@/services/header-nav';

/** The bar's tabs: Shield (home), the three data surfaces, and "More". */
export type MobileNavTab = 'shield' | 'portfolio' | 'stats' | 'card' | 'more';

/**
 * "Explore": the /explore page. It carries the pool directory AND the protocol
 * figures, which is why the separate Explore-pools panel is gone.
 */
const STATS_TAB = { key: 'stats' as const, label: 'Explore' };

/**
 * Everything in the bar, in order: Shield, Portfolio, Explore, More (Ameen,
 * QA 2026-10-25). My balances and My activity left the bar: Portfolio holds
 * the positions and, below them, the collapsible "My transactions" feed.
 * "More" carries the remaining page navigation, so on a phone the bottom bar
 * is the whole navigation surface and the top bar can stay clean.
 */
const BAR_TABS: { key: MobileNavTab; label: string }[] = [
  // Shield first: it IS the home screen (the shield card), so the bar always
  // has a way back to `/` without reaching for the browser.
  { key: 'shield', label: 'Shield' },
  { key: 'portfolio', label: 'Portfolio' },
  STATS_TAB,
  // Native app only (Card); empty on web. See services/native-bar-tabs.
  ...NATIVE_BAR_TABS,
  // "More" over "Extra": it is the long-standing convention for a tab that
  // holds the overflow of a navigation bar, so it needs no learning.
  { key: 'more', label: 'More' },
];

/** The bar's tabs. The same set signed in or out: each one is a page. */
export function barTabsFor(_isConnected: boolean) {
  return BAR_TABS;
}

const TAB_ICONS: Record<MobileNavTab, IconName> = {
  shield: 'shield', portfolio: 'chart-pie', stats: 'compass', card: 'credit-card', more: 'dots',
};

const WEB = Platform.OS === 'web';

/** Compact navigation uses the same surface and selection hierarchy as other controls. */
export function ExploreTabBar({
  active,
  onSelect,
  isConnected = false,
}: {
  active: MobileNavTab | null;
  onSelect: (tab: MobileNavTab) => void;
  isConnected?: boolean;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const insets = useSafeAreaInsets();
  const bottom = tabBarBottomOffset(Platform.OS, insets.bottom);

  const tabs = useMemo(() => barTabsFor(isConnected), [isConnected]);

  // `active` can name a tab the bar no longer shows (connected, on
  // /explore/pools via the More menu): no selection rather than an incorrect one.
  const activeIndex = active ? tabs.findIndex((t) => t.key === active) : -1;

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel="Main navigation"
      className="absolute left-0 right-0 z-[900] items-center px-[16px]"
      // nw-keep(measured-or-inset): runtime safe-area bottom inset
      // nw-keep(platform-css): web-only position:fixed pins the bar to the viewport rather than the scrolled page
      style={[{ bottom }, WEB ? ({ position: 'fixed' } as object) : null]}
      pointerEvents="box-none"
    >
      {/* The fixed dock stays still while Android composites the moving screen beneath it. */}
      <View renderToHardwareTextureAndroid={Platform.OS === 'android'} className="w-full max-w-[460px] rounded-inner" style={NAVIGATION_SHADOW[colorScheme]}>
        {/* What you see is what you tap (Ameen, QA 2026-10-25): the jelly
            pill inflated past its slot and its drag gesture picked the tab,
            so a tap on the pill's visible edge landed on the neighbour. Each
            tab is now an equal-width Pressable and the highlight is drawn
            inside that same Pressable, so the two can never disagree. */}
        <View
          className="flex-row overflow-hidden rounded-inner border border-transparent p-[4px] gap-[4px]"
          // nw-keep(measured-or-inset): track height shared with the page clearance
          style={{ height: TAB_BAR_TRACK_HEIGHT }}
        >
          <View pointerEvents="none" className="absolute inset-0 rounded-inner"
            // nw-keep(data-color): keep an opaque dock behind the icons over scrolling content.
            style={{ backgroundColor: colors.cardBackground }} />
          <View pointerEvents="none" className="absolute inset-0 rounded-inner border"
            // nw-keep(data-color): a theme-relative edge separates the floating dock from cards.
            style={{ borderColor: colors.text, opacity: 0.12 }} />
          {tabs.map((tab, index) => {
            const selected = index === activeIndex;
            const label = tab.label;
            const color = selected ? colors.text : colors.textSecondary;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                aria-selected={selected}
                testID={`explore-tab-${tab.key}`}
                onPress={() => onSelect(tab.key)}
                className="group interaction-tab interaction-tab-dock h-full flex-1 basis-0 items-center justify-center rounded-control"
              >
                <View pointerEvents="none" className={`dock-selection absolute inset-x-[2px] inset-y-[4px] rounded-control ${selected ? 'bg-selection-surface' : 'bg-transparent group-active:bg-selection-surface'}`} />
                <AppIcon name={TAB_ICONS[tab.key]} size={18} color={color} />
                <Text
                  numberOfLines={1}
                  // nw-keep(data-color): label color is a runtime theme token
                  className="font-pp-sans-semi-bold text-[12px] leading-[16px]"
                  style={{ color }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
