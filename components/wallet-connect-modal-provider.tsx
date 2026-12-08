import { ActionNotice, ActionNoticeText } from '@/components/ui/dialog-notice';
import { useWindowLayout } from '@/hooks/use-window-layout';
import { WalletChoice } from '@/components/ui/wallet-choice';
import { InlineAction } from '@/components/ui/inline-action';
import { compactPhoneLayout } from '@/services/header-nav';
import { CARD_SHADOW } from '@/components/ui/web-style-shims';
import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogActions, UtilityDialog } from '@/components/ui/utility-dialog';
import { AppIcon } from '@/components/ui/app-icon';
import { useLayoutEffect, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dropStaleWcSession } from '@/services/wc-stale-session';
import { isTelegramInAppBrowser, telegramOpenHint, isWalletTileDisabled, primaryMobileWalletIds, walletListMaxHeight, WALLET_OPEN_CHECK_MS, isTilePending, mobileOsFromUserAgent, mobileWalletLinksFor, shareablePageUrl, type MobileOs } from '@/services/wc-mobile-links';
import { View, Text, Pressable, Platform, Linking, ScrollView, useWindowDimensions } from 'react-native';
import { useAccount, useChainId, useConnect, useConnectionEffect } from 'wagmi';
import type { Connector } from 'wagmi';
import QRCode from 'react-native-qrcode-svg';

import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { StellarWalletOption } from '@/components/stellar-wallet-option';
import { isSupportedEvmChainId } from '@/config/chains';
import { useChainRouter } from '@/hooks/use-chain-router';
import { AccountKeySignIn } from '@/components/account-key-sign-in';
import { useMobileAccountKeys } from '@/components/mobile-account-keys-context';
import { PasskeySignInPanel } from '@/components/passkey-sign-in-panel';
import { PASSKEY_EOA_CONNECTOR_ID } from '@/services/passkey-eoa/constants';
import { useBackHandler } from '@/hooks/use-back-handler';
import { armAutoSignAfterConnect } from '@/services/auto-sign-after-connect';
import { HubErrorBoundary } from '@/components/home/hub-error-boundary';

// Quick check for whether the current browser actually has a
// window.ethereum-style provider attached. wagmi's generic `injected()`
// connector is always in the connectors[] (we add it in the config),
// but on a mobile browser without an in-app wallet there's no provider
// and the tile is dead — clicking it opens an empty wallet prompt and
// then errors. Filter the generic tile out when no provider is found.
// EIP-6963 announced wallets aren't affected: wagmi only adds them to
// connectors[] when they actually announce, so they're pre-filtered.
function hasWindowEthereum(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { ethereum?: unknown };
  return typeof w.ethereum !== 'undefined' && w.ethereum !== null;
}

// Wallets whose universal links accept a WalletConnect URI. iOS does not
// reliably route a bare `wc:` link to an installed wallet, and in-app browsers
// (Telegram) drop custom schemes, so each row navigates to the wallet's https
// link from the tap itself.
const DEEPLINK_WALLETS = [
  { name: 'MetaMask', base: 'https://metamask.app.link/wc?uri=' },
  { name: 'Trust Wallet', base: 'https://link.trustwallet.com/wc?uri=' },
  { name: 'Rainbow', base: 'https://rnbwapp.com/wc?uri=' },
  { name: 'Coinbase Wallet', base: 'https://go.cb-w.com/wc?uri=' },
] as const;

// No display_uri by then means the provider or relay never came up.
const WC_URI_TIMEOUT_MS = 30_000;

// Must run synchronously inside a press handler. On web, react-native-web's
// Linking.openURL uses window.open(…, 'noopener'), which iOS and in-app
// browsers ignore for app links and which always resolves.
function openWalletLink(href: string): void {
  console.info('[wc] open link', href.split(':')[0]);
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.location.href = href;
    return;
  }
  void Linking.openURL(href).catch(() => {});
}

function isTelegramWebView(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { TelegramWebviewProxy?: unknown; navigator?: Navigator };
  return isTelegramInAppBrowser(w.navigator?.userAgent, typeof w.TelegramWebviewProxy !== 'undefined');
}

interface WalletConnectModalContextValue {
  /** Open the wallet picker. Resolves once the user picks (or dismisses). */
  open: () => Promise<void>;
  /** Dismiss the picker (no-op while a connect is in flight). */
  close: () => void;
  /** Whether the picker is currently shown — consumed by the URL bridge. */
  isOpen: boolean;
}

const OpenWalletPickerContext = createContext<WalletConnectModalContextValue['open']>(async () => {});

export function useOpenWalletPicker() {
  return useContext(OpenWalletPickerContext);
}

const WalletConnectModalContext = createContext<WalletConnectModalContextValue>({
  open: async () => {},
  close: () => {},
  isOpen: false,
});

interface WalletOption {
  /** Stable key for React lists + pendingId tracking. Distinct from
   * connector.uid because the mobile "Open in installed wallet" tile
   * shares its connector with the WalletConnect tile. */
  uid: string;
  /** Connector to feed into wagmi's connectAsync. */
  connector: Connector;
  /** Human-readable label shown in the picker tile. */
  label: string;
  /** Sub-label rendered under the title (e.g. "MetaMask, Rabby, …"). */
  description: string;
  /** Sibling tile under WalletConnect on mobile that deep-links the
   * generated wc: URI to the OS-registered wallet instead of showing
   * the QR. Same WC session under the hood, different transport. */
  kind?: 'wc-deeplink' | 'wc-link';
  /** kind 'wc-link': builds the wallet link from the pre-created pairing URI. */
  href?: (uri: string, pageUrl: string, os?: MobileOs) => string;
  /** kind 'wc-link': vendored icon data URI (the connector icon is WalletConnect's). */
  icon?: string;
  /** kind 'wc-link': listed under "More wallets". */
  more?: boolean;
  /** kind 'wc-link': false when the link does not carry the pairing URI. */
  needsUri?: boolean;
}

// The hidden attempt that creates the pairing URI when a mobile picker opens.
const PREPARE_UID = 'wc:prepare';

// Prefer individually discovered wallets; window.ethereum is a legacy fallback
// when none are discovered, since it cannot reliably select among extensions.
function pickWalletOptions(connectors: readonly Connector[], isMobile: boolean): WalletOption[] {
  const seen = new Set<string>();
  const out: WalletOption[] = [];
  const ethProviderPresent = hasWindowEthereum();
  const hasDiscoveredWallets = connectors.some(isDetectedWallet);

  for (const c of connectors) {
    // The embedded (passkey) smart wallet has its own create/unlock onboarding —
    // it isn't a "connect existing wallet" option, so keep it out of this picker.
    if (c.id === 'pools-embedded') {
      continue;
    }
    // The passkey EOA (native) has its own sign-in panel above the list.
    if (c.id === PASSKEY_EOA_CONNECTOR_ID) {
      continue;
    }

    // Hide the legacy fallback when unavailable or discovery offers an explicit choice.
    if (c.type === 'injected' && c.id === 'injected' && (!ethProviderPresent || hasDiscoveredWallets)) {
      continue;
    }

    const dedupeKey = `${c.id}:${c.name}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    let description: string;
    switch (c.type) {
      case 'walletConnect':
        description = 'Scan a QR code with a mobile wallet';
        break;
      case 'injected':
        description = c.id === 'injected'
          ? 'MetaMask, Rabby, Brave, …'
          : 'Detected in this browser';
        break;
      default:
        description = c.name;
    }

    // wagmi's generic `injected()` connector calls itself "Injected",
    // which is jargon to anyone outside wallet-developer land. Show
    // "Browser Wallet" instead. EIP-6963-announced wallets keep their
    // self-reported name (MetaMask, Rabby, …) because that's a real
    // brand the user recognises.
    const label = c.type === 'injected' && c.id === 'injected' ? 'Browser Wallet' : c.name;

    out.push({
      uid: c.uid,
      connector: c,
      label,
      description,
    });
  }

  // Mobile web without an injected wallet (regular Safari/Chrome): scanning a
  // QR on the same phone makes no sense. Replace the WalletConnect tile with
  // one tile per wallet. The pairing URI is created when the picker opens
  // (prepare), so each tap follows its link synchronously.
  if (isMobile && !ethProviderPresent && Platform.OS === 'web') {
    const wcIdx = out.findIndex((o) => o.connector.type === 'walletConnect');
    if (wcIdx >= 0) {
      const wc = out[wcIdx];
      const os = mobileOs();
      const primary = primaryMobileWalletIds(os);
      out.splice(wcIdx, 1, ...mobileWalletLinksFor(os).map((l): WalletOption => ({
        uid: `${wc.connector.uid}:${l.id}`,
        connector: wc.connector,
        label: l.name,
        description: l.id === 'other' ? 'Choose from your installed wallets' : l.needsUri ? 'Open the app to connect' : 'Use this page in the Base app',
        kind: 'wc-link',
        href: l.href,
        needsUri: l.needsUri,
        icon: l.icon,
        // Android: the bare wc: tap raises the native "Open with" sheet of installed
        // wallets, so that is the one tile; the per-wallet list sits behind "Other options".
        more: !primary.has(l.id),
      })));
    }
  }

  return out.sort((a, b) => Number(isDetectedWallet(b.connector)) - Number(isDetectedWallet(a.connector)));
}

function mobileOs(): MobileOs {
  if (typeof navigator === 'undefined') return 'other';
  return mobileOsFromUserAgent(navigator.userAgent, navigator.maxTouchPoints);
}

function isDetectedWallet(connector: Connector): boolean {
  return connector.type === 'injected' && connector.id !== 'injected';
}

export function WalletOptionRow({ option, isPending, disabled, onPress }: {
  option: WalletOption; isPending: boolean; disabled: boolean; onPress: () => void;
}) {
  return <WalletChoice label={option.label} disabled={disabled} busy={isPending} onPress={onPress}
    installed={isDetectedWallet(option.connector)} icon={option.kind === 'wc-link' ? option.icon : option.connector.icon}
    glyph={option.kind === 'wc-deeplink' || option.kind === 'wc-link' ? 'device-mobile' : option.connector.type === 'walletConnect' ? 'qrcode' : 'wallet'}
    detail={isPending ? (option.kind === 'wc-link' ? 'Preparing…' : 'Connecting…') : isDetectedWallet(option.connector) ? 'Browser extension' : option.description} />;
}

/** One subtle line while the shared pairing link is created. */
export function WalletLinksPreparing() {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  return (
    <View className="flex-row items-center gap-[6px] px-[2px]" accessibilityLiveRegion="polite">
      <ProgressIndicator color={colors.textMuted} />
      <Text className="font-pp-regular text-[12px] text-text-secondary">Preparing wallet links</Text>
    </View>
  );
}

export function MoreWalletsButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="interaction-control min-h-[44px] flex-row items-center justify-center gap-[6px] rounded-control">
      <Text className="font-pp-medium text-[13px] text-text-secondary">{label}</Text>
      <AppIcon name="chevron-down" size={14} color={colors.textMuted} />
    </Pressable>
  );
}

/**
 * The connector-picking brain, extracted so any surface can host the wallet
 * list — the connect modal below and the ActionHub's inline picker both consume it.
 * Owns the option list, the in-flight connector, the WalletConnect URI (we
 * render our own QR; showQrModal is false in the wagmi config) and error
 * normalization. `onConnected` fires after a successful connectAsync.
 */
export function useWalletPicker(onConnected?: () => void) {
  const { connectors, connectAsync } = useConnect();
  // Live connection mirror for the "incompatible receiver" quirk below: some
  // injected providers (Brave shims, multi-provider proxies) hand wagmi a
  // broken thenable, so connectAsync THROWS while the connection itself
  // completes fine a beat later. The catch must not paint that as a failure.
  const { isConnected: liveConnected, address: liveAddress } = useAccount();
  const liveConnectedRef = useRef(liveConnected);
  useLayoutEffect(() => { liveConnectedRef.current = liveConnected; });
  const liveAddressRef = useRef(liveAddress);
  useLayoutEffect(() => { liveAddressRef.current = liveAddress; });
  // 540 mirrors the breakpoint other ppv2 modals use (transfer, deposit, …).
  const isMobile = useWindowLayout(size => compactPhoneLayout(size.width));

  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  // WalletConnect URI emitted by the connector once a session is
  // proposed. Set by the 'message' event listener below; rendered as a
  // QR code so users with a mobile wallet can scan to connect — same
  // contract wagmi's bundled QR modal would have honored, just without
  // the @reown/appkit dependency.
  const [wcUri, setWcUri] = useState<string | null>(null);
  // 'wallets' lists universal links for the installed-wallet tile; 'qr' is the scan view.
  const [wcView, setWcView] = useState<'qr' | 'wallets'>('qr');
  // Pairing URI created when a mobile picker opens, for the per-wallet tiles.
  const [preparedUri, setPreparedUri] = useState<string | null>(null);
  // Set when a tapped wallet link left the page visible: offer Open + Copy.
  const [notOpened, setNotOpened] = useState<{ label: string; href: string; uri: string | null } | null>(null);
  // (Declared after notOpened: the lifecycle test reads state by position.)
  // Tile tapped before the pairing URI existed: pending until the prepare ends.
  const [waitingUid, setWaitingUid] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [pairingTimedOut, setPairingTimedOut] = useState(false);
  const openCheckRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uriTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageOffRef = useRef<(() => void) | null>(null);
  // Only the current attempt may update the picker or remove its listener.
  const attemptRef = useRef(0);
  // Armed when connectAsync died on the broken-thenable quirk: the connect
  // is usually still IN FLIGHT in the wallet (the user hasn't even approved
  // yet), so no timer can judge it — the isConnected effect below resolves
  // it whenever the approval lands.
  const quirkPendingRef = useRef(false);

  const options = useMemo(() => pickWalletOptions(connectors, isMobile), [connectors, isMobile]);

  const detachMessageListener = useCallback(() => {
    if (uriTimeoutRef.current) {
      clearTimeout(uriTimeoutRef.current);
      uriTimeoutRef.current = null;
    }
    if (messageOffRef.current) {
      messageOffRef.current();
      messageOffRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    attemptRef.current += 1;
    detachMessageListener();
    if (openCheckRef.current) clearTimeout(openCheckRef.current);
  }, [detachMessageListener]);

  const reset = useCallback(() => {
    attemptRef.current += 1;
    setError(null);
    setPendingId(null);
    setWcUri(null);
    setWcView('qr');
    setPreparedUri(null);
    setNotOpened(null);
    setWaitingUid(null);
    setShowMore(false);
    setPairingTimedOut(false);
    if (openCheckRef.current) {
      clearTimeout(openCheckRef.current);
      openCheckRef.current = null;
    }
    quirkPendingRef.current = false;
    detachMessageListener();
  }, [detachMessageListener]);

  const showQr = useCallback(() => setWcView('qr'), []);

  // Resolve a quirk-interrupted connect the moment the connection actually
  // lands — however long the wallet approval takes.
  useEffect(() => {
    if (liveConnected && quirkPendingRef.current) {
      quirkPendingRef.current = false;
      setError(null);
      armAutoSignAfterConnect(liveAddress ?? null);
      onConnected?.();
    }
  }, [liveConnected, liveAddress, onConnected]);

  const pick = useCallback(async (option: WalletOption) => {
    const attempt = ++attemptRef.current;
    const t0 = Date.now();
    const wcLog = (step: string, extra?: unknown) => console.info(`[wc] ${step} +${Date.now() - t0}ms`, option.kind ?? option.connector.type, extra ?? '');
    wcLog('pick', { id: option.connector.id, ua: typeof navigator !== 'undefined' ? navigator.userAgent : '' });
    const isCurrent = () => attemptRef.current === attempt;
    detachMessageListener();
    quirkPendingRef.current = false;
    setPairingTimedOut(false);
    setPendingId(option.uid);
    setError(null);
    setWcUri(null);
    setWcView('qr');
    if (option.uid === PREPARE_UID) setPreparedUri(null);

    // For WalletConnect we render our own QR (showQrModal: false in the
    // wagmi config). The connector emits a 'message' event with
    // { type: 'display_uri', data: '<wc:1@2?...>' } when the session
    // proposal is generated. Capture it here:
    //   - kind 'wc-deeplink' → list wallets to open. The link has to be
    //     followed from a tap, and this event arrives seconds after one.
    //   - otherwise → render via react-native-qrcode-svg.
    // Detached after the connect promise settles regardless of outcome.
    if (option.connector.type === 'walletConnect') {
      const handler = (msg: unknown) => {
        wcLog('message', (msg as { type?: unknown } | null)?.type);
        if (!isCurrent()) return;
        if (
          typeof msg === 'object' && msg !== null &&
          'type' in msg && (msg as { type?: unknown }).type === 'display_uri' &&
          'data' in msg && typeof (msg as { data?: unknown }).data === 'string'
        ) {
          const uri = (msg as { data: string }).data;
          wcLog('display_uri', uri.slice(0, 3));
          if (uriTimeoutRef.current) {
            clearTimeout(uriTimeoutRef.current);
            uriTimeoutRef.current = null;
          }
          if (option.uid === PREPARE_UID) {
            // Pre-created pairing: the tiles stay, enabled now that a tap can
            // follow a link synchronously. connectAsync keeps waiting below.
            setPreparedUri(uri);
            setPendingId(null);
            return;
          }
          setWcView(option.kind === 'wc-deeplink' ? 'wallets' : 'qr');
          setWcUri(uri);
        }
      };
      option.connector.emitter.on('message', handler);
      messageOffRef.current = () => option.connector.emitter.off('message', handler);
      // connectAsync never settles when the provider cannot reach the relay.
      uriTimeoutRef.current = setTimeout(() => {
        uriTimeoutRef.current = null;
        wcLog('uri timeout');
        if (!isCurrent()) return;
        attemptRef.current += 1;
        detachMessageListener();
        setPendingId(null);
        const mobilePairing = option.uid === PREPARE_UID;
        setPairingTimedOut(mobilePairing);
        setError(mobilePairing ? 'Couldn’t reach WalletConnect.' : 'Couldn’t reach WalletConnect. Check your connection and try again.');
      }, WC_URI_TIMEOUT_MS);
    }

    try {
      // A WalletConnect session left over from an earlier attempt that never
      // reached wagmi makes the connector skip the pairing: no display_uri,
      // so no link or QR, just a spinner until the timeout. Drop it first.
      if (option.connector.type === 'walletConnect' && !liveConnectedRef.current) {
        wcLog('drop stale start');
        await dropStaleWcSession(option.connector);
        wcLog('drop stale done');
        if (!isCurrent()) return;
      }
      wcLog('connect start');
      const result = await connectAsync({ connector: option.connector });
      wcLog('connect resolved', result?.accounts?.length);
      // DEV-522: a connect the user just approved asks for the sign-in
      // signature straight away (see services/auto-sign-after-connect.ts).
      // Armed even when this attempt is no longer current: the connection's
      // own event closes the picker (close -> reset) before this line runs,
      // and the user did approve this account. The arm is address-scoped, so
      // a newer attempt that connected another account drops it.
      armAutoSignAfterConnect(result?.accounts?.[0] ?? null);
      if (isCurrent()) onConnected?.();
    } catch (err) {
      if (!isCurrent()) return;
      const message = err instanceof Error ? err.message : String(err);
      wcLog('connect error', message.slice(0, 200));
      // User-rejected prompts are normal — surface a quieter message.
      if (/user rejected|user denied|user cancel/i.test(message)) {
        setError('Connection cancelled.');
      } else if (/incompatible receiver/i.test(message)) {
        // Broken-thenable quirk (see quirkPendingRef): the throw fires while
        // the wallet approval is still pending, so NEVER show this error and
        // never judge it on a timer — the user may take arbitrarily long to
        // approve. The isConnected effect above completes the flow when the
        // connection lands; until then the picker just stays open.
        if (liveConnectedRef.current) {
          armAutoSignAfterConnect(liveAddressRef.current ?? null);
          onConnected?.();
        } else {
          quirkPendingRef.current = true;
        }
      } else {
        setError(message);
      }
      // An expired or failed pairing cannot be opened any more.
      if (option.uid === PREPARE_UID) setPreparedUri(null);
    } finally {
      if (isCurrent()) {
        attemptRef.current += 1;
        setPendingId(null);
        detachMessageListener();
      }
    }
  }, [connectAsync, detachMessageListener, onConnected]);

  const linkConnector = useMemo(() => options.find((o) => o.kind === 'wc-link')?.connector ?? null, [options]);
  const preparedUriRef = useRef(preparedUri);
  useLayoutEffect(() => { preparedUriRef.current = preparedUri; });
  const pendingIdRef = useRef(pendingId);
  useLayoutEffect(() => { pendingIdRef.current = pendingId; });

  // Mobile picker opened: create the pairing now so the wc URI exists before
  // the tap. Same WalletConnect relay request the old flow made on tap.
  const prepare = useCallback(() => {
    if (!linkConnector || preparedUriRef.current || pendingIdRef.current) return;
    console.info('[wc] prepare pairing on picker open');
    void pick({ uid: PREPARE_UID, connector: linkConnector, label: '', description: '', kind: 'wc-link' });
  }, [linkConnector, pick]);

  // Tap on a per-wallet tile. Nothing is awaited before the navigation: an
  // app link followed after an await is dropped by mobile browsers.
  const openLink = useCallback((option: WalletOption) => {
    if (option.kind !== 'wc-link' || !option.href) return;
    const uri = preparedUriRef.current;
    if (option.needsUri !== false && !uri) {
      console.info('[wc] tap before uri', option.label);
      setWaitingUid(option.uid);
      prepare();
      return;
    }
    const pageUrl = typeof window !== 'undefined' ? shareablePageUrl(window.location) : '';
    const href = option.href(uri ?? '', pageUrl, mobileOs());
    console.info('[wc] tap', option.label);
    setNotOpened(null);
    openWalletLink(href);
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (openCheckRef.current) clearTimeout(openCheckRef.current);
    openCheckRef.current = setTimeout(() => {
      openCheckRef.current = null;
      const visible = document.visibilityState === 'visible';
      console.info('[wc] open check', option.label, visible ? 'still visible' : 'left page');
      if (visible) setNotOpened({ label: option.label, href, uri: option.needsUri === false ? null : uri });
    }, WALLET_OPEN_CHECK_MS);
  }, [prepare]);

  // Only the tapped tile is pending. The shared pairing prepare is shown once
  // (preparingLinks), never as every tile spinning.
  const preparingLinks = pendingId === PREPARE_UID;
  if (!preparingLinks && waitingUid !== null) setWaitingUid(null);
  const isOptionPending = useCallback((option: WalletOption) =>
    isTilePending(pendingId, option.uid, PREPARE_UID) || (preparingLinks && waitingUid === option.uid), [pendingId, preparingLinks, waitingUid]);
  const isOptionDisabled = useCallback((option: WalletOption) =>
    isWalletTileDisabled({ pendingId, prepareUid: PREPARE_UID, isLink: option.kind === 'wc-link', needsUri: option.needsUri !== false }), [pendingId]);
  const shownOptions = useMemo(() => (showMore ? options : options.filter((o) => !o.more)), [options, showMore]);
  const moreCount = options.length - shownOptions.length;
  const expandMore = useCallback(() => setShowMore(true), []);
  const moreLabel = options.some((o) => o.kind === 'wc-link' && o.href && o.uid.endsWith(':other')) ? 'Other options' : 'More wallets';
  const select = useCallback((option: WalletOption) => {
    if (option.kind === 'wc-link') openLink(option);
    else void pick(option);
  }, [openLink, pick]);

  return { options, shownOptions, moreCount, moreLabel, expandMore, preparingLinks, error, pendingId, wcUri, wcView, showQr, pick, reset, isMobile, prepare, pairingTimedOut, canRePrepare: !preparedUri, select, isOptionPending, isOptionDisabled, notOpened, openLink: openWalletLink };
}

export function walletPickerTitle(picker: ReturnType<typeof useWalletPicker>, accountKey: boolean) {
  if (accountKey) return 'Use an account key';
  if (!picker.wcUri) return 'Connect Wallet';
  return picker.wcView === 'wallets' ? 'Open your wallet' : 'Scan with your wallet';
}

export function WalletPickerBody({ picker, showAccountKey, setShowAccountKey, onClose, error = picker.error }: {
  picker: ReturnType<typeof useWalletPicker>; showAccountKey: boolean; setShowAccountKey: (show: boolean) => void;
  onClose: () => void; error?: string | null;
}) {
  const { options, shownOptions, moreCount, moreLabel, expandMore, preparingLinks, wcUri, wcView, showQr, reset, isMobile, select, isOptionPending, isOptionDisabled, notOpened, prepare, canRePrepare } = picker;
  const hasLinks = options.some((o) => o.kind === 'wc-link');
  const inTelegram = useMemo(() => isTelegramWebView(), []);
  const [walletAreaHeight, setWalletAreaHeight] = useState(0);
  // Android's collapsed chooser has only one row and no spare list space.
  const reserveRecoverySpace = inTelegram && shownOptions.filter(option => option.kind === 'wc-link').length > 1;
  const holdWalletArea = reserveRecoverySpace && !!notOpened && walletAreaHeight > 0;
  const canRetry = !!error && hasLinks && canRePrepare && !wcUri && !showAccountKey && !preparingLinks;
  const showTimeoutNotice = canRetry && picker.pairingTimedOut;
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const mobileAccountKeys = useMobileAccountKeys();
  const { height: windowHeight } = useWindowDimensions();
  const stellarWalletOption = <StellarWalletOption key="stellar" onConnected={onClose} />;
  const walletRows = shownOptions.map((option) => {
    const isPending = isOptionPending(option);
    const disabled = isOptionDisabled(option);
    return <WalletOptionRow key={option.uid} option={option} isPending={isPending} disabled={disabled} onPress={() => select(option)} />;
  });
  const walletConnectIndex = shownOptions.findIndex((option) => option.connector.type === 'walletConnect');
  walletRows.splice(walletConnectIndex < 0 ? walletRows.length : walletConnectIndex, 0, stellarWalletOption);

  return (
    <View className="gap-[8px] pt-[4px]">
      {/* Native: passkey sign-in + account picker first. Renders nothing on web. */}
      {!showAccountKey && !wcUri && <PasskeySignInPanel colors={colors} onDone={onClose} />}

      {showAccountKey ? (
        <AccountKeySignIn colors={colors} onBack={() => setShowAccountKey(false)}
          onDone={onClose} />
      ) : wcUri ? (
        wcView === 'wallets'
          ? <WalletDeepLinkList uri={wcUri} onShowQr={showQr} onBack={reset} />
          : <WalletConnectQr uri={wcUri} onBack={reset} />
      ) : options.length === 0 ? (
        <View className="gap-[12px]">
          <Text className="font-pp-regular text-[14px] leading-[22px] text-text-secondary">
            {isMobile
              ? 'Open this page in your wallet’s browser, or get a wallet to connect.'
              : 'No wallet detected. Get a wallet below, then return here to connect.'}
          </Text>
          <View className="gap-[10px]">
            {[
              { name: 'MetaMask', url: 'https://metamask.io' },
              { name: 'Ambire', url: 'https://ambire.com' },
            ].map((wallet) => (
              <Pressable
                key={wallet.name}
                accessibilityRole="link"
                onPress={() => { void Linking.openURL(wallet.url); }}
                className="interaction-control min-h-[32px] flex-row items-center justify-between rounded-control border border-border-light bg-background-secondary px-[18px] py-[4px]"
              >
                <Text className="font-pp-medium text-[15px] text-text">Get {wallet.name}</Text>
                <AppIcon name="external-link" size={16} color={colors.textSecondary} />
              </Pressable>
            ))}
          </View>
        </View>
      ) : (
        <View className="gap-[8px]">
          {preparingLinks && <WalletLinksPreparing />}
          {showTimeoutNotice && (
            <ActionNotice tone="danger">
              <ActionNoticeText>{error}</ActionNoticeText>
              <DialogButton compact className="self-start" onPress={prepare}>Try again</DialogButton>
            </ActionNotice>
          )}
          {/* nw-keep(measured-or-inset): keep the measured wallet area height while the Telegram fallback takes space from the list. */}
          <View className="gap-[8px]" style={holdWalletArea ? { height: walletAreaHeight } : undefined}
            onLayout={reserveRecoverySpace && !notOpened ? (event) => setWalletAreaHeight(event.nativeEvent.layout.height) : undefined}>
            {/* nw-keep(measured-or-inset): the scroll limit follows the viewport height. */}
            <ScrollView className="grow-0 shrink" style={{ maxHeight: walletListMaxHeight(windowHeight) }} contentContainerClassName="gap-[8px]" keyboardShouldPersistTaps="handled">
              {walletRows}
            </ScrollView>
            {moreCount > 0 && <MoreWalletsButton label={moreLabel} onPress={expandMore} />}
            {notOpened && <WalletNotOpened {...notOpened} />}
          </View>
        </View>
      )}

      {!showAccountKey && !wcUri && options.length === 0 && stellarWalletOption}

      {/* Wallet-less path: sign in with an exported account key. */}
      {!showAccountKey && !wcUri && (
        <View className="items-start"><InlineAction onPress={() => setShowAccountKey(true)}>Use an account key</InlineAction></View>
      )}

      {/* Native app: bring an account key over from the web by QR. */}
      {mobileAccountKeys.available && !showAccountKey && !wcUri ? (
        <View className="gap-[6px]">
          <Pressable
            onPress={() => { onClose(); mobileAccountKeys.open('import'); }}
            accessibilityRole="button"
            testID="wallet-modal-import-key-from-web"
            className="interaction-control min-h-[32px] flex-row items-center justify-center gap-[8px] rounded-control border border-border-light bg-background px-[16px]"
          >
            <AppIcon name="device-mobile" size={16} color={colors.text} />
            <Text className="font-pp-medium text-[14px] text-text">Import account key from web</Text>
          </Pressable>
          {mobileAccountKeys.count > 0 ? (
            <Pressable onPress={() => { onClose(); mobileAccountKeys.open('list'); }} hitSlop={8}>
              <Text className="py-[6px] text-center font-pp-medium text-[12px] text-text-secondary underline">
                Saved keys on this phone ({mobileAccountKeys.count})
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {error && !picker.pairingTimedOut && (
        <Text className="font-pp-regular text-[12px] text-danger">{error}</Text>
      )}
      {/* The pairing failed or timed out: the wallet tiles need a new one.
          Only then: with a pairing still held, prepare() is a no-op, so an
          error from another connector (a cancelled passkey) gets no button. */}
      {canRetry && !showTimeoutNotice && (
        <View className="items-start"><InlineAction onPress={prepare}>Try again</InlineAction></View>
      )}
    </View>
  );
}

export function WalletConnectModalProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  // Account-key sign-in view inside the picker (wallet-less sessions).
  const [showAccountKey, setShowAccountKey] = useState(false);
  const onConnected = useCallback(() => setIsOpen(false), []);
  const picker = useWalletPicker(onConnected);
  const { reset, prepare } = picker;
  const { selectChain } = useChainRouter();
  const evmChainId = useChainId();
  const open = useCallback(async () => {
    reset();
    setShowAccountKey(false);
    setIsOpen(true);
  }, [reset]);

  const close = useCallback(() => {
    // Dismissal is always allowed — a rejected WalletConnect deep-link can
    // leave connectAsync hanging until the proposal expires, which would
    // make the modal unclosable. reset() abandons the attempt; a late
    // success still closes through the live connection effect below.
    setIsOpen(false);
    setShowAccountKey(false);
    reset();
  }, [reset]);

  // Mobile: create the WalletConnect pairing as the picker opens.
  useEffect(() => {
    if (isOpen) prepare();
  }, [isOpen, prepare]);

  // An abandoned wallet approval can still connect outside the picker. Its
  // stale callback is ignored, but the actual connection closes any open modal.
  useConnectionEffect({ onConnect: ({ chainId, isReconnected }) => {
    if (isOpen && !isReconnected && chainId !== undefined) void selectChain(isSupportedEvmChainId(chainId) ? chainId : evmChainId);
    close();
  } });

  useBackHandler(isOpen, close);

  const value = useMemo(() => ({ open, close, isOpen }), [open, close, isOpen]);
  return (
    <OpenWalletPickerContext.Provider value={open}>
    <WalletConnectModalContext.Provider value={value}>
      {children}
      <UtilityDialog visible={isOpen} onClose={close} dismissOnBackdrop size="compact"
        title={walletPickerTitle(picker, showAccountKey)}>
        <HubErrorBoundary onRetry={close}>
          {isOpen && <WalletPickerBody picker={picker} showAccountKey={showAccountKey} setShowAccountKey={setShowAccountKey} onClose={close} />}
        </HubErrorBoundary>
      </UtilityDialog>
    </WalletConnectModalContext.Provider>
    </OpenWalletPickerContext.Provider>
  );
}

// QR + copy-uri block shown after the WalletConnect tile is picked. We
// keep the QR contained in a square white card regardless of theme so
// camera apps reading it have maximum contrast (react-native-qrcode-svg
// renders dark squares on a light background by default — it doesn't
// invert when the app's in dark mode).
export function WalletConnectQr({
  uri,
  onBack,
}: {
  uri: string;
  onBack: () => void;
}) {
  const { width } = useWindowDimensions();
  const [copied, setCopied] = useState(false);
  const { colorScheme } = useTheme();
  const copyResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copyResetRef.current) clearTimeout(copyResetRef.current);
  }, []);

  const handleCopy = useCallback(async () => {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(uri);
      } else {
        const Clipboard = await import('expo-clipboard');
        await Clipboard.setStringAsync(uri);
      }
      setCopied(true);
      if (copyResetRef.current) clearTimeout(copyResetRef.current);
      copyResetRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // No-op: failure to copy isn't worth surfacing as an error.
    }
  }, [uri]);

  // Hand off to whatever app the OS has registered for the `wc:` scheme.
  // On mobile this triggers the OS wallet picker (MetaMask Mobile,
  // Rainbow, Trust, …). On desktop most browsers prompt with "no app
  // configured" — harmless. AppKit puts this behind its "Open Wallet"
  // button; we mirror the behavior.
  const handleOpenInWallet = useCallback(() => openWalletLink(uri), [uri]);

  return (
    <View className="gap-[14px] py-[4px]">
      <Text className="font-pp-regular text-[12px] leading-[17px] text-text-secondary">
        Scan this code with your mobile wallet.
      </Text>

      <View
        className="self-center rounded-control bg-[#FFFFFF] p-[16px]"
        // nw-keep(platform-css): shared card shadow across platforms
        style={CARD_SHADOW[colorScheme]}
      >
        {/* nw-keep(svg-or-canvas): fixed QR module/background colors (theme-independent for scannability; QRCode color props) */}
        <QRCode
          value={uri}
          size={208}
          backgroundColor="#FFFFFF"
          color="#000000"
        />
      </View>

      <DialogActions>
        <DialogButton onPress={onBack}>Back to wallets</DialogButton>
        <DialogButton onPress={handleCopy} variant={compactPhoneLayout(width) ? 'secondary' : 'primary'} accessibilityLiveRegion="polite">
          {copied ? 'Copied!' : 'Copy connection link'}
        </DialogButton>
        {compactPhoneLayout(width) && <DialogButton variant="primary" onPress={handleOpenInWallet}>Open wallet app</DialogButton>}
      </DialogActions>
    </View>
  );
}

// Shown for the "Open in installed wallet" tile once the WalletConnect URI
// exists, so the wallet link is followed from a tap on this list.
export function WalletDeepLinkList({
  uri,
  onShowQr,
  onBack,
}: {
  uri: string;
  onShowQr: () => void;
  onBack: () => void;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const [notOpened, setNotOpened] = useState<string | null>(null);
  const checkRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inTelegram = useMemo(() => isTelegramWebView(), []);

  useEffect(() => () => {
    if (checkRef.current) clearTimeout(checkRef.current);
  }, []);

  const handleOpen = useCallback((name: string, href: string) => {
    setNotOpened(null);
    openWalletLink(href);
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    // A wallet that took the link backgrounds this page.
    if (checkRef.current) clearTimeout(checkRef.current);
    checkRef.current = setTimeout(() => {
      if (document.visibilityState === 'visible') setNotOpened(name);
    }, 1500);
  }, []);

  // The bare wc: link comes first: on Android it raises the OS chooser with
  // every installed wallet. Named universal links are the fallback.
  const rows = DEEPLINK_WALLETS.map((w) => ({ name: w.name, href: `${w.base}${encodeURIComponent(uri)}` }));

  return (
    <View className="gap-[8px]">
      <Pressable
        onPress={() => handleOpen('Your wallet', uri)}
        accessibilityRole="link"
        testID="wc-open-wallet"
        className="interaction-ink min-h-[32px] flex-row items-center justify-center gap-[8px] rounded-control bg-text px-[16px] py-[4px]"
      >
        <Text className="font-pp-semi-bold text-[14px] text-background">Open wallet</Text>
      </Pressable>
      <Text className="pt-[4px] font-pp-regular text-[12px] text-text-secondary">Or open a specific wallet</Text>
      {rows.map((row) => (
        <Pressable
          key={row.name}
          onPress={() => handleOpen(row.name, row.href)}
          accessibilityRole="link"
          className="interaction-control min-h-[32px] flex-row items-center justify-between rounded-control border border-border-light bg-background px-[16px] py-[4px]"
        >
          <Text className="font-pp-medium text-[14px] text-text">{row.name}</Text>
          <AppIcon name="external-link" size={16} color={colors.textSecondary} />
        </Pressable>
      ))}

      {notOpened && (
        <Text accessibilityLiveRegion="polite" className="font-pp-regular text-[12px] leading-[17px] text-text-secondary">
          {notOpened} didn’t open. {inTelegram ? telegramOpenHint(mobileOs()) : 'Check it’s installed, or connect with a QR code or link instead.'}
        </Text>
      )}

      <DialogActions>
        <DialogButton onPress={onBack}>Back to wallets</DialogButton>
        <DialogButton onPress={onShowQr}>Show QR code or copy link</DialogButton>
      </DialogActions>
    </View>
  );
}

async function copyText(text: string): Promise<void> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(text);
  } else {
    const Clipboard = await import('expo-clipboard');
    await Clipboard.setStringAsync(text);
  }
}

// A tapped wallet link left the page visible: retry from a real tap, or copy
// the pairing link to paste into the wallet.
export function WalletNotOpened({ label, href, uri }: { label: string; href: string; uri: string | null }) {
  const [copied, setCopied] = useState(false);
  return (
    <View className="gap-[8px] rounded-control border border-border-light px-[14px] py-[12px]">
      <Text accessibilityLiveRegion="polite" className="font-pp-regular text-[12px] leading-[17px] text-text-secondary">
        {label} didn’t open. {isTelegramWebView() ? telegramOpenHint(mobileOs()) : 'Check it’s installed.'}
      </Text>
      <DialogActions>
        {uri && <DialogButton onPress={() => { void copyText(uri).then(() => setCopied(true)).catch(() => {}); }}>
          {copied ? 'Copied' : 'Copy link'}
        </DialogButton>}
        <DialogButton variant="primary" accessibilityRole="link" testID="wc-retry-open"
          onPress={() => { console.info('[wc] retry open', label); openWalletLink(href); }}>Open</DialogButton>
      </DialogActions>
    </View>
  );
}

export function useWalletConnectModal(): WalletConnectModalContextValue {
  return useContext(WalletConnectModalContext);
}
