import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
import { PENDING_BALANCE_HINT } from '@/services/funds-state';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { useWindowDimensions, View, Text } from 'react-native';
import { FinancialMetric, MetricStack } from '@/components/ui/asset-ledger';
import { CARD_CONTENT_INSET, Card, CardTitle } from '@/components/ui/card';
import { AssetBreakdown, type AllocationAsset } from '@/components/ui/asset-breakdown';


type PortfolioStatsProps = {
  signInAction?: React.ReactNode;
  breakdownLoading?: boolean;
  locked?: boolean;
  lastSynced?: boolean;
  netValue?: string | null;
  /** The net value is not known yet: a shimmer, never "$0.00" or a dash. */
  netValueLoading?: boolean;
  /** Null with `pendingLoading`: nothing known yet, a shimmer block. */
  pending?: string | null;
  assetsCount?: number;
  assetsLabel?: string;
  /**
   * Total yield earned, already USD-formatted. Null when there is no figure to
   * show: no yield position, or one of them has no figure (services/yield-earned.ts).
   */
  yieldEarnedUsd?: string | null;
  yieldEarnedLoading?: boolean;
  pendingLoading?: boolean;
  hasData?: boolean;
  assets?: AllocationAsset[];
};

export function PortfolioStats({
  signInAction, breakdownLoading = false, locked = false, lastSynced = false,
  netValue = null,
  netValueLoading = false,
  pending = null,
  assetsLabel = 'No assets yet',
  yieldEarnedUsd = null,
  yieldEarnedLoading = false,
  pendingLoading = false,
  hasData = false,
  assets = [],
}: PortfolioStatsProps) {
  const viewport = useWindowDimensions();
  const { width, ref, onLayout } = useMeasuredWidth(Math.min(viewport.width - 40, PAGE_CONTENT_MAX_WIDTH));
  return <Card testID="portfolio-summary" noPadding ref={ref} onLayout={onLayout}>
    <View className={`${CARD_CONTENT_INSET} pt-[20px] flex-row items-center justify-between`}><View className="flex-row items-center gap-[8px]"><CardTitle>Portfolio</CardTitle>{lastSynced && <Text className="font-pp-sans text-[13px] text-text-secondary">Last synced</Text>}</View>{signInAction}</View>
    <View className={`${CARD_CONTENT_INSET} ${width >= 1040 ? 'flex-row items-start gap-[32px] pb-[24px] pt-[16px]' : 'flex-row flex-wrap items-start gap-[12px] pb-[16px] pt-[10px] min-[640px]:gap-[20px] min-[640px]:pb-[24px] min-[640px]:pt-[16px]'}`}>
      <View className={width >= 600 ? "min-w-[160px] flex-1" : "w-full"}><FinancialMetric label="My private balance" value={netValue ?? (locked ? 'Sync required' : null)} loading={netValueLoading} /></View>
      <View className={width >= 600 ? "flex-[2] flex-row flex-wrap gap-[24px]" : "w-full flex-row flex-wrap gap-[12px]"}>
      <View className="min-w-[100px] flex-1"><FinancialMetric label="Yield earned" value={yieldEarnedUsd ?? (locked ? 'Sync required' : null)} loading={yieldEarnedLoading} testID="portfolio-stats-yield-earned" /></View>
      <View className="min-w-[100px] flex-1"><FinancialMetric label="Pending" hint={PENDING_BALANCE_HINT} value={pending ?? (locked ? 'Sync required' : null)} loading={pendingLoading} testID="portfolio-stats-pending" /></View>
      </View>
    <View className={width >= 1040 ? "w-[360px]" : "w-full"}>
      <MetricStack label="Asset breakdown">
      {hasData || breakdownLoading ? <AssetBreakdown assets={assets} loading={!hasData} /> : <View className="min-h-[52px] justify-center"><Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">{assetsLabel}</Text></View>}
      </MetricStack>
    </View>
    </View>
  </Card>;
}
