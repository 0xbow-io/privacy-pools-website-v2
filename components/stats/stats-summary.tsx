import { StatGrid, type StatItem } from '@/components/pools/stat-display';
import { SupportingText } from '@/components/ui/typography';
import { View } from 'react-native';
import { StatisticsAttribution } from '@/components/ui/attribution-link';
import { CARD_CONTENT_INSET, Card, CardTitle } from '@/components/ui/card';
import { formatUsd } from '@/services/format-fiat';

import type { GlobalStatisticsView } from '@/hooks/use-global-statistics';

/** Finite-or-null guard: the ASP serves numbers as strings and omits fields. */
function finiteOrNull(raw: string | number | undefined | null): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = typeof raw === 'number' ? raw : parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

function countText(raw: string | number | undefined | null): string | null {
  const n = finiteOrNull(raw);
  return n === null ? null : Math.round(n).toLocaleString('en-US');
}

function usdText(raw: string | number | undefined | null): string | null {
  const n = finiteOrNull(raw);
  return n === null ? null : formatUsd(n);
}

/** "as of 14:32" line from `GlobalStatistics.cacheTimestamp`; null if unparsable. */
function freshnessText(cacheTimestamp: string | undefined): string | null {
  if (!cacheTimestamp) return null;
  const ms = Date.parse(cacheTimestamp);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Protocol-wide summary tiles.
 *
 * REAL — every tile below reads the per-chain assets-stats feed, summed over
 * the chains in scope (hooks/use-global-statistics.ts → `totals`). It does NOT
 * read `getGlobalStatistics()` for the figures: that payload has no chain
 * breakdown, so it cannot exclude testnet volume. Field origins:
 * (`GlobalStatistics`, surfaced through usePools()/useGlobalStatistics):
 *   Total value locked   ← allTime.tvlUsd
 *   Total deposits       ← allTime.totalDepositsValueUsd  (24h: last24h.*)
 *   Deposits             ← allTime.totalDepositsCount     (24h: last24h.*)
 *   Withdrawals          ← allTime.totalWithdrawalsCount  (24h: last24h.*)
 *   Transfers            ← allTime.totalTransfersCount    (24h: last24h.*)   [PR #92]
 *
 * The Transfers tile rides an asp-v2 PR #92 field the deployed API does not
 * send yet — it is simply omitted until the field arrives (see
 * services/global-stats.ts), then appears on the normal fetch cadence.
 *
 * Average deposit and Median deposit were dropped: both are derived shapes of
 * the deposit figures already on the row, and the median had no real source at
 * all (it was a flag-gated fabrication). Nothing on this card is demo data now.
 *
 * A tile whose source does not resolve to a finite number is dropped rather
 * than rendered as $0 / NaN (config/yield.ts's omit-the-unknown policy).
 */
export function StatsSummary({ stats }: { stats: GlobalStatisticsView }) {
  const { totals, isAssetsLoading, error } = stats;
  // The all-time figures come from `totals` (chain-scoped), NOT from
  // statistics.allTime. /global/public/statistics aggregates every chain the
  // ASP indexes with no breakdown to filter by, and on a test deployment
  // Sepolia is ~99.98% of it — so the headline "protocol TVL" was testnet play
  // money. `totals` sums the per-chain feed over mainnets only, or over the
  // single test network when the user has selected one.
  //
  // NO 24h sublines. The only 24h window the ASP publishes is on
  // /global/public/statistics, which aggregates every indexed chain and cannot
  // be scoped. Attaching it to a scoped total labels other chains' activity as
  // this scope's — including on a testnet scope, where mainnet and other
  // testnets are still folded into the same number. Omitted until the API
  // offers a chain-scoped 24h source, per the omit-the-unknown policy.

  const metrics = [
    { label: 'Total value locked', value: usdText(totals.tvlUsd) },
    { label: 'Total deposits', value: usdText(totals.totalDepositsUsd) },
    { label: 'Deposits', value: countText(totals.depositsCount) },
    { label: 'Withdrawals', value: countText(totals.withdrawalsCount) },
    { label: 'Transfers', value: countText(totals.transfersCount) },
  ];
  // Older feeds omit optional counts. Keep their omission once resolved,
  // while a pending feed reserves the two headline dollar metrics.
  const hasMetrics = metrics.some(({ value }) => value !== null);
  const loading = isAssetsLoading && !hasMetrics;
  const unavailable = !loading && !hasMetrics;
  const freshness = freshnessText(totals.cacheTimestamp ?? undefined);

  return (
    <Card noPadding>
      <View className={`gap-[8px] ${CARD_CONTENT_INSET} pt-[20px]`}>
        <CardTitle>Protocol statistics</CardTitle>
      </View>

      {/* Both layers participate in measuring the row so a long error can wrap. */}
      <View className="flex-row items-center">
        <View className="w-full shrink-0">
          <StatGrid items={metrics.map(({ label, value }, index): StatItem => ({
            label,
            value: value ?? '',
            loading: loading && index < 2,
            reserved: value === null && !(loading && index < 2),
          }))} groupCounts />
        </View>
        {unavailable && <View className={`-ml-[100%] w-full shrink-0 py-[16px] ${CARD_CONTENT_INSET}`}>
          <SupportingText size="small" muted>
            {error ? `Protocol statistics are unavailable right now (${error})` : 'Protocol statistics are unavailable right now.'}
          </SupportingText>
        </View>}
      </View>

      <View className={`${CARD_CONTENT_INSET} pb-[14px] min-[541px]:pb-[24px]`}>
        <StatisticsAttribution reserveOnly={!loading && (unavailable || freshness === null)} date={loading ? null : freshness} loadingLabel="Loading statistics timestamp" testnet={totals.isTestnetScope} />
      </View>
    </Card>
  );
}
