import { CARD_CONTENT_INSET } from '@/components/ui/card';
import { CompactMetricGrid, FinancialMetric } from '@/components/ui/asset-ledger';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { useWindowDimensions, View } from 'react-native';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';


export type StatItem = {
  label: string;
  value: string;
  /** Supporting equivalent below the value (e.g. USD beneath a token quantity). */
  sub?: string;
  subLoading?: boolean;
  /** The value isn't known yet (prices/notes/sync still loading) — render a
   *  stationary skeleton in its place instead of a false 0 or a dash. */
  loading?: boolean;
  reserved?: boolean;
};

/** Spacious metric grid for pool and protocol overview surfaces. */
export function StatGrid({ items, columns, groupCounts = false }: { items: StatItem[]; columns?: 3; groupCounts?: boolean }) {
  const viewport = useWindowDimensions();
  const { width, ref, onLayout } = useMeasuredWidth(Math.min(viewport.width - 40, PAGE_CONTENT_MAX_WIDTH));
  const wideWidth = columns === 3 ? 640 : 48 + items.length * 180 + Math.max(0, items.length - 1) * 24;
  const metric = (item: StatItem, compact: boolean) => item.reserved
    ? <View key={item.label} aria-hidden className={compact ? "h-[44px] min-[640px]:h-[48px] min-[1024px]:h-[50px]" : "h-[50px] min-[640px]:h-[58px] min-[1024px]:h-[60px]"} />
    : <FinancialMetric key={item.label} compact={compact} label={item.label} value={item.value} detail={item.sub} detailLoading={item.subLoading} loading={item.loading} />;
  return <View testID="pool-stat-grid" ref={ref} onLayout={onLayout}>
    {width < wideWidth ? <View className={`${CARD_CONTENT_INSET} gap-[12px] min-[640px]:gap-[20px] ${groupCounts ? 'pb-[12px] min-[541px]:pb-[24px]' : 'pb-[24px]'} pt-[16px]`}>
      {groupCounts ? <>
        <CompactMetricGrid>{items.slice(0, 2).map(item => metric(item, true))}</CompactMetricGrid>
        <CompactMetricGrid columns={3}>{items.slice(2).map(item => metric(item, true))}</CompactMetricGrid>
      </> : <CompactMetricGrid columns={columns ?? (width >= 480 ? 3 : 2)} tight={columns === 3 && width < 480}>
        {items.map(item => metric(item, true))}
      </CompactMetricGrid>}
    </View> : <View className={`flex-row flex-wrap gap-x-[24px] gap-y-[24px] ${CARD_CONTENT_INSET} pb-[24px] pt-[16px]`}>
      {items.map(item => <View key={item.label} className={columns === 3 ? "min-w-0 grow basis-[30%]" : "min-w-[180px] flex-1 basis-[180px]"}>
        {metric(item, false)}
      </View>)}
    </View>}
  </View>;
}
