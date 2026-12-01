import { InlineFigureSkeleton } from '@/components/ui/share-figure';
import { DisclosureBody } from '@/components/ui/disclosure-body';
import { Card, CardDisclosureHeader } from '@/components/ui/card';
import { ActionButton, SecondaryButton } from '@/components/ui/action-controls';
import { TransactionStatusMark } from '@/components/pools/transaction-status-mark';
import { ACTION_CARD_LABEL_TYPE, NEUTRAL_CONTROL_FACE } from '@/components/ui/action-card-styles';
import { AppIcon } from '@/components/ui/app-icon';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { ChainLogo, chainLogoChainFor } from '@/components/ui/chain-logo';
import { getChainConfig } from '@/config/chains';
import type { KeystoreIdentityStatus } from '@/components/sdk-provider';
import { FINISH_SETUP_PRIMARY, PARTIAL_STATE_LABEL } from '@/services/receive-setup';

export function RegistrationCardFrame({ expanded, onToggle, summary, partialCount = 0, partial = false, warning = false, notice, children }: {
  expanded: boolean;
  onToggle: () => void;
  summary: string | null;
  partialCount?: number;
  partial?: boolean;
  warning?: boolean;
  notice?: React.ReactNode;
  children: React.ReactNode;
}) {
  const status = partial ? (partialCount ? `Setup incomplete on ${partialCount}` : 'Setup incomplete')
    : summary ? `Registered on ${summary}` : null;
  return (
    <Card noPadding testID="registration-status-card" className={warning ? '!border-warning' : undefined}>
      {notice}
      <CardDisclosureHeader title="Chain registration" expanded={expanded} onPress={onToggle}
        testID="registration-status-toggle" label={['Chain registration', status].filter(Boolean).join(', ')}
        detail={status && <Text className={`shrink font-pp-sans-medium text-[13px] leading-[18px] ${partial ? 'text-warning' : 'text-text-secondary'}`}>{status}</Text>} />
      <DisclosureBody expanded={expanded}>
        <View className="px-[20px] pb-[4px]">
          <Text className="pb-[6px] font-pp-sans text-[14px] leading-[20px] text-text-secondary">
            You can receive funds before registering. Register once per chain to spend or exit.
          </Text>
          {children}
        </View>
      </DisclosureBody>
    </Card>
  );
}

export const ChainRow = React.memo(function ChainRow({
  chainId,
  state,
  loading,
  canRegister,
  onRegister,
  onFinish,
  onRetry,
}: {
  chainId: number;
  state: KeystoreIdentityStatus | undefined;
  loading: boolean;
  canRegister: boolean;
  onRegister: (chainId: number) => void;
  onFinish: (chainId: number) => void;
  onRetry: (chainId: number) => void;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const name = getChainConfig(chainId)?.displayName ?? `Chain ${chainId}`;
  return (
    <View testID={`registration-row-${chainId}`} className="min-h-[44px] flex-row items-center gap-[10px] border-t border-border-light py-[3px]">
      <ChainLogo chain={chainLogoChainFor(chainId)} size={24} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="font-pp-sans-medium text-[14px] text-text">{name}</Text>
        {state === 'incompatible' ? (
          <Text className="font-pp-sans text-[12px] leading-[16px] text-text-muted">
            Use your original wallet or passkey to access this account.
          </Text>
        ) : state === 'partial' ? (
          <Text className="font-pp-sans text-[12px] leading-[16px] text-warning">
            {PARTIAL_STATE_LABEL}
          </Text>
        ) : null}
      </View>
      {loading ? (
        <Text className="font-pp-sans-medium text-[13px] leading-[18px] text-text-secondary"><InlineFigureSkeleton width={68} label={`Checking registration on ${name}`} /></Text>
      ) : state === undefined ? (
        // Unread: a read names this address to that chain's RPC.
        <SecondaryButton compact onPress={() => onRetry(chainId)}
          accessibilityLabel={`Check registration on ${name}`} testID={`registration-check-${chainId}`}>
          Check
        </SecondaryButton>
      ) : state === 'compatible' ? (
        <View className="flex-row items-center gap-[4px]">
          <View aria-hidden importantForAccessibility="no-hide-descendants">
            <TransactionStatusMark inline status={{ tone: 'positive', label: 'Registered' }} />
          </View>
          <Text className="font-pp-sans-medium text-[13px] text-success">Registered</Text>
        </View>
      ) : state === 'partial' ? (
        canRegister ? (
          <ActionButton compact onPress={() => onFinish(chainId)}
            accessibilityLabel={`Finish setup on ${name}`} testID={`registration-finish-${chainId}`}>
            {FINISH_SETUP_PRIMARY}
          </ActionButton>
        ) : (
          <View className="flex-row items-center gap-[4px]">
            {/* nw-keep(data-color): status glyph uses the warning theme token */}
            <AppIcon name="alert-circle-filled" size={15} color={colors.warning} />
            <Text className="font-pp-sans-medium text-[13px] text-warning">Setup incomplete</Text>
          </View>
        )
      ) : state === 'incompatible' ? (
        <View className="flex-row items-center gap-[4px]">
          {/* nw-keep(data-color): status glyph uses the warning theme token */}
          <AppIcon name="alert-circle-filled" size={15} color={colors.warning} />
          <Text className="font-pp-sans-medium text-[13px] text-warning">Different unlock</Text>
        </View>
      ) : state === 'unregistered' ? (
        <View className="flex-row items-center gap-[10px]">
          {!canRegister && <Text className="font-pp-sans text-[13px] text-text-muted">Not registered</Text>}
          {canRegister ? (
            <Pressable accessibilityRole="button" className={NEUTRAL_CONTROL_FACE} onPress={() => onRegister(chainId)}
              accessibilityLabel={`Register on ${name}`} testID={`registration-register-${chainId}`}>
              <Text className={`${ACTION_CARD_LABEL_TYPE} text-text`}>Register</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <SecondaryButton compact onPress={() => onRetry(chainId)} accessibilityLabel={`Check ${name} again`}>
          Couldn&apos;t check · Retry
        </SecondaryButton>
      )}
    </View>
  );
});
