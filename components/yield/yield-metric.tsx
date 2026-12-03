import { View } from 'react-native';
import { FinancialMetric } from '@/components/ui/asset-ledger';
import { useShareYield } from '@/hooks/use-share-yield';
import { formatApyPercent } from '@/services/share-yield';

/** Financial overview rate, separate from asset identity and neutral in both themes. */
export function YieldMetric({ percent, testID, compact = false, denseValue = false, align = 'start', heading = true }: { percent: number; testID?: string; compact?: boolean; denseValue?: boolean; align?: 'start' | 'end'; heading?: boolean }) {
  return <FinancialMetric align={align} compact={compact} denseValue={denseValue} label={heading ? 'APY' : ''} value={`${formatApyPercent(percent)}%`} testID={testID} />;
}

/** Preserve the APY column when a pool has no applicable rate. */
export function LiveYieldMetric({ chainId, tokenAddress, testID, compact = false, denseValue = false, align = 'start', heading = true }: { chainId: number; tokenAddress: string; testID?: string; compact?: boolean; denseValue?: boolean; align?: 'start' | 'end'; heading?: boolean }) {
  const { yield: live, loading } = useShareYield({ chainId, tokenAddress });
  if (loading && !live) return <FinancialMetric compact={compact} denseValue={denseValue} align={align} loading label={heading ? 'APY' : ''} value={null} testID={testID} />;
  return live ? <View className={denseValue ? "min-w-0" : "min-w-[80px]"}><YieldMetric heading={heading} align={align} compact={compact} denseValue={denseValue} percent={live.netApyPercent} testID={testID} /></View> : <FinancialMetric compact={compact} denseValue={denseValue} align={align} label={heading ? 'APY' : ''} emptyValue="—" value={null} testID={testID} />;
}
