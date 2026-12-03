// The My Pools cards for an account with nothing in the pools yet: how the
// pools work, a first-shield call to action and an empty activity state whose
// button puts the cursor in the Shield widget (Pat, 2026-12-02).
import { AccountEmptyRow, type AccountEmptyLayout } from '@/components/ui/account-empty-row';
import { Pill } from '@/components/ui/pill';
import { Fragment, useCallback } from 'react';
import { Text, View } from 'react-native';
import { useConnectActiveWallet } from '@/hooks/use-connect-active-wallet';
import { useRouter } from 'expo-router';
import { AppIcon, type IconName as AppIconName } from '@/components/ui/app-icon';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { requestShieldFocus } from '@/services/shield-focus';

/** Focus the home widget directly, or carry the request to it through navigation. */
export function useStartShielding(symbol?: string): () => void {
  const router = useRouter();
  return useCallback(() => {
    if (requestShieldFocus(symbol)) return;
    router.navigate({ pathname: '/', params: { action: 'shield' } });
  }, [router, symbol]);
}

const STEPS: { icon: AppIconName; title: string; body: string }[] = [
  { icon: 'shield', title: 'Shield assets', body: 'Choose an asset and amount, then confirm in your wallet.' },
  { icon: 'trending-up', title: 'Earn yield', body: 'Supported assets earn yield automatically while shielded.' },
  { icon: 'send', title: 'Use funds privately', body: 'Once approved, you can send, swap, or withdraw privately.' },
];

export function PrivacyPoolsSteps({ compact }: { compact: boolean }) {
  const { colorScheme } = useTheme();
  return (
    <View testID="privacy-pools-steps" className="gap-[12px] border-t border-border pt-[16px]">
      <Text className="font-pp-sans-semi-bold text-[14px] leading-[20px] text-text">How Privacy Pools works</Text>
      <View className={compact ? '' : 'flex-row'}>
        {STEPS.map((step, index) => (
          <Fragment key={step.title}>
            {index > 0 && <Text aria-hidden className={`self-center text-center font-pp-sans-medium text-[18px] leading-[24px] text-text-secondary ${compact ? '' : 'w-[28px]'}`}>{compact ? '↓' : '→'}</Text>}
            <View className={`onboarding-tile min-w-0 rounded-inner bg-background-secondary p-[14px] ${compact ? '' : 'flex-1'}`}>
              <View className="min-h-[20px] flex-row items-center gap-[7px]">
                {/* nw-keep(data-color): the step icon uses the current theme's secondary ink. */}
                <AppIcon name={step.icon} size={18} color={Colors[colorScheme].textSecondary} />
                <Text className="min-w-0 shrink font-pp-sans-semi-bold text-[15px] leading-[20px] text-text">{step.title}</Text>
                {index === 0 && <View className="ml-auto shrink-0 rounded-control bg-card-background"><Pill compact tone="chart-yield" label="Next" /></View>}
              </View>
              <Text className="mt-[6px] font-pp-sans text-[13px] leading-[18px] text-text-secondary">{step.body}</Text>
            </View>
          </Fragment>
        ))}
      </View>
    </View>
  );
}

export function EmptyTransactionRow({ scope, onSignIn, onStartShielding, layout = 'compact' }: { scope: 'mine' | 'all'; onSignIn?: () => void; onStartShielding?: () => void; layout?: AccountEmptyLayout }) {
  const startShielding = useStartShielding();
  return <AccountEmptyRow layout={layout}
    icon="list"
    title={onSignIn ? 'Sign in to view your account activity' : scope === 'mine' ? 'No transactions yet' : 'No pool activity yet'}
    description={scope === 'mine' ? 'Your deposits, transfers, and withdrawals will appear here.' : 'Activity across Privacy Pools will appear here.'}
    action={onSignIn ? 'Sign in' : 'Start shielding'}
    onPress={onSignIn ?? onStartShielding ?? startShielding}
    testID="empty-transaction-row"
    actionID={onSignIn ? 'activity-sign-in' : 'start-shielding'}
    personal={scope === 'mine'}
  />;
}

export function DisconnectedAccountRow({ description, testID, actionID }: {
  description: string; testID: string; actionID: string;
}) {
  const connectWallet = useConnectActiveWallet();
  return <AccountEmptyRow layout="text" icon="wallet" title="No wallet connected" description={description}
    action="Connect wallet" onPress={connectWallet} testID={testID} actionID={actionID} />;
}

export function AwaitingSignInRow({ subject, retry = false, onPress, testID, actionID }: {
  subject: string; retry?: boolean; onPress: () => void; testID: string; actionID: string;
}) {
  return <AccountEmptyRow layout="text" icon="lock"
    title={retry ? 'Could not load your account' : `Sign in to view your ${subject}`}
    description={retry ? 'Try again to load your balance and activity.' : 'Unlock your account with a wallet signature.'}
    action={retry ? 'Retry' : 'Sign in'} onPress={onPress} testID={testID} actionID={actionID} />;
}
