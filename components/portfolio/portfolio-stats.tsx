import { COMPACT_PHONE_MAX_WIDTH } from '@/services/header-nav';
import { PENDING_BALANCE_HINT } from '@/services/funds-state';
import { useWindowDimensions, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { InfoHint } from '@/components/ui/info-hint';
import { FigureText } from '@/components/ui/share-figure';
import { AssetBreakdown, type AllocationAsset } from '@/components/ui/asset-breakdown';
import { ArrowAction, CardHeading, PrimaryAction, useStartShielding } from '@/components/pools/my-pools-onboarding';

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

/** One summary tile: a label row, then its figure. */
function StatCard({ testID, label, hint, children, className = '' }: { testID?: string; label: React.ReactNode; hint?: string; children: React.ReactNode; className?: string }) {
  return <Card testID={testID} noPadding className={`gap-[10px] px-[20px] py-[18px] ${className}`}>
    <View className="flex-row items-center justify-between gap-[8px]">
      {typeof label === 'string' ? <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">{label}</Text> : label}
      {hint ? <InfoHint hint={hint} accessibilityLabel="About pending" /> : null}
    </View>
    {children}
  </Card>;
}

function Figure({ name, value, loading, empty, tone = 'text-text', testID, size = 'text-[28px] leading-[34px]' }: { name: string; value: string | null; loading: boolean; empty: string; tone?: string; testID?: string; size?: string }) {
  if (loading) return <Skeleton width={120} height={28} accessibilityLabel={`${name} loading`} />;
  return <Text testID={testID} numberOfLines={1} className={`font-pp-sans-semi-bold ${size} tracking-[-0.5px] ${value ? tone : 'text-text-muted'}`}>
    <FigureText text={value ?? empty} />
  </Text>;
}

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
  const phone = viewport.width <= COMPACT_PHONE_MAX_WIDTH;
  const router = useRouter();
  const startShielding = useStartShielding();
  const empty = locked ? '—' : 'Unavailable';
  const earned = yieldEarnedUsd && !yieldEarnedUsd.startsWith('+') && !yieldEarnedUsd.startsWith('$0.00') ? `+${yieldEarnedUsd}` : yieldEarnedUsd;
  const settled = !pendingLoading && pending === '$0.00';
  const tile = phone ? 'w-full' : 'min-w-[180px] flex-1';
  return <View testID="portfolio-summary" className="flex-row flex-wrap gap-[16px]">
    <Card testID="portfolio-balance" noPadding className={`gap-[14px] px-[20px] py-[18px] ${phone ? 'w-full' : 'min-w-[300px] flex-[1.6]'}`}>
      <View className="flex-row flex-wrap items-center justify-between gap-[8px]">
        <CardHeading icon="shield-check" accent title="My private balance" subtitle={lastSynced ? 'Last synced' : undefined} />
        {signInAction}
      </View>
      <Figure name="My private balance" testID="portfolio-net-value" value={netValue} loading={netValueLoading} empty={empty} size="text-[34px] leading-[42px]" />
      {!locked && <View className="flex-row flex-wrap gap-[8px]">
        <PrimaryAction icon="plus" label="Shield" testID="portfolio-shield" onPress={startShielding} />
        <ArrowAction label="Withdraw" testID="portfolio-withdraw" onPress={() => router.push({ pathname: '/', params: { action: 'withdraw' } })} />
      </View>}
    </Card>
    <StatCard testID="portfolio-stats-yield-earned" label="Yield earned" className={tile}>
      <Figure name="Yield earned" value={earned} loading={yieldEarnedLoading} empty={empty} tone="text-accent" />
      <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary">From yield pools</Text>
    </StatCard>
    <StatCard testID="portfolio-stats-pending" label="Pending" hint={PENDING_BALANCE_HINT} className={tile}>
      <Figure name="Pending" value={pending} loading={pendingLoading} empty={empty} />
      <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary">{settled ? 'All settled' : pending ? 'Waiting for approval' : ' '}</Text>
    </StatCard>
    <StatCard testID="portfolio-asset-breakdown" label="Asset breakdown" className={phone ? 'w-full' : 'min-w-[260px] flex-[1.3]'}>
      {hasData || breakdownLoading ? <AssetBreakdown assets={assets} loading={!hasData} />
        : <View className="min-h-[52px] justify-center"><Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">{locked ? '—' : assetsLabel}</Text></View>}
    </StatCard>
  </View>;
}
