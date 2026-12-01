import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { DialogButton } from '@/components/ui/dialog-button';
import { InlineAction } from '@/components/ui/inline-action';
import { NoticeSurface } from '@/components/ui/notice-surface';
import { useState, type ReactNode } from 'react';
import {
  Platform,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useAccount } from 'wagmi';

import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { Logo } from '@/components/ui/logo';
import { useEmbeddedWallet } from '@/components/embedded-wallet-provider';
import { useOpenWalletPicker } from '@/components/wallet-connect-modal-provider';
import { smartWalletActive } from '@/config/smart-wallet';
import { PasskeySignInPanel } from '@/components/passkey-sign-in-panel';

// First-run onboarding for the seedphrase-free embedded smart wallet, styled
// with ppv2's theme tokens. Shows full-screen
// until the user has a wallet (or chooses to browse / connect an existing one).
// Only mounts when smartWalletActive() — otherwise ppv2's normal flow is intact.

const SKIP_KEY = 'ppv2_smartwallet_skipped_v1';

// nw-keep(platform-css): web pins the overlay with position:fixed (RN has no
// 'fixed'); the absolute/inset/centering all live in className. Native stays absolute.
const WEB_FIXED = Platform.OS === 'web' ? ({ position: 'fixed' } as object) : null;

function readSkipped(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SKIP_KEY) === '1';
  } catch {
    return false;
  }
}
function writeSkipped() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SKIP_KEY, '1');
  } catch {
    // ignore
  }
}

export function SmartWalletOnboardingOverlay({ children }: { children: ReactNode }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];

  const { isConnected } = useAccount();
  const { exists, passkeyAvailable, busy, error, create, unlock, recover } = useEmbeddedWallet();
  const openWalletPicker = useOpenWalletPicker();

  // Flag OFF (web without the flag): never touch localStorage — the overlay
  // must be a pure no-op then. Every other storage/probe path is behind the
  // same gate (shouldShow below, EmbeddedWalletProvider.refresh()).
  const [skipped, setSkipped] = useState(() => (smartWalletActive() ? readSkipped() : false));

  const shouldShow = smartWalletActive() && exists !== null && !isConnected && !skipped;

  // Keep route and activity state mounted while the first-run screen is up.
  // Native accessibility traversal otherwise reaches the dock behind it.
  const app = Platform.OS === 'web' ? children : (
    <View className="flex-1" accessibilityElementsHidden={shouldShow}
      importantForAccessibility={shouldShow ? 'no-hide-descendants' : 'auto'}>
      {children}
    </View>
  );
  if (!shouldShow) return <>{app}</>;

  const hasExisting = exists === true;

  const onPrimary = async () => {
    try {
      if (hasExisting) await unlock();
      else await create();
    } catch {
      // surfaced via context error
    }
  };
  const onRecover = async () => {
    try {
      await recover();
    } catch {
      // surfaced via context error
    }
  };
  const onConnectExisting = async () => {
    writeSkipped();
    setSkipped(true);
    await openWalletPicker();
  };
  const onSkip = () => {
    writeSkipped();
    setSkipped(true);
  };

  const primaryLabel = hasExisting ? 'Unlock wallet' : 'Create wallet';
  const subtitle = hasExisting ? 'Unlock to continue.' : passkeyAvailable
    ? 'Create a wallet secured by your passkey.'
    : 'Create a wallet secured on this device.';

  const onboarding = (
    <View accessibilityViewIsModal
      className="absolute inset-0 z-[1000] bg-background"
      style={WEB_FIXED}
      pointerEvents="auto"
    >
      {/* Scrolls so the lower actions stay reachable on short phones. */}
      <ScrollView
        className="flex-1"
        contentContainerClassName="grow items-center justify-center p-[24px]"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View className="w-full max-w-[420px] gap-[20px] py-[20px]">
          <Logo width={44} height={44} variant={colorScheme === 'dark' ? 'white' : 'black'} />
          <View className="gap-[8px]">
            <Text accessibilityRole="header" className="font-pp-bold text-[36px] leading-[40px] tracking-[-1.5px] text-text">
              Your private wallet
            </Text>
            <Text className="font-pp-regular text-[16px] leading-[24px] text-text-secondary">{subtitle}</Text>
          </View>

          {error ? (
            <NoticeSurface tone="danger" className="mb-[16px] self-stretch p-[12px]">
              <Text className="text-center font-pp-regular text-[13px] text-danger">{error}</Text>
            </NoticeSurface>
          ) : null}

          <View className="gap-[10px]">
            <DialogButton variant="primary" onPress={onPrimary} disabled={busy}
              leading={busy ? <ProgressIndicator color={colors.buttonActionText} /> : undefined}>{primaryLabel}</DialogButton>
            {Platform.OS !== 'web' && <PasskeySignInPanel colors={colors} secondarySignIn />}
          </View>
          <View className="items-center">
            {!hasExisting && passkeyAvailable && <InlineAction onPress={onRecover} disabled={busy}>Recover with passkey</InlineAction>}
            <InlineAction onPress={onConnectExisting} disabled={busy}>Connect an existing wallet</InlineAction>
            <InlineAction onPress={onSkip} disabled={busy}>Browse the pools →</InlineAction>
          </View>
        </View>
      </ScrollView>
    </View>
  );
  return <>{app}{onboarding}</>;
}
