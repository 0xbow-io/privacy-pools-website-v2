import type { ReactNode } from 'react';
import { Alert, Pressable } from 'react-native';

export type TransactionStatusBadgeProps = { label: string; children: ReactNode };

export function TransactionStatusBadge({ label, children }: TransactionStatusBadgeProps) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
    testID="tx-status-badge" onPress={() => Alert.alert('Transaction status', label)}>
    {children}
  </Pressable>;
}
