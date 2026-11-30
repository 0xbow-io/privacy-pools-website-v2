import { View } from 'react-native';
import { FinancialMetric } from '@/components/ui/asset-ledger';
import { useShareYield } from '@/hooks/use-share-yield';
import { formatApyPercent } from '@/services/share-yield';

/** Financial overview rate, separate from asset identity and neutral in both themes. */
export function YieldMetric({ percent, testID, compact = false, align = 'start', heading = true }: { percent: number; testID?: string; compact?: boolean; align?: 'start' | 'end'; heading?: boolean }) {
  return <FinancialMetric align={align} compact={compact} label={heading ? 'APY' : ''} value={`${formatApyPercent(percent)}%`} testID={testID} />;
}

/** Unknown/non-yield assets add no invented rate or reserved blank strip. */
export function LiveYieldMetric({ chainId, tokenAddress, testID, compact = false, align = 'start', heading = true }: { chainId: number; tokenAddress: string; testID?: string; compact?: boolean; align?: 'start' | 'end'; heading?: boolean }) {
  const { yield: live, loading } = useShareYield({ chainId, tokenAddress });
  if (loading && !live) return <FinancialMetric compact={compact} align={align} loading label={heading ? 'APY' : ''} value={null} testID={testID} />;
  return live ? <View className="min-w-[80px]"><YieldMetric heading={heading} align={align} compact={compact} percent={live.netApyPercent} testID={testID} /></View> : null;
}
