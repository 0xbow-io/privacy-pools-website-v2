import { EmptyTransactionRow } from '@/components/pools/my-pools-onboarding';
import { RouteScrollView } from '@/components/ui/route-scroll-view';
import { PAGE_CONTENT_TOP_GAP } from '@/services/page-layout';
import { PageContent } from '@/components/ui/page-content';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, View, useWindowDimensions } from 'react-native';
import { Header } from '@/components/ui/header';
import { Footer } from '@/components/ui/footer';
import { Transactions } from '@/components/pools/transactions';
import { ProtocolTvlChart } from '@/components/stats/protocol-tvl-chart';
import { StatsSummary } from '@/components/stats/stats-summary';
import { StatsAssetCards } from '@/components/stats/stats-asset-cards';
import { useGlobalStatistics } from '@/hooks/use-global-statistics';

/**
 * Protocol Stats shares the app header and plain theme background with
 * the portfolio and pools pages.
 *
 * Everything on this page is REAL ASP data, from two endpoints:
 *   - `/global/public/statistics` (GlobalStatistics) → the summary tiles
 *   - `/:chainId/public/assets-stats` (AssetsStatsResponse) → the pool cards
 * There is no demo data on this page: the summary row was cut to the five
 * ASP-sourced figures, which retired the fabricated "Median deposit" tile.
 *
 * The read model is resolved ONCE here and passed down, so the two sections
 * share one derivation (and, via the provider's query key, one network call).
 *
 * The activity feed is the shared <Transactions mode="full" /> table, pinned
 * to the protocol-wide scope: /explore is a protocol page, so it opens on "All"
 * even for a connected wallet (everywhere else a connected wallet lands on
 * "My Transactions"). The scope is pinned to All and has no personal-scope switch. It opens on 3 rows with a "Show more" rather than the full
 * 25-row pager: on this page the feed is the last of three sections, and a
 * full table pushed the pools out of reach.
 */
export function StatsPageContent() {
  const tabClearance = useTabBarClearance();
  const stats = useGlobalStatistics();

  const [followingSectionsMounted, setFollowingSectionsMounted] = useState(false);
  const [screenReader, setScreenReader] = useState(false);
  const clipOffscreen = Platform.OS === 'android' && !screenReader;
  const { height } = useWindowDimensions();
  const followingSectionsY = useRef(Infinity);
  const directoryPending = stats.isAssetsLoading && !stats.assets.length;
  // The number of public rows is unknown on a cold read. Mount the following
  // sections together with the actual directory, or immediately on scroll or
  // keyboard access. Once mounted they keep their filters, focus and history.
  useEffect(() => {
    if (followingSectionsMounted) return;
    const ready = !directoryPending && Platform.OS !== 'android';
    if (!ready && followingSectionsY.current > height) return;
    const frame = requestAnimationFrame(() => setFollowingSectionsMounted(true));
    return () => cancelAnimationFrame(frame);
  }, [directoryPending, followingSectionsMounted, height]);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let subscribed = true;
    let receivedChange = false;
    const update = (enabled: boolean) => {
      if (!subscribed) return;
      setScreenReader(enabled);
      if (enabled) setFollowingSectionsMounted(true);
    };
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', enabled => {
      receivedChange = true;
      update(enabled);
    });
    void AccessibilityInfo.isScreenReaderEnabled().then(enabled => {
      if (!receivedChange) update(enabled);
    });
    return () => { subscribed = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    if (followingSectionsMounted || Platform.OS !== 'web') return;
    const reveal = (event: KeyboardEvent) => {
      if (event.key === 'Tab' || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f')) {
        setFollowingSectionsMounted(true);
      }
    };
    window.addEventListener('keydown', reveal);
    return () => window.removeEventListener('keydown', reveal);
  }, [followingSectionsMounted]);
  const showFollowingSections = followingSectionsMounted || (!directoryPending && Platform.OS !== 'android');
  return (
    <View className="flex-1 bg-background">
      <Header />
      <RouteScrollView removeClippedSubviews={clipOffscreen} className="flex-1" contentContainerClassName="grow px-[20px]"
        scrollEventThrottle={32}
        onScroll={followingSectionsMounted ? undefined : event => {
          const { contentOffset, layoutMeasurement } = event.nativeEvent;
          if (contentOffset.y + layoutMeasurement.height * 2 >= followingSectionsY.current) setFollowingSectionsMounted(true);
        }}
        // nw-keep(measured-or-inset): clearance for the floating bottom bar
        contentContainerStyle={{ paddingTop: PAGE_CONTENT_TOP_GAP, paddingBottom: 20 + tabClearance }}
      >
        <PageContent removeClippedSubviews={clipOffscreen} className="min-h-screen gap-[20px]">
          <StatsSummary stats={stats} />
          <StatsAssetCards stats={stats} clipOffscreen={clipOffscreen} />
          {!showFollowingSections && <View onLayout={event => {
            // A tall viewport or a small configured network can expose this
            // section even without scrolling. Its offset is within PageContent.
            followingSectionsY.current = event.nativeEvent.layout.y;
            if (followingSectionsY.current <= height) setFollowingSectionsMounted(true);
          }} />}
          {(!stats.totals.isTestnetScope || stats.chainId === 11155111) && <ProtocolTvlChart key={stats.totals.isTestnetScope ? stats.chainId : "mainnet"} stats={stats} visible={showFollowingSections} />}
          {showFollowingSections && <Transactions mode="full" activityCard fixedScope="all" initialRows={3} emptyState={<EmptyTransactionRow scope="all" />} />}
        </PageContent>
        {showFollowingSections && <Footer />}
      </RouteScrollView>
    </View>
  );
}
