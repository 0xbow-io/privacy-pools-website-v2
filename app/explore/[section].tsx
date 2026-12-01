import { AppIcon } from '@/components/ui/app-icon';
import { useMemo } from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { useTheme } from '@/components/theme-provider';
import { PanelHeading, PanelSections, PANEL_PARAMS } from '@/components/home/explore-panel';
import { Header } from '@/components/ui/header';
import { effectiveSafeAreaInset, explorePageUsesAppHeader } from '@/services/header-nav';
import { phonePanelTarget } from '@/services/home-navigation';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useAccount } from 'wagmi';

/**
 * Full-page stack presentation of a data surface — `/explore/balances`,
 * `/explore/pools`, `/explore/activity`.
 *
 * The mobile bottom bar pushes these ON TOP of `/` (stack style), so the
 * browser/hardware back button pops home naturally — the drawer treatment
 * (`/?panel=…`) stays for desktop and deep links. Content is the exact same
 * `PanelSections` the drawers render; only the shell differs. The bottom bar
 * stays mounted over these pages (they are peers in the bar's navigation),
 * which is why the scroll content reserves useTabBarClearance().
 */
export default function ExploreSectionRoute() {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const tabClearance = useTabBarClearance();
  const rawInsets = useSafeAreaInsets();
  // DEV-553: web never pads for a reported system-bar inset (see effectiveSafeAreaInset).
  const insets = { top: effectiveSafeAreaInset(Platform.OS, rawInsets.top), bottom: effectiveSafeAreaInset(Platform.OS, rawInsets.bottom) };
  const { width } = useWindowDimensions();
  // DEV-553: on phone web this page is a peer of Shield in the bottom bar, so
  // it wears the same app header (logo, bell, Actions, chain, sync, theme)
  // rather than its own back button and title, flush with the top edge.
  const appHeader = explorePageUsesAppHeader(Platform.OS, width);
  const params = useLocalSearchParams<{ section?: string | string[] }>();
  const raw = Array.isArray(params.section) ? params.section[0] : params.section;
  const section = raw ? PANEL_PARAMS[raw] ?? null : null;
  const chainRouter = useChainRouter();
  const nonEvm = chainRouter.isSui || chainRouter.isStellar;
  const { isConnected } = useMultiChainWallet();
  const { identityMode, sessionAddress } = usePoolSession();
  const hasAccount = isConnected || (identityMode === 'key' && !!sessionAddress);
  // wagmi's own lifecycle: a boot restore goes connecting/reconnecting ->
  // connected, never through a settled "disconnected" (see
  // connect-balance-landing.tsx). Key sessions load synchronously.
  const { status: walletStatus } = useAccount();
  const walletSettling = walletStatus === 'connecting' || walletStatus === 'reconnecting';

  const goBack = useMemo(
    () => () => {
      // Pushed from home this pops back to `/`; on a cold deep link there is
      // no stack below, so land on home instead of a dead button.
      if (router.canGoBack()) router.back();
      else router.replace('/');
    },
    [router],
  );

  // `/explore/pools` used to be the pool directory. That page is gone (the
  // directory lives on /explore itself), so the old link lands there rather
  // than bouncing someone to the home page with no explanation.
  if (raw === 'pools') return <Redirect href="/explore" />;
  if (!section) return <Redirect href="/" />;
  // My balances / My activity left the phone bar (Ameen, QA 2026-10-25):
  // Portfolio carries both, so the old phone links land there (except where
  // phonePanelTarget keeps this page: Sui/Stellar, signed-out activity).
  const phoneTarget = appHeader && raw ? phonePanelTarget(raw as 'balances' | 'activity', { nonEvm, signedIn: hasAccount }) : null;
  if (phoneTarget) return <Redirect href={phoneTarget} />;
  // Cold load of /explore/activity on a phone while the wallet is still
  // restoring: the redirect target is not known yet, so render the empty
  // shell rather than the public feed and then jump to Portfolio (review of #32).
  if (appHeader && raw === 'activity' && !nonEvm && !hasAccount && walletSettling) {
    return <View className="flex-1 bg-background" />;
  }

  if (appHeader) {
    return (
      <View className="flex-1 overflow-hidden bg-background">
        <Header overlay />
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-[16px] pt-[79px]"
          // nw-keep(measured-or-inset): clearance for the floating bottom bar
          contentContainerStyle={{ paddingBottom: Math.max(tabClearance, 24) }}
        >
          <PanelSections section={section} onClose={goBack} />
        </ScrollView>
      </View>
    );
  }

  return (
    <>
      <View
        className="flex-1 bg-background"
        // nw-keep(measured-or-inset): runtime safe-area top inset
        style={{ paddingTop: Math.max(insets.top, Platform.OS === 'web' ? 10 : 0) }}
      >
        <View className="flex-row items-center gap-[10px] px-[16px] pb-[10px] pt-[6px]">
          <Pressable
            onPress={goBack}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Back"
            testID="explore-page-back"
            className="interaction-control h-[34px] w-[34px] items-center justify-center rounded-control border border-border-light"
          >
            {/* nw-keep(data-color): vector-icon sink */}
            <AppIcon name="arrow-left" size={18} color={colors.text} />
          </Pressable>
          <PanelHeading section={section} />
        </View>
        <ScrollView
          className="flex-1"
          contentContainerClassName="px-[16px] pt-[4px]"
          // nw-keep(measured-or-inset): clearance for the floating bottom bar
          contentContainerStyle={{ paddingBottom: Math.max(tabClearance, 24) }}
        >
          <PanelSections section={section} onClose={goBack} />
        </ScrollView>
      </View>
    </>
  );
}
