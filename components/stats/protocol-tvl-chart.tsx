import { TvlHistoryChart } from '@/components/pools/pool-tvl-chart';
import { useProtocolTvlHistory } from '@/hooks/use-protocol-tvl-history';
import type { GlobalStatisticsView } from '@/hooks/use-global-statistics';

export function ProtocolTvlChart({ stats, visible }: { stats: GlobalStatisticsView; visible: boolean }) {
  const { history, pending } = useProtocolTvlHistory(stats);
  // The public snapshot subscription follows the route even before the plot is visible.
  if (!visible) return null;
  return <TvlHistoryChart history={history} pending={pending} testnet={stats.totals.isTestnetScope} currency="USD" title="Protocol TVL over time" testID="protocol-tvl-chart" />;
}
