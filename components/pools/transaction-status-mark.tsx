import { View } from 'react-native';
import { AppIcon, type IconName } from '@/components/ui/app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import type { LedgerStatus } from '@/services/my-pools-display';
import { TransactionStatusBadge } from './transaction-status-badge';

const ledgerStatusMarks = {
  positive: { icon: 'circle-check-filled', color: 'success' },
  claim: { icon: 'key-filled', color: 'accent' },
  waiting: { icon: 'clock', color: 'warning' },
  attention: { icon: 'alert-circle-filled', color: 'danger' },
  completed: { icon: 'circle-check-filled', color: 'success' },
  spent: { icon: 'coin-off', color: 'textMuted' },
  exited: { icon: 'logout', color: 'textMuted' },
} as const satisfies Record<LedgerStatus['tone'], { icon: IconName; color: keyof typeof Colors.light }>;

export function TransactionStatusMark({ status, inline = false, description }: {
  status: LedgerStatus | null; inline?: boolean; description?: string;
}) {
  const { colorScheme } = useTheme();
  const mark = status && ledgerStatusMarks[status.tone];
  const label = description || status?.label;
  const glyph = <View className="w-[20px] items-center justify-center" accessible={!!label} accessibilityLabel={label}>
    {/* nw-keep(data-color): icon ink follows the semantic ledger status in the active theme. */}
    {mark && <AppIcon name={mark.icon} size={18} strokeWidth={2.5} color={Colors[colorScheme][mark.color]} />}
  </View>;
  return inline || !label ? glyph : <TransactionStatusBadge label={label}>{glyph}</TransactionStatusBadge>;
}
