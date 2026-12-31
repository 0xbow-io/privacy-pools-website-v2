import { COMPACT_PHONE_MAX_WIDTH } from '@/services/header-nav';
import { PENDING_BALANCE_HINT } from '@/services/funds-state';
import { useWindowDimensions, View, Text } from 'react-native';
import { usePortfolioAction, type Position } from './all-positions';
import { MetricLabel } from '@/components/ui/asset-ledger';
import { Card, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { InfoHint } from '@/components/ui/info-hint';
import { FigureText } from '@/components/ui/share-figure';
import { AssetBreakdown, EmptyAssetBreakdown, type AllocationAsset } from '@/components/ui/asset-breakdown';
import { ArrowAction } from '@/components/ui/card-action';

type PortfolioStatsProps = {
  positions: Position[];
  refreshing: boolean;
  firstDeposit?: boolean;
  signInAction?: React.ReactNode;
  breakdownLoading?: boolean;
  locked?: boolean;
  netValue?: string | null;
  /** The net value is not known yet: a shimmer, never "$0.00" or a dash. */
  netValueLoading?: boolean;
  /** Null with `pendingLoading`: nothing known yet, a shimmer block. */
  pending?: string | null;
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

/** One summary tile: a label row, then its figure. */
function StatCard({ testID, label, hint, children, className = '' }: { testID?: string; label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return <Card testID={testID} noPadding className={`gap-[6px] px-[16px] py-[16px] ${className}`}>
    <View className="card-title-hint z-[1] flex-row items-center gap-[8px]">
      <CardTitle>{label}</CardTitle>
      {hint ? <InfoHint hint={hint} accessibilityLabel="About pending" /> : null}
    </View>
    {children}
  </Card>;
}

function Figure({ name, value, loading, empty, tone = 'text-text', testID, size = 'text-[28px] leading-[34px]' }: { name: string; value: string | null; loading: boolean; empty: string; tone?: string; testID?: string; size?: string }) {
  if (loading) return <View className="min-h-[34px] justify-center">
    <Skeleton width={120} height={28} accessibilityLabel={`${name} loading`} />
  </View>;
  return <Text testID={testID} numberOfLines={1} className={`font-pp-sans-semi-bold ${size} tracking-[-0.5px] ${value ? tone : 'text-text-muted'}`}>
    <FigureText text={value ?? empty} />
  </Text>;
}

export function PortfolioStats({
  positions, refreshing, firstDeposit = false, signInAction, breakdownLoading = false, locked = false,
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
  const positionAction = usePortfolioAction();
  const firstEligible = (action: 'shield' | 'withdraw') => {
    for (const position of positions) {
      const option = positionAction(position, action, refreshing);
      if (!option.disabled) return option;
    }
    return action === 'shield' ? positionAction(undefined, action, refreshing) : undefined;
  };
  const withdraw = !locked && !refreshing ? firstEligible('withdraw') : undefined;
  const open = (action: 'shield' | 'withdraw') => {
    const option = action === 'withdraw' ? withdraw : firstEligible('shield');
    return option?.onPress();
  };
  const canWithdraw = positions.some(position => position.withdrawEnabled);
  const viewport = useWindowDimensions();
  const phone = viewport.width <= COMPACT_PHONE_MAX_WIDTH;
  const empty = locked ? '—' : 'Unavailable';
  const earned = yieldEarnedUsd && !yieldEarnedUsd.startsWith('+') && !yieldEarnedUsd.startsWith('$0.00') ? `+${yieldEarnedUsd}` : yieldEarnedUsd;
  const tablet = !phone && viewport.width < 1100;
  const tile = phone ? 'min-w-0 flex-1' : tablet ? 'basis-[46%] grow' : 'min-w-0 flex-1';
  const action = locked ? signInAction : <PortfolioActions canWithdraw={canWithdraw} withdrawDisabled={!withdraw} open={open} />;
  const breakdownWidth = phone ? 'w-full' : tablet ? tile : 'min-w-[260px] flex-[1.6]';
  return <View testID="portfolio-summary" className="flex-row flex-wrap gap-[12px]">
    <StatCard testID="portfolio-balance" label="My private balance" className={firstDeposit ? breakdownWidth : phone ? 'w-full' : tablet ? tile : 'w-[432px]'}>
      <View className={firstDeposit ? 'flex-row flex-wrap items-center justify-between gap-[8px]' : phone && canWithdraw && !locked ? 'items-start gap-[8px]' : 'flex-row flex-wrap items-center justify-between gap-[16px]'}>
        <Figure name="My private balance" testID="portfolio-net-value" value={netValue} loading={netValueLoading} empty={empty} />
        {action}
      </View>
    </StatCard>
    <StatCard testID="portfolio-stats-yield-earned" label="Yield earned" className={tile}>
      <Figure name="Yield earned" value={earned} loading={yieldEarnedLoading} empty={empty} />
    </StatCard>
    <StatCard testID="portfolio-stats-pending" label="Pending" hint={PENDING_BALANCE_HINT} className={tile}>
      <Figure name="Pending" value={pending} loading={pendingLoading} empty={empty} />
      {!pendingLoading && pending && pending !== '$0.00' && <MetricLabel dense>Waiting for approval</MetricLabel>}
    </StatCard>
    <StatCard testID="portfolio-asset-breakdown" label="Asset breakdown" className={breakdownWidth}>
      {hasData || breakdownLoading ? <AssetBreakdown compact hoverOverflow assets={assets} loading={!hasData} />
        : !locked && !positions.length && assetsLabel === 'No assets yet' ? <EmptyAssetBreakdown label={assetsLabel} />
        : <View className="min-h-[52px] justify-center"><Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">{locked ? '—' : assetsLabel}</Text></View>}
    </StatCard>
  </View>;
}

function PortfolioActions({ open, canWithdraw, withdrawDisabled }: { canWithdraw: boolean; withdrawDisabled: boolean; open: (action: 'shield' | 'withdraw') => void }) {
  return <View className="flex-row flex-wrap items-center gap-[8px]">
    <ArrowAction primary leadingIcon="plus" label="Shield" testID="portfolio-shield" onPress={() => open('shield')} />
    {canWithdraw && <ArrowAction disabled={withdrawDisabled} label="Withdraw" testID="portfolio-withdraw" onPress={() => open('withdraw')} />}
  </View>;
}
