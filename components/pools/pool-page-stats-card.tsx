import { View } from 'react-native';
import type { AssetStatistics } from '@/services/api-types';
import { CARD_CONTENT_INSET, Card, CardTitle } from '@/components/ui/card';
import { formatUsd } from '@/components/pools-provider';
import type { StatsAssetRow } from '@/hooks/use-global-statistics';
import { StatGrid, type StatItem } from '@/components/pools/stat-display';

type Props = {
  publicStats?: StatsAssetRow;
  loading?: boolean;
  /**
   * Pool-SCOPED statistics (per-asset endpoint, asp-v2 PR #92). The ONLY
   * legitimate source for the transfers row here: `statistics` is
   * the protocol-wide aggregate, and using it on a pool page silently shows
   * every pool the same number (review P1). Null until the endpoint deploys.
   */
  assetStats?: AssetStatistics | null;
  tvlUsd: string;
  tvlToken: string;
  totalDeposited: string;
  depositCount: number;
  averageDeposit: { token: string; usd: number | null; loading: boolean } | null;
  averagePending?: boolean;
  withdrawalCount: number;
  transferCount: number;
};

/** Pool-scoped figures in the shared responsive statistics layout. */
export function PoolPageStatsCard({
  publicStats,
  loading = false,
  tvlUsd,
  tvlToken,
  totalDeposited,
  depositCount,
  averageDeposit,
  averagePending = false,
  withdrawalCount,
  transferCount,
  assetStats = null,
}: Props) {
  // Every fallback remains asset-and-chain scoped. Never borrow global totals
  // when this endpoint is unavailable; the public asset snapshot is already loaded.
  const scoped = assetStats?.allTime ?? null;

  const items: StatItem[] = [
    {
      label: 'Pool TVL',
      value: publicStats ? publicStats.tvlTokenText ?? '—' : tvlToken,
      loading: publicStats?.tokenLoading || (loading && !publicStats?.tvlTokenText),
      sub: publicStats?.tvlUsd != null ? formatUsd(publicStats.tvlUsd) : tvlUsd,
      subLoading: loading && publicStats?.tvlUsd == null,
    },
    {
      label: 'Total deposited',
      value: publicStats?.totalDepositedTokenText ?? '—',
      loading: publicStats?.tokenLoading || (loading && !publicStats?.totalDepositedTokenText),
      sub: publicStats?.depositsUsd != null ? formatUsd(publicStats.depositsUsd) : totalDeposited,
      subLoading: loading && publicStats?.depositsUsd == null,
    },
    {
      label: 'Average deposit',
      value: averageDeposit?.token ?? '—',
      sub: averageDeposit?.usd != null ? formatUsd(averageDeposit.usd) : averagePending ? '…' : undefined,
      loading: averageDeposit?.loading || (!averageDeposit && (averagePending || loading)),
      subLoading: averageDeposit?.usd == null && (averagePending || loading),
    },
    {
      label: 'Deposits',
      loading: (averagePending || loading) && scoped?.totalDepositsCount == null && publicStats?.depositsCount == null,
      value: (scoped?.totalDepositsCount ?? publicStats?.depositsCount ?? depositCount).toLocaleString('en-US'),
    },
    {
      label: 'Withdrawals',
      loading: (averagePending || loading) && scoped?.totalWithdrawalsCount == null && publicStats?.withdrawalsCount == null,
      value: (scoped?.totalWithdrawalsCount ?? publicStats?.withdrawalsCount ?? withdrawalCount).toLocaleString('en-US'),
    },
    {
      label: 'Transfers',
      loading: (averagePending || loading) && scoped?.totalTransfersCount == null && publicStats?.transfersCount == null,
      value: (scoped?.totalTransfersCount ?? publicStats?.transfersCount ?? transferCount).toLocaleString('en-US'),
    },
  ];

  return (
    <Card noPadding className="w-full">
      <View className={`${CARD_CONTENT_INSET} pt-[20px]`}>
        <CardTitle>Statistics</CardTitle>
      </View>
      <StatGrid columns={3} items={items} />

    </Card>
  );
}
