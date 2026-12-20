import { RouteScrollView } from '@/components/ui/route-scroll-view';
import { useWindowLayout } from '@/hooks/use-window-layout';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { AppIcon } from '@/components/ui/app-icon';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { LANDING_HERO } from '@/config/landing-hero';
import { LayoutTransition } from './layout-transition';
import { showBottomNav, TAB_BAR_CONTENT_GAP } from '@/services/header-nav';
import { actionHubFitScale, actionHubScaledHeight } from '@/services/action-hub-fit';
import { Suspense, lazy, memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, type ScrollView, Text, View, type ViewStyle } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { rememberHomeLocation } from '@/services/home-navigation';
import { useAutoConnectWallet } from '@mysten/dapp-kit';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';

import { usePoolSession } from '@/hooks/use-pool-session';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { Header } from '@/components/ui/header';
import { Footer } from '@/components/ui/footer';

import { HeroHeading } from '@/components/home/hero-heading';
import { LandingEntranceStyles } from '@/components/home/landing-entrance';
import { ActionHub } from '@/components/home/action-hub';
import { HubErrorBoundary } from '@/components/home/hub-error-boundary';
import { LatestActivity } from '@/components/home/latest-activity';
import { HomePools } from '@/components/home/home-pools';
import { StatBand } from '@/components/home/stat-band';
import { PaymentRequestsCard } from '@/components/payment-requests-card';
import { MyPoolsSections } from '@/components/home/explore-panel';
import { RegistrationStatusCard } from '@/components/home/registration-status-card';
import {
  CENTERED_MAX_WIDTH,
  EMPTY_SELECTION,
  ExplorePanelProvider,
  SPLIT_GAP,
  SPLIT_LEFT_WIDTH,
  SPLIT_MAX_WIDTH,
  SPLIT_MIN_WIDTH,
  type ExplorePanelSurface,
  type PanelSelection,
  type SelectAssetInput,
} from '@/components/home/explore-panel-context';
import { getUiParam, subscribeUiUrl } from '@/components/ui-url-events';

// Keep the editorial content out of the initial transaction bundle.
const FrontPage = lazy(() =>
  import('@/components/home/front-page').then((m) => ({ default: memo(m.FrontPage) })),
);

/**
 * Fade in each new section with a small rise. Reduced motion shows it immediately.
 */
function FadeSwap({ swapKey, className, children }: { swapKey: string; className?: string; children: React.ReactNode }) {
  return (
    <FadeSwapInner key={swapKey} className={className}>
      {children}
    </FadeSwapInner>
  );
}

function FadeSwapInner({ className, children }: { className?: string; children: React.ReactNode }) {
  const [anim] = useState(() => new Animated.Value(0));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (reduced) {
      anim.setValue(1);
      return;
    }
    const animation = Animated.timing(anim, {
      toValue: 1,
      duration: 280,
      easing: Easing.bezier(0.32, 0, 0.2, 1),
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [anim, reduced]);
  if (Platform.OS === 'web') return <View className={`home-swap-enter ${className ?? ''}`}>{children}</View>;
  return (
    // nw-keep(animated): mount-keyed fade/rise for the focus swap (time-based but one-shot on swap, instant under prefers-reduced-motion)
    <Animated.View
      className={className}
      style={{
        opacity: anim,
        transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

/**
 * Where the stuck action column parks: clear of the overlay Header, which the
 * scroll container already allows for with its `pt-[95px]` content padding.
 * Sticky offsets are measured from the SCROLL PORT, not from that padding, so
 * this repeats the 95 rather than adding to it.
 */
const STICKY_HUB_TOP = 95;
/** Breathing room below the stuck column before it is judged too tall to pin. */
const STICKY_HUB_BOTTOM_GAP = 24;
// `position: sticky` is not in React Native's ViewStyle. It is real on the web,
// which is the only platform this is applied on: see `stickyHub`.
const STICKY_HUB_STYLE = {
  position: 'sticky',
  top: STICKY_HUB_TOP,
  alignSelf: 'flex-start',
  overflowY: 'auto',
  overflowAnchor: 'none',
  scrollbarWidth: 'none',
} as unknown as ViewStyle;

export function HomeScreen() {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const router = useRouter();
  const focused = useIsFocused();
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !focused) return;
    const rememberLocation = () => {
      // Inactive stack/tab screens stay mounted; remember only this route.
      if (window.location.pathname !== '/') return;
      rememberHomeLocation(window.location);
    };
    rememberLocation();
    return subscribeUiUrl(rememberLocation);
  }, [focused]);

  // Use the same active wallet state as the app, including Sui. Account-key
  // sessions also enter the working surface without connecting a wallet.
  const { isConnected, isReconnecting } = useMultiChainWallet();
  const { sessionAddress, identityMode, keysReady } = usePoolSession();
  const hasAccount = isConnected || !!sessionAddress;
  // A cached address reserves the form's layout during reconnect. Wait for
  // confirmation before mounting personal content unless the session is live.
  const showAccountCards = Platform.OS !== 'web' || (hasAccount && (!isReconnecting || identityMode === 'key' || keysReady));
  const deferredAccount = useDeferredValue(showAccountCards);
  // Remember the initial visit only for entrance motion; it
  // must never override the current account when deciding what is visible.
  const [landingVisit, setLandingVisit] = useState(() => Platform.OS === 'web' && !hasAccount
    && typeof document !== 'undefined' && !document.documentElement.hasAttribute('data-landing-hero'));
  // The stack keeps Home mounted but hides it with display:none. Browsers
  // restart CSS animations when that ancestor becomes visible again.
  // Retire the entrance before committing a departure, even mid-animation.
  if (landingVisit && !focused) setLandingVisit(false);
  const scrollAccount = useRef(hasAccount);
  useLayoutEffect(() => {
    if (scrollAccount.current === hasAccount) return;
    scrollAccount.current = hasAccount;
    if (Platform.OS !== 'web') return;
    // The story is added/removed in this commit. Smooth scrolling here fights
    // the new page height and leaves the form moving beneath the header.
    const scroller = scrollViewRef.current?.getScrollableNode?.() as HTMLElement | undefined;
    if (!scroller) return;
    const reset = () => scroller.scroll({ top: 0, behavior: 'instant' });
    reset();
    // Wallet dialog focus restoration and an in-flight story scroll can
    // finish after the session commit. Settle once after that cleanup.
    const frame = requestAnimationFrame(reset);
    return () => cancelAnimationFrame(frame);
  }, [hasAccount]);
  // Clear legacy onboarding links on engagement. The intro parameter never
  // overrides a connected account's working surface.
  const [introForced, setIntroForced] = useState(
    () => Platform.OS === 'web' && typeof window !== 'undefined'
      && new URL(window.location.href).searchParams.get('intro') === 'true',
  );
  const dismissIntro = useCallback(() => {
    setIntroForced(false);
    // Clear the param in BOTH url layers: raw history (the visible URL) and
    // Expo Router's param state — a later shallow setParams({action}) would
    // otherwise merge the stale `intro` back in and a reload resurrects it.
    // The router rebuild strips raw-history-only params (panel/tx/connect),
    // so carry every OTHER live param through, same as the hub tabs do.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('intro');
      router.setParams({ intro: undefined, ...Object.fromEntries(url.searchParams) });
      if (new URL(window.location.href).searchParams.get('intro') !== null) {
        window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      }
    } else {
      router.setParams({ intro: undefined });
    }
  }, [router]);
  const [heroHeight, setHeroHeight] = useState(0);
  const [heroAnim] = useState(() => new Animated.Value(hasAccount ? 0 : 1));

  const { width: viewportWidth, height: viewportHeight } = useWindowLayout(size => size, focused);
  const canSplit = Platform.OS === 'web' && viewportWidth >= SPLIT_MIN_WIDTH;
  const splitMounted = canSplit && hasAccount;

  // Measured width of the data column. The tables inside pick their column
  // count from THIS rather than the window — see explore-panel-context.
  const [panelWidth, setPanelWidth] = useState(() => splitMounted ? Math.min(viewportWidth - 40, SPLIT_MAX_WIDTH) - SPLIT_LEFT_WIDTH - SPLIT_GAP : Math.min(viewportWidth - 40, CENTERED_MAX_WIDTH));

  // Share asset selection between the cards and action widget.
  const [selection, setSelection] = useState<PanelSelection>(EMPTY_SELECTION);
  const selectAsset = useCallback((next: SelectAssetInput) => {
    setSelection({
      assetSymbol: next.assetSymbol,
      poolId: next.poolId ?? null,
      chainId: next.chainId ?? null,
    });
  }, []);
  const panelSurface: ExplorePanelSurface = splitMounted ? 'split' : 'page';

  const tabClearance = useTabBarClearance();
  const showTabBar = showBottomNav(viewportWidth);
  const containerMaxWidth = splitMounted ? SPLIT_MAX_WIDTH : CENTERED_MAX_WIDTH;

  const scrollViewRef = useRef<ScrollView | null>(null);
  const reducedMotion = useReducedMotion();
  const frontAction = useCallback(
    (tab: 'shield' | 'send' | 'swap' | 'request' | 'withdraw') => {
      const livePanel = Platform.OS === 'web' && typeof window !== 'undefined' ? getUiParam('panel') : null;
      router.setParams(livePanel ? { action: tab, panel: livePanel } : { action: tab });
      scrollViewRef.current?.scrollTo({ y: 0, animated: false });
    },
    [router],
  );
  const explorePools = useCallback(() => router.push('/explore'), [router]);
  const pendingStoryScroll = useRef(false);
  const scrollToStory = useCallback(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const scroller = scrollViewRef.current?.getScrollableNode?.() as HTMLElement | undefined;
    if (!scroller) return;
    const act = scroller.querySelector('[data-testid="front-act-1"]');
    pendingStoryScroll.current = !act;
    if (!act) return;
    const y = act.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    // The phone section has only 32px of top padding. Leave its heading
    // 12px below the 67px overlay header, just like the top of the page.
    const inset = viewportWidth <= 540 ? 79 - 32 : 24;
    scrollViewRef.current?.scrollTo({ y: Math.max(0, y - inset), animated: !reducedMotion });
  }, [reducedMotion, viewportWidth]);

  const onStoryReady = useCallback(() => {
    if (pendingStoryScroll.current) scrollToStory();
  }, [scrollToStory]);

  // Typing an amount means the user is ACTING, not browsing: on web the page
  // reduces to the form — the marketing (headline, story, scroll hint) steps
  // aside and so does the resting below-fold (activity, crowd numbers, pools)
  // — then all of it comes back on blur. Driven by the amount input's own
  // focus/blur pair, NOT onEngage, which also fires from button presses that
  // never blur. The blur is debounced a beat so tapping a token pill (input
  // blur -> press) does not flash the swap.
  const [inputFocused, setInputFocused] = useState(false);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // How tall the page must stay while typing, in px: the viewport plus wherever
  // the visitor had scrolled to when they reached for the field. A viewport's
  // worth is NOT enough — the resting landing scrolls for thousands of pixels,
  // the focused one for about a hundred, so any real scroll offset would still
  // be clamped and replayed as a slide. Measured at the moment of focus,
  // because that is the only moment the old height still exists.
  const [focusFloorPx, setFocusFloorPx] = useState(0);
  const onHubInputFocus = useCallback(() => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    if (Platform.OS === 'web') {
      const scroller = scrollViewRef.current?.getScrollableNode?.() as HTMLElement | undefined;
      if (scroller) setFocusFloorPx(scroller.clientHeight + scroller.scrollTop);
    }
    setInputFocused(true);
  }, []);
  const onHubInputBlur = useCallback(() => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    blurTimerRef.current = setTimeout(() => {
      setInputFocused(false);
      setFocusFloorPx(0);
    }, 160);
  }, []);
  useEffect(() => () => {
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
  }, []);
  // Navigating away keeps this route mounted, so a field left focused would
  // hold the page in typing mode until the visitor came back and blurred it.
  useEffect(() => {
    if (focused) return;
    if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
  }, [focused]);
  if ((!focused || hasAccount) && (inputFocused || focusFloorPx !== 0)) {
    setInputFocused(false);
    setFocusFloorPx(0);
  }

  // The headline, story and wide layout share one visibility decision. A
  // button press cannot permanently fold only the headline, and a restored
  // session follows the same rules as a wallet connected during this visit.
  // A direct action link opens the form. Switching tabs on a regular landing
  // visit keeps the existing layout.
  const suiRestore = useAutoConnectWallet();
  const stellarWallet = useStellarWallet();
  const restoring = Platform.OS === 'web' && (stellarWallet.restoring || suiRestore === 'idle');
  const [openedWithAction] = useState(() => !!getUiParam('action'));
  const directAction = openedWithAction && !!getUiParam('action');
  const hideHero = hasAccount || restoring || directAction || splitMounted || inputFocused;
  const marketingSlot = Platform.OS === 'web' && !hideHero;
  const landingHero = marketingSlot;
  // The notice above the scroll port can wrap. Size the landing and sticky
  // column against the actual port, including on a phone in landscape.
  const portHeight = Platform.OS === 'web' && typeof CSS !== 'undefined' && CSS.supports('height', '100cqh') ? '100cqh' : '100dvh';
  const landingMinHeight = landingHero ? `calc(${portHeight} - ${showTabBar ? 79 + tabClearance : 95}px)` : undefined;
  useLayoutEffect(() => {
    if (!focused || !marketingSlot) pendingStoryScroll.current = false;
  }, [focused, marketingSlot]);
  const landingWide = landingHero && viewportWidth >= 1024;
  // Center against a reference slot, independent of wallet count or form
  // height. A tall form can grow downward and the scroll view still contains it.
  // Above the mobile dock, let the hint consume the remaining space instead
  // of reserving a desktop-sized slot that can push it behind navigation.
  const landingSlotHeight = showTabBar ? undefined
    : `clamp(0px, ${portHeight} - ${landingWide ? 247 : 400}px, 600px)` as ViewStyle['minHeight'];
  // The wide slot caps at 600px plus 247px for header, footer and gutters.
  const landingTopInset = landingWide ? `max(0px, (${portHeight} - 847px) / 2)` as ViewStyle['paddingTop'] : undefined;
  // Native fills the space below the signed-out form with pool summaries.
  const showPoolSummaries = Platform.OS !== 'web' && !splitMounted && !hasAccount;
  // The one state this rule is about: the web landing, signed out, no panel,
  // field focused. `inputFocused` on its own is NOT that — it is also true for
  // a signed-in page, an open split panel and every native screen, none of
  // which hide anything on focus and so must keep their own height.
  const focusedLanding = Platform.OS === 'web' && !hasAccount && !splitMounted && inputFocused;

  useEffect(() => {
    if (reducedMotion || Platform.OS === 'web') {
      heroAnim.setValue(hideHero ? 0 : 1);
      return;
    }
    if (hideHero) {
      // Spring into focus mode: the hero folds away while the action card
      // grows to full size with a soft iPhone-style overshoot.
      Animated.spring(heroAnim, {
        toValue: 0,
        tension: 50,
        friction: 10,
        // JS driver: height + margin can't ride the native driver.
        useNativeDriver: false,
      }).start();
    } else {
      Animated.timing(heroAnim, {
        toValue: 1,
        duration: 450,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }).start();
    }
  }, [hideHero, heroAnim, reducedMotion]);

  // Fit the action widget on shorter desktop viewports. Phones scroll normally.
  const hubFrameRef = useRef<View>(null);
  const [hubHeight, setHubHeight] = useState(0);
  const [hubTop, setHubTop] = useState(0);
  const hubFitEnabled = Platform.OS === 'web' && !showTabBar && !splitMounted;
  useLayoutEffect(() => {
    if (!hubFitEnabled || typeof window === 'undefined') return;
    const node = hubFrameRef.current as unknown as HTMLElement | null;
    if (typeof node?.getBoundingClientRect !== 'function') return;
    // The FRAME carries no transform (the scale sits on its child), so its top
    // edge is still the natural one even while the widget is shrunk. Measuring
    // the scaled node instead would feed the output back into the input.
    setHubTop(Math.max(0, Math.round(node.getBoundingClientRect().top)));
  }, [hubFitEnabled, viewportHeight, viewportWidth, hubHeight, hasAccount, splitMounted, hideHero]);
  // Keep one scale for a desktop layout as tabs change. The tallest observed
  // active card determines that scale; the current card determines reserved space.
  // A viewport, account or split-view change starts a new layout.
  const hubFitKey = `${hasAccount}:${splitMounted}:${viewportWidth}:${viewportHeight}`;
  const [hubPeak, setHubPeak] = useState<{ key: string; height: number }>({ key: '', height: 0 });
  const onHubTargetHeight = useCallback((height: number) => {
    setHubHeight(height);
    setHubPeak((previous) => (previous.key === hubFitKey
      ? (height > previous.height ? { key: hubFitKey, height } : previous)
      : { key: hubFitKey, height }));
  }, [hubFitKey]);
  // A peak recorded under a different layout says nothing about this one, so
  // it is ignored rather than carried over, and the live height stands in
  // until the hub reports a target under this layout.
  // Keep the desktop action column anchored as its disclosures grow. A tall
  // column scrolls within the available height, keeping every control reachable.
  const stickyHub = Platform.OS === 'web' && splitMounted;
  const hubFitHeight = hubPeak.key === hubFitKey ? hubPeak.height : hubHeight;
  const hubScale = hubFitEnabled
    ? actionHubFitScale({
      viewportHeight,
      hubTop,
      hubHeight: hubFitHeight,
      reservedBelow: 0,
    })
    : 1;

  return (
    <ExplorePanelProvider
      surface={panelSurface}
      // Measure the cards in both split and stacked layouts.
      width={hasAccount ? panelWidth : 0}
      selection={selection}
      selectAsset={selectAsset}
    >
    <View className={`flex-1 bg-background ${landingVisit ? 'landing-entrance' : ''}`}>
      {Platform.OS === 'web' && <LandingEntranceStyles />}
      <Header overlay />
      <RouteScrollView
        ref={scrollViewRef}
        keyboardShouldPersistTaps="handled"
        // nw-keep(platform-css): keep the scroll position stable when the wallet picker changes height.
        style={Platform.OS === 'web' ? ({ overflowAnchor: 'none', containerType: 'size' } as unknown as ViewStyle) : undefined}
        className="flex-1"
        contentContainerClassName={`grow ${Platform.OS === 'web' ? (showBottomNav(viewportWidth) ? 'pt-[79px]' : 'pt-[95px]') : 'pt-[28px]'} pb-[24px] px-[20px]`}
        // nw-keep(measured-or-inset): extra foot room so content clears the floating mobile tab bar,
        // plus the typing floor — viewport + the offset the visitor was at when
        // they reached for the field, so focus cannot shorten the page past
        // where they already are. Only the web landing needs it; every other
        // focus state keeps all its content and so keeps its own height.
        contentContainerStyle={{
          ...(showTabBar ? { paddingBottom: tabClearance } : null),
          ...(focusedLanding && focusFloorPx > 0 ? { minHeight: focusFloorPx } : null),
        }}
      >
        <Animated.View
          // row-reverse only while split: the widget stays first in DOM order (it
          // is the primary control and must keep that focus/reading order), but
          // paints on the RIGHT with the data panel to its left.
          className={`mx-auto w-full ${!focusedLanding && !marketingSlot ? 'min-h-screen' : ''} ${landingHero ? 'items-center' : 'items-start'} ${splitMounted ? 'flex-row-reverse' : 'flex-col'}`}
          // nw-keep(measured-or-inset): page geometry follows the viewport and panel state directly.
          // The typing floor is NOT here: it belongs on the scroll container,
          // in px, so the footer's own grow can take the slack instead of this
          // row ending in blank space (see focusFloorPx above).
          style={{
            maxWidth: landingWide ? 1120 : containerMaxWidth,
            minHeight: landingMinHeight as ViewStyle['minHeight'],
            paddingTop: landingTopInset,
            paddingBottom: landingHero ? (showTabBar ? 16 : 88) : undefined,
            // Keep the first story heading from peeking out behind the dock.
            marginBottom: landingHero && showTabBar ? tabClearance - TAB_BAR_CONTENT_GAP : undefined,
          }}
        >
        <Animated.View
          className={landingWide ? 'w-full flex-row items-start gap-[64px] py-[32px]' : 'gap-[18px] items-stretch w-full'}
          // nw-keep(measured-or-inset): the panel reserves a fixed-width action column,
          // and the sticky offset is the overlay header's height in px.
          style={splitMounted
            ? { width: SPLIT_LEFT_WIDTH, ...(stickyHub ? STICKY_HUB_STYLE : null), ...(stickyHub ? { maxHeight: `calc(${portHeight} - ${STICKY_HUB_TOP + STICKY_HUB_BOTTOM_GAP}px)` as ViewStyle['maxHeight'] } : null) }
            : undefined}
        >
          <Animated.View
            pointerEvents={hideHero ? 'none' : 'auto'}
            aria-hidden={hideHero}
            className={landingWide ? "flex-1 min-w-0 justify-center" : "overflow-hidden"}
            // nw-keep(animated): heroAnim-driven opacity/height/marginBottom/transform (hero fold spring, JS driver)
            style={{
              minHeight: landingWide ? landingSlotHeight : undefined,
              opacity: Platform.OS === 'web' ? (hideHero ? 0 : 1) : heroAnim,
              // Collapse to nothing (and swallow the column gap) once measured;
              // before the first layout pass, fall back to a hard 0 when hidden
              // at mount so a connected reload never flashes the hero.
              height: Platform.OS === 'web' ? (hideHero ? 0 : undefined) : landingWide ? undefined : heroHeight > 0
                ? heroAnim.interpolate({ inputRange: [0, 1], outputRange: [0, heroHeight], extrapolate: 'clamp' })
                : hideHero ? 0 : undefined,
              marginBottom: Platform.OS === 'web' ? (hideHero ? -18 : 0) : heroAnim.interpolate({ inputRange: [0, 1], outputRange: [-10, 0], extrapolate: 'clamp' }),
              transform: Platform.OS === 'web' ? [] : [
                { translateY: heroAnim.interpolate({ inputRange: [0, 1], outputRange: [-14, 0], extrapolate: 'clamp' }) },
                { scale: heroAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1], extrapolate: 'clamp' }) },
              ],
            }}
          >
            <View
              className={landingWide ? 'gap-[24px] py-[20px]' : 'items-start gap-[12px] min-[541px]:gap-[18px] pt-[12px] pb-[4px] pl-[8px] min-[541px]:pl-0'}
              onLayout={Platform.OS === 'web' ? undefined : (e) => setHeroHeight(e.nativeEvent.layout.height)}
            >
              <HeroHeading wide={landingWide} active={focused && !hideHero} />
              <Text className={`landing-entrance-description max-w-[440px] text-text-secondary font-pp-sans ${landingWide ? 'text-[18px] leading-[28px]' : 'text-[16px] leading-[24px]'}`}>
                {viewportWidth < 375 ? LANDING_HERO.sentences.join('\n') : LANDING_HERO.body}
              </Text>

            </View>
          </Animated.View>

          <LayoutTransition testID="home-action-column" layoutKey={`${hasAccount}:${splitMounted}:${inputFocused}`} positionGroup={hasAccount ? "account" : "visitor"} viewportWidth={viewportWidth} className={landingWide ? 'w-[480px]' : 'w-full'}>
            <View className="landing-entrance-widget gap-[8px]">
              {/* The frame reserves the SCALED height, because a transform
                  leaves layout alone: without it the shortcut row would keep
                  its old position and the shrink would buy nothing. */}
              <View
                ref={hubFrameRef}
                // nw-keep(measured-or-inset): height is the measured widget height times the fit scale — no class can express it
                style={{
                  height: actionHubScaledHeight(hubHeight, hubScale),
                  // Center the landing composition around one action slot. Its
                  // transparent footprint stays outside the compact painted card.
                  minHeight: landingHero ? landingSlotHeight : undefined,
                }}
              >
                <View
                  // nw-keep(measured-or-inset): scaling from the top keeps the controls anchored during a height change.
                  style={hubScale < 1 ? { transformOrigin: 'top center', transform: [{ scale: hubScale }] } : undefined}
                >
                  <HubErrorBoundary>
                    <ActionHub
                      compactLanding={Platform.OS === 'web' && !hasAccount && !directAction && viewportHeight <= 850}
                      onEngage={() => {
                        if (introForced) dismissIntro();
                      }}
                      onInputFocus={hasAccount ? undefined : onHubInputFocus}
                      onInputBlur={hasAccount ? undefined : onHubInputBlur}
                      onTargetHeight={hubFitEnabled ? onHubTargetHeight : undefined}
                    />
                  </HubErrorBoundary>
                </View>
              </View>
              {/* Registration stays outside the widget's fit measurement. */}
              {hasAccount && showAccountCards && <>
                <RegistrationStatusCard />
                <PaymentRequestsCard surface="home" hideWhenEmpty />
              </>}
            </View>
          </LayoutTransition>
          {/* Panels own the full data view; signed-out visitors get compact summaries. */}
          {showPoolSummaries && (
            <FadeSwap swapKey="plain" className="mt-[10px] gap-[10px]">
              <LatestActivity onViewAll={() => router.push('/explore/activity')} />
              <StatBand />
            </FadeSwap>
          )}

          {/* Minimalist list of the available pools, same quiet style as the
              latest-activity card above. Redundant beside the open panel. */}
          {showPoolSummaries && (
            <FadeSwap swapKey="plain" className="mt-[20px]">
              <HomePools />
            </FadeSwap>
          )}
        </Animated.View>

        {/* Drop the entire column immediately on sign-out, even while the story loads. */}
        {showAccountCards && (
          <View
            testID="home-personal-cards"
            className={splitMounted ? 'flex-1 min-w-0' : 'w-full mt-[24px]'}
            onLayout={(e) => e.nativeEvent.layout.width > 0 && setPanelWidth(e.nativeEvent.layout.width)}
            // nw-keep(measured-or-inset): fixed gutter between the cards and action column
            style={splitMounted ? { marginRight: SPLIT_GAP } : undefined}
          >
            {deferredAccount && <MyPoolsSections />}
          </View>
        )}
        {landingHero && (
          <View className={showTabBar ? 'w-full items-center mt-auto pt-[12px]' : 'absolute left-0 right-0 bottom-[24px] items-center'}>
            <Pressable onPress={scrollToStory} accessibilityRole="button" className="min-h-[44px] items-center justify-center gap-[6px] rounded-card py-[8px] px-[18px]" testID="front-scroll-hint">
              <Text className="text-[14px] text-text-secondary font-pp-sans-medium">Scroll to learn more</Text>
              <AppIcon name="arrow-down" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        )}
        </Animated.View>

        {!marketingSlot && !focusedLanding && <Footer />}

        {/* Keep the product story below the signed-out form, with room for
            focused inputs and open panels to use the available space. */}
        {(marketingSlot || focusedLanding) && (
          <div hidden={!marketingSlot}>
            <Suspense fallback={null}>
              <FrontPage onAction={frontAction} onExplorePools={explorePools} onReady={onStoryReady} />
            </Suspense>
          </div>
        )}
      </RouteScrollView>

    </View>
    </ExplorePanelProvider>
  );
}
