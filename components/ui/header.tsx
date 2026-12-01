import { HeaderMenu } from './header-menu';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { InlineFigureSkeleton } from '@/components/ui/share-figure';
import { UtilityIconButton, MenuOption, MenuDivider, MenuToggle } from '@/components/ui/menu-controls';
import { AppIcon, type IconName } from '@/components/ui/app-icon';
import { NAVIGATION_GLASS, NAVIGATION_SHADOW } from '@/components/ui/web-style-shims';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SUPPORT_TELEGRAM_URL } from '@/config/support';
import { View, Text, ScrollView, Pressable, useWindowDimensions, Platform, Linking } from 'react-native';
import type { ViewStyle } from 'react-native';
import { useRouter, usePathname } from 'expo-router';
import { mustLeavePoolPageToSwitch } from '@/services/pool-page-chain-switch';
import { useAccount, useDisconnect } from 'wagmi';
import { useConnectWallet, useCurrentAccount, useDisconnectWallet, useWallets } from '@mysten/dapp-kit';
import { Colors } from '@/constants/theme';
import { ActivePoolSelection, applyPoolSelection } from '@/config/pool-profile';
import { buildStagingPoolMenuOptions } from '@/services/staging-pool-menu';
import { SEPOLIA_DEFAULT_POOL_ADDRESS, INTERNAL_TOOLS_ENABLED } from '@/config/env';
import { ACTIVE_DEPLOYMENTS, ACTIVE_DEPLOYMENTS_BY_CHAIN } from '@/config/environments';
import { ACTIVE_APP_ENVIRONMENT, IS_STAGING_ONLY_HOST, applyAppEnvironment } from '@/config/app-environment';
import apiClient from '@/services/api-client';
import { useTheme } from '@/components/theme-provider';
import { Logo } from './logo';
import { TestnetLabel } from './testnet-label';
import { STAGING_MAINNET_OPT_IN } from '@/config/staging-mainnet';
import { HEADER_CONTROL_FACE } from './navbar-segment-styles';
import { VersionSwitch } from './version-switch';
import { ChainLogo, chainLogoChainFor, type ChainLogoChain } from './chain-logo';
import { useOpenWalletPicker } from '@/components/wallet-connect-modal-provider';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { useStellarKeptSessions } from '@/hooks/use-stellar-session';
import { showStellarSignOut } from '@/services/stellar/stellar-wallet-binding';
import { useSupportedWalletConnection } from '@/hooks/use-supported-wallet-connection';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useChainRouter } from '@/hooks/use-chain-router';
import { useSyncEverything } from '@/hooks/use-sync-everything';
import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';
import { defaultChainId, getChainConfig, isChainSelectable } from '@/config/chains';
import type { ChainConfig } from '@/config/chains';
import { navCenteringLeftWidth, splitNavItems } from '@/services/header-nav';
import { useKeystoreRegistrationModal } from '@/components/keystore-registration-modal-provider';
import { useReceiveSetup } from '@/hooks/use-receive-setup';
import { RECEIVE_WARNING } from '@/services/receive-setup';
import { DebugRecordButton, useDebug } from '@/components/debug-provider';
import { useAccounting } from '@/components/accounting-modal-provider';
import { useViewingKeyModal } from '@/components/viewing-key-modal-provider';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useWalletScreeningCheck } from '@/hooks/use-wallet-screening-check';
import { NavbarTabs } from '@/components/ui/navbar-tabs';
import { usePaymentRequestBackupModal } from '@/components/payment-request-backup-modal-provider';
import { usePaymentRequestsModal } from '@/components/payment-requests-modal-provider';
import { useImportNoteModal } from '@/components/import-note-modal-provider';
import { useAccountRecoveryModal } from '@/components/account-recovery-modal-provider';
import { useCustomRpcModal } from '@/components/custom-rpc-modal-provider';
import { ContactsModal } from '@/components/contacts/contacts-modal';
import { activeCustomRpcUrl } from '@/config/custom-rpc';
import { TOR_IN_FORCE, TOR_ON_DEVICE } from '@/config/tor';
import { NotificationCenter } from '@/components/ui/notification-center';
import { AccountKeyExportModal } from '@/components/account-key-export-modal';
import { ErrorReportsModal, useErrorReportsEnabled } from '@/components/error-reports-modal';
import { errorReportsMenuLabel } from '@/services/error-reports-setting';
import { AccountKeyToMobileModal } from '@/components/account-key-to-mobile-modal';
import { useMobileAccountKeys } from '@/components/mobile-account-keys-context';
import { useTransferActions } from '@/components/transfer-modal-provider';
import { resolveEnsName } from '@/services/ens';
import { AccountIdenticon } from '@/components/ui/account-identicon';
import { useBackHandler } from '@/hooks/use-back-handler';

// Keep the glass inside the header so its hairline edge stays crisp.
// Dropdowns sit outside the backdrop's stacking context.


function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** Map a configured chain to its ChainLogo mark (shared mapping — one
 *  definition, so the header, the chain filter and the row badges agree). */
function chainLogoFor(config: ChainConfig): ChainLogoChain {
  if (config.chainType === 'sui') return 'sui-testnet';
  if (config.chainType === 'stellar') return 'stellar-testnet';
  return chainLogoChainFor(config.id);
}

type NavItem = {
  label: string;
  href: string;
  /**
   * Which collapse BAND this item follows. services/header-nav.ts keys its
   * width thresholds on the label string, so an item whose display label the
   * product renamed (or a newly added item) borrows the band of the label
   * whose rules it should share — instead of falling through to the
   * "always visible" default and stranding a 5th entry in the top bar at
   * phone widths. The collapse rules and their unit tests stay untouched.
   */
  collapseAs?: string;
  /**
   * Never shown in the top bar; available in the account menu
   * and the mobile "More" drawer. For destinations that should be reachable
   * without being advertised as a headline feature.
   */
  menuOnly?: boolean;
};


export const navItems: NavItem[] = [
  // Renamed label only (DEV: "My Pools" reads as the personal surface it is);
  // the route and the 'Privacy Pools' collapse band are unchanged.
  { label: 'My Pools', href: '/', collapseAs: 'Privacy Pools' },
  { label: 'Portfolio', href: '/portfolio' },
  // Protocol-wide statistics share the secondary navigation collapse band.
  // "Explore" rather than "Stats": the page carries the pool directory as well
  // as the protocol figures, and it replaced the Explore-pools panel.
  { label: 'Explore', href: '/explore', collapseAs: 'Ecosystem' },
  { label: 'Ecosystem', href: '/ecosystem' },
  // Menu-only: reachable, but not advertised in the top bar as a headline
  // feature alongside the core surfaces.
  { label: 'Payroll', href: '/payroll', menuOnly: true },
];

// Shared destination glyphs for the mobile bottom-bar More drawer.
export const NAV_MENU_ICONS: Partial<Record<string, IconName>> = {
  'My Pools': "home",
  Portfolio: "chart-pie",
  Explore: "compass",
  Ecosystem: "planet",
  Payroll: "cash",
};

export function Header({ overlay = false }: { overlay?: boolean }) {
  const { colorScheme, toggleColorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { width, height } = useWindowDimensions();
  const navigationClearance = useTabBarClearance();
  const router = useRouter();
  const pathname = usePathname();
  const [actionsDropdownOpen, setActionsDropdownOpen] = useState(false);
  const accountTrigger = useRef<View>(null);
  const chainTrigger = useRef<View>(null);
  const [chainSelectorOpen, setChainSelectorOpen] = useState(false);
  // Android back closes an open header menu before anything else.
  useBackHandler(actionsDropdownOpen, () => setActionsDropdownOpen(false));
  useBackHandler(chainSelectorOpen, () => setChainSelectorOpen(false));

  const isCompact = width < 835;

  // Unified display state (EVM or Sui) + Sui Wallet-Standard connect. When no
  // Sui wallet is connected this reports exactly wagmi's account state.
  const { address, isConnected, isSui: connectedIsSuiWallet, isStellar: connectedIsStellar } = useMultiChainWallet();
  // Non-EVM (Sui or Stellar) wallet is the active connection: every EVM-only
  // affordance below (ENS, finish-setup, account-key rows) keys off this.
  const connectedIsNonEvm = connectedIsSuiWallet || connectedIsStellar;
  const stellarWallet = useStellarWallet();
  const openStellarWalletPicker = useOpenWalletPicker();
  const { isConnected: evmConnected } = useAccount();
  const suiAccount = useCurrentAccount();
  const { disconnect } = useDisconnect();
  const suiWallets = useWallets();
  const { mutate: suiConnect } = useConnectWallet();
  const { mutate: suiDisconnect } = useDisconnectWallet();
  const { activeChain, activeChainId, selectChain, supportedChains, isSui: activeIsSui, isStellar: activeIsStellar } = useChainRouter();
  // Same idea for the selection: custom RPC, Tor and Portfolio are EVM-only.
  const activeIsNonEvm = activeIsSui || activeIsStellar;
  const navigateTo = useAppNavigation();
  const walletScreening = useWalletScreeningCheck();

  // Shared with the mobile balances sheet via useSyncEverything, so a second
  // refresh control cannot drift from this one.
  const { sync: syncEverything, syncing: syncEverythingBusy } = useSyncEverything();
  const handleSync = async () => {
    setActionsDropdownOpen(false);
    await syncEverything();
  };
  const { isDebugEnabled } = useDebug();
  // Sui testnet stays debug-gated on production builds (main behavior): the
  // option only shows with debug mode on, or when Sui is already active.
  const selectableChains = supportedChains.filter(
    (c) => isChainSelectable(c.id, isDebugEnabled) || activeChainId === c.id,
  );
  const { openAccounting } = useAccounting();
  const { openViewingKey } = useViewingKeyModal();
  const { connectWallet } = useSupportedWalletConnection();
  const {
    keysReady, identityMode, sessionAddress, signOutAccountKey,
    passkeyActive,
  } = usePoolSession();
  // Wallet-less session via imported account key: drives the same actions
  // button/dropdown as a wallet connection (with a reduced item set).
  const keySession = identityMode === 'key';
  const menuActive = isConnected || keySession;
  // Keep a way back to an existing session when the selected chain has no wallet.
  const showSessionControls = isConnected || evmConnected || !!suiAccount || stellarWallet.isConnected || keySession;
  // The wallet lost its active account but other accounts are still unlocked in this tab: the
  // account menu is gone with the connection, so Sign Out gets its own button.
  const stellarKeptSessions = useStellarKeptSessions();
  const showStandaloneStellarSignOut = showStellarSignOut({
    activeIsStellar,
    walletConnected: stellarWallet.isConnected,
    signedOut: stellarWallet.signedOut,
    keptSessions: stellarKeptSessions,
  });

  // Shared breakpoints decide which destinations fit in the top bar.
  //
  // splitNavItems keys on `label`; feed it each item's collapse BAND (its
  // `collapseAs`, defaulting to its own label) and carry the real item along,
  // so a renamed/added display label can't silently lose its thresholds.
  //
  // Menu-only destinations stay out of the top bar in every connection state.
  const navSplit = splitNavItems(
    navItems
      // The page redirects on Sui (its note tokenIds would mislabel), so the
      // entry follows the same condition (codex on 49f41bf).
      .filter((item) => !item.menuOnly && !(activeIsNonEvm && item.label === 'Portfolio'))
      .map((item) => ({ item, label: item.collapseAs ?? item.label })),
    width,
    menuActive,
  );
  const visibleNavItems = width < 440 ? [] : navSplit.visible.map((entry) => entry.item);
  // Native centering (services/header-nav.ts navCenteringLeftWidth): measured
  // widths of the actions cluster and the nav items; the logo side is padded
  // to the cluster's width whenever the row can afford it, so the nav shares
  // the Shield card's axis instead of the centre of a lopsided gap.
  const [clusterWidth, setClusterWidth] = useState(0);
  const [navContentWidth, setNavContentWidth] = useState(0);
  const navLeftWidth = navCenteringLeftWidth({
    containerWidth: Math.min(width, 1280) - 40,
    clusterWidth,
    navWidth: navContentWidth,
    logoWidth: 41,
  });
  // Secondary destinations, including Payroll, live in the account menu.
  const accountMenuNavItems = menuActive ? navItems.filter((item) => item.menuOnly) : [];
  // When a Sui wallet is the connected+active account, show its address — an
  // EVM session address (a lingering EVM wallet connection or an imported
  // account key) must not win over it in the header button or "Copy Current
  // Address". Only when the Sui wallet is genuinely connected (isConnected &&
  // connectedIsNonEvm, so `address` is defined); otherwise keep the prior
  // sessionAddress-first behavior so a wallet-less account-key session on the
  // Sui tab still shows its key address instead of nothing.
  const displayAddress = connectedIsNonEvm && isConnected ? address : (sessionAddress ?? address);
  const [ensResult, setEnsResult] = useState<{ address: typeof displayAddress; name: string | null } | null>(null);
  const ensName = !connectedIsNonEvm && ensResult !== null && ensResult.address === displayAddress ? ensResult.name : null;
  const [exportKeyOpen, setExportKeyOpen] = useState(false);
  const [errorReportsOpen, setErrorReportsOpen] = useState(false);
  const errorReportsEnabled = useErrorReportsEnabled();
  const [exportToMobileOpen, setExportToMobileOpen] = useState(false);
  const mobileAccountKeys = useMobileAccountKeys();
  const {
    status: keystoreStatus,
    openKeystoreRegistrationModal,
    openFinishSetup,
    refreshStatus: refreshKeystoreStatus,
  } = useKeystoreRegistrationModal();
  const { partial: receivePartial, canFinish: canFinishSetup } = useReceiveSetup();
  // The partial state is read against the fallback EVM chain, so it doesn't
  // apply while a Sui wallet is the active connection — same gating as the
  // rest of this header's EVM-only affordances.
  const showFinishSetup = canFinishSetup && isConnected && !connectedIsNonEvm && keysReady && receivePartial;
  const {
    openExportPaymentRequestsModal,
    openImportPaymentRequestsModal,
  } = usePaymentRequestBackupModal();
  const { openPaymentRequestsModal } = usePaymentRequestsModal();
  const { openImportNoteModal } = useImportNoteModal();
  const { openExportNotesModal, openImportNotesModal } = useAccountRecoveryModal();
  const { openCustomRpcModal } = useCustomRpcModal();
  const { openConsolidation } = useTransferActions();
  // Whether THIS page load is on the user's own endpoint for the selected
  // chain. Read from the baked config (config/custom-rpc.ts), so the label
  // always describes what is actually in force, never an unsaved draft.
  const customRpcInForce = !activeIsNonEvm && Platform.OS === 'web'
    && !!activeCustomRpcUrl(activeChainId);
  // The actions dropdown groups its items behind submenus to keep the top list
  // short: Payments (request/note management), Privacy & keys (keystore, account
  // key, passkey), and Pool (every pool the ASP serves).
  // Each submenu has a back row; the menu always reopens on main.
  // 'environment' (Prod / Staging) is always offered; see the row below.
  const [contactsOpen, setContactsOpen] = useState(false);
  const [actionsMenuView, setActionsMenuView] = useState<'main' | 'pool' | 'payments' | 'privacy'>('main');

  useEffect(() => {
    let cancelled = false;
    // Sui addresses have no ENS; skip resolution entirely.
    if (!displayAddress || connectedIsNonEvm) return () => { cancelled = true; };

    resolveEnsName(displayAddress)
      .then((name) => {
        if (cancelled) return;
        setEnsResult({ address: displayAddress, name });
      })
      .catch(() => {
        if (!cancelled) {
          setEnsResult({ address: displayAddress, name: null });
        }
      });

    return () => { cancelled = true; };
  }, [displayAddress, connectedIsNonEvm]);

  // Pool options come straight from /global/public/entrypoints, so the menu
  // tracks whatever the ASP serves — no hardcoded pool list. The default
  // (current) pool is the one this build points at when nothing is stored.
  type PoolOption = { poolVault: string; entrypoint: string; fromBlock: number; label: string; isDefault: boolean; isActive: boolean };
  const [poolResult, setPoolResult] = useState<{ chainId: number; options: PoolOption[]; failed?: boolean } | null>(null);
  // Which EVM chain the pool menu describes: with environment deployments the
  // selector can move between chains, so the menu follows the ACTIVE chain; a
  // Sepolia-only build keeps its build default (the selection there is Sui vs
  // Sepolia, and the pool menu is a Sepolia concept).
  const evmMenuChainId = ACTIVE_DEPLOYMENTS.length > 0 ? activeChainId : defaultChainId;
  const stagingPin = ACTIVE_DEPLOYMENTS_BY_CHAIN[evmMenuChainId];
  const poolOptions = useMemo(() => stagingPin ? buildStagingPoolMenuOptions(stagingPin)
    : poolResult?.chainId === evmMenuChainId ? poolResult.options : [], [stagingPin, poolResult, evmMenuChainId]);
  useEffect(() => {
    let mounted = true;
    // Staging chains: the menu is built from the PIN, never the feed. Their
    // single pool is fixed in config, and the feed has served a wrong row
    // (chain 10's misregistration) — rendered as a pickable non-default
    // option, it would applyPoolSelection() a foreign vault straight into
    // the SEPOLIA config (env.ts bakes selectedVault into
    // SEPOLIA_POOL_ADDRESS regardless of the row's chain).
    if (ACTIVE_DEPLOYMENTS_BY_CHAIN[evmMenuChainId]) return;
    apiClient.getEntrypoints()
      .then((res) => {
        if (!mounted) return;
        // Staging chains have exactly one pool each (the preset's); the
        // stored Sepolia pool selection does not apply there.
        const stagingPool = ACTIVE_DEPLOYMENTS_BY_CHAIN[evmMenuChainId]?.pool;
        const defaultVault = (stagingPool ?? SEPOLIA_DEFAULT_POOL_ADDRESS).toLowerCase();
        const activeVault = stagingPool
          ? stagingPool.toLowerCase()
          : (ActivePoolSelection?.poolVault ?? SEPOLIA_DEFAULT_POOL_ADDRESS).toLowerCase();
        const seen = new Set<string>();
        const options: PoolOption[] = [];
        for (const pool of res.pools ?? []) {
          // The feed is cross-chain (Sepolia, Sui, and the staging mainnet /
          // Citrea pools all appear); the switcher must only offer pools on
          // THIS build's chain, or picking one would splice another chain's
          // vault into the Sepolia config.
          if (Number(pool.chainId) !== evmMenuChainId) continue;
          const vault = pool.poolVault?.toLowerCase();
          const entrypoint = pool.entrypoint?.trim();
          if (!vault || !entrypoint || seen.has(vault)) continue;
          seen.add(vault);
          const isDefault = vault === defaultVault;
          options.push({
            poolVault: vault,
            entrypoint,
            fromBlock: pool.fromBlock,
            label: `Entrypoint ${entrypoint.slice(0, 6)}…${entrypoint.slice(-4)}${isDefault ? ' (current)' : ''}`,
            isDefault,
            isActive: vault === activeVault,
          });
        }
        // Default pool first, then by poolId order as served.
        options.sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
        setPoolResult({ chainId: evmMenuChainId, options });
      })
      .catch(() => {
        if (mounted) setPoolResult({ chainId: evmMenuChainId, options: [], failed: true });
      });
    return () => { mounted = false; };
    // Re-filter when the staging selector moves between the EVM chains.
  }, [evmMenuChainId]);

  const handleSelectChain = (chainId: number) => {
    // Leave a pool page first: it pins its own chain (see the helper).
    if (mustLeavePoolPageToSwitch({
      targetChainId: chainId,
      targetChainType: getChainConfig(chainId)?.chainType,
      currentChainId: activeChainId,
      pathname,
    })) {
      router.replace('/');
    }
    selectChain(chainId);
    setChainSelectorOpen(false);
  };

  const handleActionsPress = () => {
    const next = !actionsDropdownOpen;
    setActionsDropdownOpen(next);
    setActionsMenuView('main');
    setChainSelectorOpen(false);
    if (next) {
      // Re-check on every open so the "Register Keystore" item
      // appears/disappears with current chain state, not whatever was
      // cached the last time the session was built.
      void refreshKeystoreStatus();
    }
  };

  const handleOpenRegisterKeystore = () => {
    setActionsDropdownOpen(false);
    openKeystoreRegistrationModal();
  };

  const handleOpenFinishSetup = () => {
    setActionsDropdownOpen(false);
    openFinishSetup();
  };

  // Visible only for wallet-owned sessions. In account-key mode, a connected
  // wallet is just the payer; registering with key-derived calldata from A
  // while wallet B signs would write B's keystore with A's keys.
  const showRegisterKeystore = identityMode === 'wallet' && isConnected && keysReady && keystoreStatus === 'unregistered';

  const handleThemeToggle = () => {
    toggleColorScheme();
    setActionsDropdownOpen(false);
  };

  const handleConnectWallet = () => {
    if (activeIsStellar) {
      // Use the picker directly; an unrelated EVM connection must not switch chains.
      void openStellarWalletPicker();
    } else if (activeIsSui) {
      // Sui: connect via the Wallet Standard (Slush et al). Prefer Slush when
      // several wallets are installed; if none, send the user to get Slush.
      const wallet =
        suiWallets.find((w) => /slush/i.test(w.name)) ??
        suiWallets.find((w) => /sui/i.test(w.name)) ??
        suiWallets[0];
      if (wallet) {
        suiConnect({ wallet });
      } else if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open('https://slush.app', '_blank', 'noopener');
      }
    } else {
      connectWallet();
    }
    setActionsDropdownOpen(false);
  };

  const handleDisconnect = () => {
    setActionsDropdownOpen(false);
    // Disconnect whichever wallet is actually connected.
    if (connectedIsStellar) {
      stellarWallet.disconnect();
    } else if (connectedIsSuiWallet) {
      suiDisconnect();
    } else {
      disconnect();
    }
  };

  const handleAccounting = () => {
    setActionsDropdownOpen(false);
    openAccounting();
  };

  const handleViewPaymentRequests = () => {
    setActionsDropdownOpen(false);
    openPaymentRequestsModal();
  };

  const handleImportNote = () => {
    setActionsDropdownOpen(false);
    openImportNoteModal();
  };


  const handleCopyAddress = async () => {
    const copyTarget = displayAddress;
    if (!copyTarget || Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.clipboard) {
      setActionsDropdownOpen(false);
      return;
    }
    try {
      await navigator.clipboard.writeText(copyTarget);
    } finally {
      setActionsDropdownOpen(false);
    }
  };

  const handleExportPaymentRequests = () => {
    setActionsDropdownOpen(false);
    openExportPaymentRequestsModal();
  };

  const handleImportPaymentRequests = () => {
    setActionsDropdownOpen(false);
    openImportPaymentRequestsModal();
  };

  const tightHeader = width < 400 || (menuActive && width < 480);
  const accountLabel = displayAddress
    ? `${ensName ?? truncateAddress(displayAddress)}${keySession ? ' · key' : ''}`
    : '';

  return (
    // nw-keep(data-color): every AppIcon `color` below is a theme token fed to the
    // AppIcon sink (no className path) — the header's runtime icon palette.
    <View
      className={`relative z-[99999] h-[67px] w-full overflow-visible ${Platform.OS === 'web' ? (overlay ? 'mb-[-67px]' : '') : 'bg-card-background'}`} testID="site-header"
      // nw-keep(platform-css): native uses the shared navigation shadow and web uses the glass layer below.
      style={Platform.OS === 'web' ? undefined : NAVIGATION_SHADOW[colorScheme]}
    >
      {Platform.OS === 'web' && (
        <View pointerEvents="none" className="absolute inset-0 border-b border-border-light"
          // nw-keep(platform-css): backdrop blur is confined to the header surface.
          // nw-keep(data-color): the current theme background at 82 percent opacity tints the glass.
          style={[NAVIGATION_GLASS, { backgroundColor: `${colors.background}D1` }]} />
      )}
      <View className={`relative mx-auto h-full w-full max-w-[1280px] flex-row items-center justify-between overflow-visible ${menuActive && width < 360 ? 'px-[8px]' : tightHeader ? 'px-[16px]' : 'px-[20px]'} py-[16px]`}
        // nw-keep(platform-css): grid centers the nav on first paint, while allowing
        // asymmetric sides when the action cluster needs more room. No measurement pass.
        style={Platform.OS === 'web' ? ({ display: 'grid', gridTemplateColumns: 'minmax(max-content, 1fr) auto minmax(max-content, 1fr)', columnGap: menuActive && width < 360 ? 0 : tightHeader ? 4 : 12 } as unknown as ViewStyle) : undefined}
      >
        <View
          className="shrink-0 flex-row items-center"
          // nw-keep(measured-or-inset): the logo side mirrors the MEASURED actions-cluster width so the nav is on the page axis (see navCenteringLeftWidth)
          style={Platform.OS !== 'web' && navLeftWidth !== undefined ? { width: navLeftWidth } : undefined}
        >
          <Pressable className="interaction-feedback h-[41px] w-[41px] shrink-0 flex-row items-center justify-center rounded-control" onPress={() => navigateTo('/')}>
            <Logo width={35} height={35} variant={colorScheme === 'dark' ? 'white' : 'black'} />
            {ACTIVE_APP_ENVIRONMENT === 'staging' && (
              <View pointerEvents="none" className="absolute bottom-[-7px] left-[-5px] right-[-5px] items-center">
                <TestnetLabel label={STAGING_MAINNET_OPT_IN ? 'STAGING' : 'TESTNET'} />
              </View>
            )}
          </Pressable>
          {Platform.OS === 'web' && width >= 440 && <VersionSwitch />}
        </View>

        {/* Web grid balances both sides before first paint and gives the action
            cluster extra space when needed. Native retains measured flex centering. */}
        <View className="min-w-0 flex-1 flex-row items-center justify-center">
        <NavbarTabs items={visibleNavItems} pathname={pathname} viewportWidth={width}
          onNavigate={navigateTo}
          onLayout={Platform.OS !== 'web' ? (e) => setNavContentWidth(Math.round(e.nativeEvent.layout.width)) : undefined} />
        </View>

        {/* Right Actions */}
        {/* shrink-0: the flex nav must never squeeze the cluster — the actions
            are fixed affordances, the nav is the elastic one. */}
        <View
          className={`z-[99999] shrink-0 flex-row items-center ${menuActive && width < 360 ? 'gap-[2px]' : tightHeader ? 'gap-[4px]' : 'gap-[8px]'}`}
          onLayout={Platform.OS !== 'web' ? (e) => setClusterWidth(Math.round(e.nativeEvent.layout.width)) : undefined}
          // nw-keep(platform-css): align the actions to the outer edge of the grid.
          style={Platform.OS === 'web' ? ({ justifySelf: 'end' } as unknown as ViewStyle) : undefined}
        >
          {/* Chain selector — options come from getSupportedChains() (the
              configured supportedChainIds), never a hardcoded list, so a
              build can't offer a chain it has no deployment for. Sui is
              debug-gated (see selectableChains above); with a single visible
              chain the selector is hidden entirely. */}
          {(showSessionControls || ACTIVE_APP_ENVIRONMENT === 'staging') && selectableChains.length > 1 && (
          <View className="relative z-[99999]">
            <UtilityIconButton
              onPress={() => { setChainSelectorOpen(!chainSelectorOpen); setActionsDropdownOpen(false); }}
              ref={chainTrigger}
              testID="header-chain-selector"
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Select network"
            >
              <ChainLogo chain={activeChain ? chainLogoFor(activeChain) : 'ethereum'} size={20} />
            </UtilityIconButton>
            {chainSelectorOpen && (
              <HeaderMenu kind="chain" anchor={chainTrigger} onClose={() => setChainSelectorOpen(false)}
                maxHeight={Math.max(120, height - 80 - navigationClearance)}>
                  <ScrollView keyboardShouldPersistTaps="handled" className="min-h-0 shrink" showsVerticalScrollIndicator={false}>
                  {selectableChains.map((chain) => (
                    <MenuOption
                      key={chain.id}
                      showCheck selected={activeChainId === chain.id}
                      onPress={() => handleSelectChain(chain.id)}
                      testID={`header-chain-option-${chain.id}`}
                    >
                      <ChainLogo chain={chainLogoFor(chain)} />
                      <Text className="font-pp-sans text-[14px] text-text">
                        {chain.displayName}
                      </Text>
                    </MenuOption>
                  ))}
                </ScrollView>
              </HeaderMenu>
            )}
          </View>
          )}

          {showSessionControls && <View className="relative z-[99999]">
            <UtilityIconButton
              onPress={handleSync}
              disabled={syncEverythingBusy}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Refresh balances and activity"
              testID="header-sync"
            >
              <AppIcon name="refresh" size={20} color={colors.text} />
            </UtilityIconButton>
          </View>}

          {/* Personal notifications share the account connection state. */}
          {menuActive && <NotificationCenter />}
          {/* Signed out, the custom RPC form gets its own button.
              It normally lives in the actions dropdown, and that dropdown is
              gated on `menuActive`, so the one setting that decides whether
              connecting works at all could only be changed after connecting.
              On a slow endpoint that means waiting out the load before being
              allowed to touch the thing causing it (Mike, 2026-09-22: "we must
              enable users to select custom rpc before logging in").

              Gated exactly like the menu row it stands in for: EVM only, since
              the Sui client is built by dapp-kit from its own config, and web
              only, since the setting lives in localStorage and takes effect on
              a reload. Hidden once `menuActive`, so the dropdown row and this
              are never both on screen. */}
          {!menuActive && !activeIsNonEvm && (Platform.OS === 'web' || TOR_ON_DEVICE) && (
            <UtilityIconButton
              onPress={() => openCustomRpcModal()}
              testID="header-custom-rpc"
              accessibilityRole="button"
              accessibilityLabel={TOR_IN_FORCE ? 'Connection settings: anon-rpc on' : customRpcInForce ? 'Connection settings: custom RPC' : 'Connection settings'}
            >
              {/* nw-keep(data-color): glyph color is a theme token into the vector-icon sink */}
              <AppIcon name="world" size={20} color={TOR_IN_FORCE || customRpcInForce ? colors.primary : colors.text} />
            </UtilityIconButton>
          )}
          {/* Debug mode only: record everything the debug console logs. Next
              to the Actions menu, never inside it (Pat, 2026-09-24). */}
          <DebugRecordButton />
          {showStandaloneStellarSignOut && (
            <Pressable
              className={`${HEADER_CONTROL_FACE} gap-[6px] interaction-surface px-[12px]`}
              onPress={() => { setActionsDropdownOpen(false); stellarWallet.disconnect(); }}
              testID="header-stellar-sign-out"
              accessibilityRole="button"
              accessibilityLabel="Sign Out"
            >
              {/* nw-keep(data-color): glyph color is a theme token into the vector-icon sink */}
              <AppIcon name="logout" size={16} color={colors.text} />
              {width >= 400 && <Text className="font-pp-medium text-[14px] text-text">Sign Out</Text>}
            </Pressable>
          )}
          <View className="relative z-[99999]">
            <Pressable
              className={`${HEADER_CONTROL_FACE} relative z-[9999] interaction-surface py-[4px] ${menuActive ? (tightHeader && (width < 360 || width >= 440) ? 'gap-[2px] px-[4px]' : 'gap-[8px] px-[10px]') : 'px-[14px]'}`}
              // Disconnected: skip the dropdown — it only ever held a
              // single "Connect Wallet" item, so go straight to the
              // picker. Connected: keep the dropdown (Copy / Sign Out).
              onPress={menuActive ? handleActionsPress : handleConnectWallet}
              accessibilityRole="button"
              accessibilityLabel={menuActive ? `Account actions${displayAddress ? ` for ${accountLabel}` : ''}` : 'Connect wallet'}
              accessibilityState={menuActive ? { expanded: actionsDropdownOpen } : undefined}
              aria-expanded={menuActive ? actionsDropdownOpen : undefined}
              hitSlop={{ top: 6, bottom: 6 }}
              ref={accountTrigger}
              testID="header-account"
            >
              {menuActive ? (
                <>
                  {!isCompact && displayAddress && <AccountIdenticon address={displayAddress} />}
                  <Text
                    className={`text-[14px] text-text ${isCompact ? 'font-pp-sans-medium' : `${keySession ? 'w-[142px]' : 'w-[96px]'} ${ensName ? 'font-pp-sans-medium' : 'font-pp-mono'}`}`}
                    numberOfLines={1}
                    ellipsizeMode="tail"
                  >
                    {isCompact ? (displayAddress ? truncateAddress(displayAddress) : 'Account') : accountLabel}
                  </Text>
                </>
              ) : (
                <Text className="max-w-[180px] font-pp-sans-medium text-[14px] text-text">
                  {width < 400 ? 'Connect' : 'Connect Wallet'}
                </Text>
              )}
              {menuActive && (
                <Text accessible={false} testID="account-menu-arrow" className={`menu-state-arrow ${actionsDropdownOpen ? 'menu-state-arrow-open' : ''} w-[16px] text-center font-pp-sans text-[18px] leading-[24px] text-text`}>
                  {Platform.OS === 'web' ? '↓' : actionsDropdownOpen ? '↑' : '↓'}
                </Text>
              )}
              {menuActive && showFinishSetup ? (
                <View
                  testID="header-finish-setup-dot"
                  accessibilityLabel="Setup incomplete"
                  className="absolute right-[-2px] top-[-2px] h-[9px] w-[9px] rounded-[5px] border-[1.5px] border-background bg-warning"
                />
              ) : null}
            </Pressable>

            {/* Actions Dropdown */}
            {menuActive && actionsDropdownOpen && (
              <HeaderMenu kind="account" anchor={accountTrigger} onClose={() => setActionsDropdownOpen(false)}
                maxHeight={Math.max(120, height - 80 - navigationClearance)}>
                  <ScrollView keyboardShouldPersistTaps="handled" className="min-h-0 shrink" showsVerticalScrollIndicator={false}>
                  {actionsMenuView !== 'main' && (
                    <>
                    <MenuOption testID="account-submenu-back"
                      onPress={() => setActionsMenuView('main')}
                    >
                      <AppIcon name="arrow-left" size={16} color={colors.textSecondary} />
                      <Text className="font-pp-sans-medium text-[14px] text-text-secondary">
                        Back
                      </Text>
                    </MenuOption>
                    </>
                  )}
                  {actionsMenuView === 'pool' ? (
                    <>
                      {/* Pool deployments. */}
                      {poolOptions.length === 0 && (
                        <View className="flex-row items-center gap-[10px] rounded-control px-[12px] py-[10px]">
                          <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">
                            {stagingPin || poolResult?.chainId === evmMenuChainId
                              ? poolResult?.failed ? 'Pool list unavailable.' : 'No pools available.'
                              : <InlineFigureSkeleton width={120} label="Loading pools" />}
                          </Text>
                        </View>
                      )}
                      {poolOptions.map((option) => (
                        <MenuOption
                          key={option.poolVault}
                          selected={option.isActive}
                          onPress={() => {
                            setActionsDropdownOpen(false);
                            applyPoolSelection(option.isDefault
                              ? null
                              : { poolVault: option.poolVault, entrypoint: option.entrypoint, fromBlock: option.fromBlock });
                          }}
                        >
                          <AppIcon
                            name={option.isActive ? "circle-dot-filled" : "circle"}
                            size={16}
                            color={option.isActive ? colors.primary : colors.textMuted}
                          />
                          <Text className={`text-[14px] ${option.isActive ? 'font-pp-sans-semi-bold text-primary' : 'font-pp-sans text-text'}`}>
                            {option.label}
                          </Text>
                        </MenuOption>
                      ))}
                    </>
                  ) : actionsMenuView === 'payments' ? (
                    <>
                      {/* Payments submenu: request management + note import. */}
                      <MenuOption onPress={handleViewPaymentRequests}>
                        <AppIcon name="list" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Payment Requests
                        </Text>
                      </MenuOption>
                      <MenuOption onPress={handleImportNote}>
                        <AppIcon name="login" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Import Note
                        </Text>
                      </MenuOption>
                      {/* EVM request records only; Stellar requests travel in its account backup. */}
                      {!connectedIsStellar && (<>
                      <MenuOption onPress={handleExportPaymentRequests}>
                        <AppIcon name="download" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Export Payment Requests
                        </Text>
                      </MenuOption>
                      <MenuOption onPress={handleImportPaymentRequests}>
                        <AppIcon name="cloud-upload" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Import Payment Requests
                        </Text>
                      </MenuOption>
                      </>)}
                    </>
                  ) : actionsMenuView === 'privacy' ? (
                    <>
                      {/* Privacy & keys submenu: keystore, account key, passkey. */}
                      {showRegisterKeystore && (
                        <MenuOption onPress={handleOpenRegisterKeystore}>
                          <AppIcon name="key" size={16} color={colors.text} />
                          <Text className="font-pp-sans text-[14px] text-text">
                            Register Keystore
                          </Text>
                        </MenuOption>
                      )}
                      {/* EVM X25519 key only; Sui sessions derive a different one. */}
                      {(!connectedIsNonEvm || connectedIsStellar) && (
                        <MenuOption
                          onPress={() => { setActionsDropdownOpen(false); openViewingKey(); }}
                          testID="menu-viewing-key"
                        >
                          <AppIcon name="eye" size={16} color={colors.text} />
                          <Text className="font-pp-sans text-[14px] text-text">
                            Viewing Key
                          </Text>
                        </MenuOption>
                      )}
                      {/* A passkey session has no wallet signature to export as an account key,
                          and neither has a Varial session (the EVM account key
                          it would export does not exist). */}
                      {!passkeyActive && !(connectedIsStellar && !keySession) && (
                      <MenuOption
                        onPress={() => { setActionsDropdownOpen(false); setExportKeyOpen(true); }}
                      >
                        <AppIcon name="key" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Export Account Key
                        </Text>
                      </MenuOption>
                      )}
                      {/* Only a connected EVM wallet can sign the ASP's SIWE message: a key,
                          passkey, Sui or Varial session has no such wallet to check. */}
                      {evmConnected && !keySession && !passkeyActive && !connectedIsNonEvm && (
                      <MenuOption
                        onPress={() => { setActionsDropdownOpen(false); walletScreening.run(); }}
                        disabled={walletScreening.running}
                        testID="menu-wallet-screening"
                      >
                        <AppIcon name="shield" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          {walletScreening.running ? 'Checking wallet...' : 'Check wallet status'}
                        </Text>
                      </MenuOption>
                      )}
                      {/* Web only: the phone makes the code, this shows the QR.
                          exportAccountKey needs an EVM wallet or an imported key,
                          so a Sui or Varial wallet session gets no row. */}
                      {Platform.OS === 'web' && !passkeyActive && !(connectedIsNonEvm && !keySession) && (
                      <MenuOption
                        onPress={() => { setActionsDropdownOpen(false); setExportToMobileOpen(true); }}
                        testID="menu-export-key-to-mobile"
                      >
                        <AppIcon name="device-mobile" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Export account key to mobile
                        </Text>
                      </MenuOption>
                      )}
                      {/* Native only: keys imported from the web, saved on this phone. */}
                      {mobileAccountKeys.available && (
                      <MenuOption
                        onPress={() => { setActionsDropdownOpen(false); mobileAccountKeys.open('list'); }}
                        testID="menu-mobile-account-keys"
                      >
                        <AppIcon name="device-mobile" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Account keys
                        </Text>
                      </MenuOption>
                      )}
                      <MenuOption
                        accessibilityRole="button" testID="wallet-consolidate-notes"
                        onPress={() => { setActionsDropdownOpen(false); openConsolidation(); }}
                      >
                        <AppIcon name="layers-intersect" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">Consolidate notes</Text>
                      </MenuOption>
                      {/* Notes backup: export/import the local note store —
                          the recovery path for a browser or device change.
                          EVM wallet sessions bind to the wagmi address, so a
                          key-only or Sui session would export/import against
                          the wrong identity. Stellar has its own sealed backup
                          for the Varial account. */}
                      {((connectedIsStellar && stellarWallet.isConnected) || (isConnected && !connectedIsNonEvm && !keySession)) && (<>
                      <MenuOption
                        onPress={() => { setActionsDropdownOpen(false); openExportNotesModal(); }}
                      >
                        <AppIcon name="download" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Export Notes
                        </Text>
                      </MenuOption>
                      <MenuOption
                        onPress={() => { setActionsDropdownOpen(false); openImportNotesModal(); }}
                      >
                        <AppIcon name="cloud-upload" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          Import Notes
                        </Text>
                      </MenuOption>
                      </>)}
                      {/* No passkey backup download here: the backup has no restore
                          path in the app yet, so offering it would promise a lifeboat
                          that cannot be used (codex on PR #36). */}
                      <MenuOption
                        onPress={() => { setActionsDropdownOpen(false); setErrorReportsOpen(true); }}
                        testID="menu-error-reports"
                      >
                        <AppIcon name="bug" size={16} color={colors.text} />
                        <Text className="font-pp-sans text-[14px] text-text">
                          {errorReportsMenuLabel(errorReportsEnabled)}
                        </Text>
                      </MenuOption>
                    </>
                  ) : (
                  <>
                  <MenuOption
                    onPress={handleCopyAddress}
                  >
                    <AppIcon
                      name="copy"
                      size={16}
                      color={colors.text}
                    />
                    <Text className="font-pp-sans text-[14px] text-text">
                      Copy current address
                    </Text>
                  </MenuOption>
                  {showFinishSetup && (
                    <Text className="max-w-[260px] px-[12px] pb-[6px] font-pp-sans text-[12px] leading-[16px] text-warning">
                      {RECEIVE_WARNING}
                    </Text>
                  )}
                  <MenuDivider />
                  {accountMenuNavItems.map((item) => (
                    <MenuOption
                      key={item.label}
                      onPress={() => {
                        setActionsDropdownOpen(false);
                        router.push(item.href as never);
                      }}
                    >
                      <AppIcon
                        name={NAV_MENU_ICONS[item.label] ?? 'circle'}
                        size={16}
                        color={colors.text}
                      />
                      <Text className="font-pp-sans text-[14px] text-text">
                        {item.label}
                      </Text>
                    </MenuOption>
                  ))}
                  {showFinishSetup && (
                    <MenuOption
                      onPress={handleOpenFinishSetup}
                      testID="menu-finish-setup"
                    >
                      <AppIcon name="alert-circle" size={16} color={colors.warning} />
                      <Text className="font-pp-sans-medium text-[14px] text-warning">
                        Finish setup
                      </Text>
                    </MenuOption>
                  )}
                  {isConnected && (
                    <MenuOption
                      onPress={handleAccounting}
                    >
                      <AppIcon
                        name="receipt"
                        size={16}
                        color={colors.text}
                      />
                      <Text className="font-pp-sans text-[14px] text-text">
                        Accounting
                      </Text>
                    </MenuOption>
                  )}
                  <MenuOption
                    onPress={() => setActionsMenuView('payments')}
                  >
                    <AppIcon
                      name="list"
                      size={16}
                      color={colors.text}
                    />
                    <Text className="flex-1 font-pp-sans text-[14px] text-text">
                      Payments
                    </Text>
                    <View className="h-[20px] w-[20px] shrink-0 items-center justify-center"><AppIcon name="chevron-right" size={18} color={colors.textSecondary} /></View>
                  </MenuOption>
                  <MenuOption
                    onPress={() => setActionsMenuView('privacy')}
                  >
                    <AppIcon
                      name="key"
                      size={16}
                      color={colors.text}
                    />
                    <Text className="flex-1 font-pp-sans text-[14px] text-text">
                      Privacy &amp; keys
                    </Text>
                    <View className="h-[20px] w-[20px] shrink-0 items-center justify-center"><AppIcon name="chevron-right" size={18} color={colors.textSecondary} /></View>
                  </MenuOption>
                  {/* Support: the public Telegram group, for everyone (Ameen,
                      2026-09-03, pre-launch). */}
                  <MenuOption
                    onPress={() => { setActionsDropdownOpen(false); Linking.openURL(SUPPORT_TELEGRAM_URL); }}
                    testID="menu-support-telegram"
                  >
                    <AppIcon name="send" size={16} color={colors.text} />
                    <Text className="flex-1 font-pp-sans text-[14px] text-text">
                      Support on Telegram
                    </Text>
                    <View className="h-[20px] w-[20px] shrink-0 items-center justify-center"><AppIcon name="external-link" size={18} color={colors.textSecondary} /></View>
                  </MenuOption>
                  {/* Environment changes keep the existing persist-and-reload boundary. */}
                  {!IS_STAGING_ONLY_HOST && (
                    <MenuToggle
                      testID="menu-testnet-mode"
                      label={ACTIVE_APP_ENVIRONMENT === 'staging' && STAGING_MAINNET_OPT_IN ? 'Staging mode' : 'Testnet mode'}
                      checked={ACTIVE_APP_ENVIRONMENT === 'staging'}
                      leading={<AppIcon name="server" size={16} color={colors.text} />}
                      onValueChange={(checked) => {
                        setActionsDropdownOpen(false);
                        applyAppEnvironment(checked ? 'staging' : 'prod');
                      }}
                    />
                  )}

                  {INTERNAL_TOOLS_ENABLED && (
                  <MenuOption
                    onPress={() => setActionsMenuView('pool')}
                  >
                    <AppIcon
                      name="layers-intersect"
                      size={16}
                      color={colors.text}
                    />
                    <Text className="flex-1 font-pp-sans text-[14px] text-text">
                      Pool
                    </Text>
                    <View className="h-[20px] w-[20px] shrink-0 items-center justify-center"><AppIcon name="chevron-right" size={18} color={colors.textSecondary} /></View>
                  </MenuOption>
                  )}
                  {/* Saved names for recipient addresses, with import/export (components/contacts). */}
                  <MenuOption
                    onPress={() => { setActionsDropdownOpen(false); setContactsOpen(true); }}
                    testID="menu-contacts"
                  >
                    {/* nw-keep(data-color): glyph color is a theme token into the vector-icon sink */}
                    <AppIcon name="users" size={16} color={colors.text} />
                    <Text className="flex-1 font-pp-sans text-[14px] text-text">Contacts</Text>
                  </MenuOption>
                  {/* One entry for the app's route and optional custom endpoints. */}
                  {!activeIsNonEvm && (Platform.OS === 'web' || TOR_ON_DEVICE) && (
                  <MenuOption
                    onPress={() => { setActionsDropdownOpen(false); openCustomRpcModal(); }}
                    testID="menu-custom-rpc"
                  >
                    {/* nw-keep(data-color): glyph color is a theme token into the vector-icon sink */}
                    <AppIcon name="world" size={16} color={TOR_IN_FORCE || customRpcInForce ? colors.primary : colors.text} />
                    <Text className="flex-1 font-pp-sans text-[14px] text-text">
                      {TOR_IN_FORCE ? 'Connection settings · anon-rpc on' : customRpcInForce ? 'Connection settings · custom RPC' : 'Connection settings'}
                    </Text>
                  </MenuOption>
                  )}
                  <MenuOption
                    onPress={keySession ? () => { setActionsDropdownOpen(false); signOutAccountKey(); mobileAccountKeys.signedOut(); } : handleDisconnect}
                  >
                    <AppIcon
                      name="logout"
                      size={16}
                      color={colors.text}
                    />
                    <Text className="font-pp-sans text-[14px] text-text">
                      Sign Out
                    </Text>
                  </MenuOption>
                  </>
                  )}
                </ScrollView>
              </HeaderMenu>
            )}
          </View>

          <View className="relative z-[99999]">
            <UtilityIconButton
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={`Switch to ${colorScheme === 'dark' ? 'light' : 'dark'} mode`}
              onPress={handleThemeToggle}
            >
              <AppIcon
                name={colorScheme === 'dark' ? "sun" : "moon"}
                size={20}
                color={colors.text}
              />
            </UtilityIconButton>
          </View>
        </View>
      </View>

      <AccountKeyExportModal visible={exportKeyOpen} onClose={() => setExportKeyOpen(false)} />
      <ErrorReportsModal visible={errorReportsOpen} onClose={() => setErrorReportsOpen(false)} />
      {contactsOpen ? <ContactsModal visible onClose={() => setContactsOpen(false)} /> : null}
      {/* Mounted only while open: closing unmounts it, so the code, key and QR go with it. */}
      {Platform.OS === 'web' && exportToMobileOpen ? (
        <AccountKeyToMobileModal visible onClose={() => setExportToMobileOpen(false)} />
      ) : null}

    </View>
  );
}
