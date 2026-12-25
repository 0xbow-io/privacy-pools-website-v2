import { Link, type Href } from 'expo-router';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { AssetIdentity, AssetValue } from '@/components/ui/asset-ledger';
import { Card, CARD_CONTENT_INSET, CardTitle, LedgerHeadingRow } from '@/components/ui/card';
import { DisclosureButton } from '@/components/ui/disclosure-button';
import { InfoHint } from '@/components/ui/info-hint';
import { LedgerHeader, LedgerHeadingCell } from '@/components/ui/ledger-header';
import { NoticeSurface } from '@/components/ui/notice-surface';
import { Pill } from '@/components/ui/pill';
import { FigureText } from '@/components/ui/share-figure';
import { Skeleton } from '@/components/ui/skeleton';
import { SupportingText } from '@/components/ui/typography';
import { getChainConfig } from '@/config/chains';
import { getPoolPath, poolDisplayLabel } from '@/config/pool-paths';
import { getKnownTokenMetadata } from '@/config/tokens';
import { useCollapsed } from '@/hooks/use-collapsed';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { usePoints, type PointsState } from '@/hooks/use-points';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
import {
  formatCohort,
  formatCountdown,
  formatPoints,
  pointsBreakdown,
  pointsTotal,
  type PointsFold,
  type PointsRow,
} from '@/services/points';
import { localizeFigures } from '@/services/number-locale';
import { displayTokenSymbol } from '@/services/share-display';

const POINTS_COLUMN = 'w-[22%] items-end';
const DAILY_COLUMN = 'w-[18%] items-end';

function rowNote(row: PointsRow, nowSeconds: number): string | null {
  if (row.pending > 0n) return `${localizeFigures(formatPoints(row.pending))} under review`;
  if (row.status === 'pending-review') return 'Under review';
  if (row.status === 'activating') {
    return row.activatesAt === null ? 'Not earning yet' : `Starts in ${formatCountdown(Math.max(0, row.activatesAt - nowSeconds))}`;
  }
  return null;
}

function Figures({ points, daily, compact, folded = false }: {
  points: bigint; daily?: bigint; compact: boolean; folded?: boolean;
}) {
  const total = formatPoints(points);
  const rate = daily === undefined ? null : formatPoints(daily);
  if (compact) {
    return <View className="max-w-[54%] items-end gap-[2px]">
      <AssetValue dense compactPhone={folded ? 'secondary' : true} value={`${total} pts`} />
      {rate && <SupportingText><FigureText text={`${rate}/day`} /></SupportingText>}
    </View>;
  }
  const size = folded ? 'secondary' : false;
  return <>
    <View className={POINTS_COLUMN}><AssetValue dense compactPhone={size} value={total} /></View>
    <View className={DAILY_COLUMN}>{rate && <AssetValue dense compactPhone={size} value={rate} />}</View>
  </>;
}

function PositionRow({ row, nowSeconds, compact }: { row: PointsRow; nowSeconds: number; compact: boolean }) {
  const network = getChainConfig(row.chainId);
  const chain = network?.displayName ?? `Chain ${row.chainId}`;
  const token = network && getKnownTokenMetadata(row.tokenId, row.chainId);
  const symbol = token?.symbol ?? row.symbol;
  const name = token ? poolDisplayLabel(symbol, row.chainId) : displayTokenSymbol(symbol) || 'Unknown asset';
  const note = rowNote(row, nowSeconds);
  const identity = <AssetIdentity dense symbol={symbol} name={name} chain={chain} chainId={row.chainId} />;
  const status = note && <SupportingText testID="points-row-note">{note}</SupportingText>;

  return (
    <View testID="points-row" className="ledger-action-row relative -mx-[12px] rounded-control px-[12px] py-[12px]">
      {token && (
        <Link asChild href={getPoolPath(symbol, row.chainId) as Href}>
          <Pressable accessibilityRole="link" accessibilityLabel={`View ${name} pool on ${chain}`}
            className="interaction-surface absolute inset-0 rounded-control" />
        </Link>
      )}
      <View pointerEvents="none" className="flex-row items-center gap-[12px]">
        {compact ? identity : (
          <View className="min-w-0 flex-1 flex-row items-center gap-[12px]">
            <View className="max-w-[210px] flex-1 flex-row">{identity}</View>
            {status && <View className="min-w-0 flex-1">{status}</View>}
          </View>
        )}
        <Figures points={pointsTotal(row)} daily={row.pointsPerDay} compact={compact} />
      </View>
      {compact && status && <View pointerEvents="none" className="ml-[40px] mt-[4px] min-[640px]:ml-[44px]">{status}</View>}
    </View>
  );
}

function FoldedRow({ fold, kind, compact }: { fold: PointsFold; kind: 'small' | 'closed'; compact: boolean }) {
  return (
    <View className="flex-row items-center gap-[12px] py-[10px]" testID={`points-${kind}-row`}>
      <SupportingText className="min-w-0 flex-1">
        {fold.count} {kind} {fold.count === 1 ? 'position' : 'positions'}
      </SupportingText>
      <Figures points={fold.points} daily={kind === 'small' ? fold.pointsPerDay : undefined} compact={compact} folded />
    </View>
  );
}

export function PointsCard({ locked = false }: { locked?: boolean }) {
  return <PointsCardView state={usePoints(locked)} />;
}

/** Daily rates can reveal approximate balances. Only mount them inside Details. */
export function PointsCardView({ state }: { state: PointsState }) {
  const [collapsed, toggleCollapsed] = useCollapsed('portfolio-points', true);
  const viewport = useWindowDimensions();
  const { width, ref, onLayout } = useMeasuredWidth(Math.min(viewport.width - 40, PAGE_CONTENT_MAX_WIDTH));
  const compact = width < 600;
  if (state.status === 'disabled') return null;

  const totals = state.status === 'ready' ? state.totals : null;
  const breakdown = totals && totals.rows.length > 0 ? pointsBreakdown(totals.rows) : null;
  const open = breakdown !== null && !collapsed;
  const unavailableChains = state.status === 'ready'
    ? state.unavailableChainIds.map((chainId) => getChainConfig(chainId)?.displayName ?? `chain ${chainId}`)
    : [];
  const missing = totals?.unknownTimeCount ?? 0;
  const incomplete = missing > 0 || unavailableChains.length > 0;
  const rate = breakdown?.earlyRate;
  const badge = rate && <Pill tone="info" label={`${formatCohort(rate)} early rate`} testID="points-rate-chip" />;
  const hint = 'Your total includes points under review. Only approved deposits qualify for payment.'
    + (rate ? ' The early rate multiplies the base rate for eligible deposits.' : '')
    + (rate && rate.min !== rate.max ? ' The range shows the lowest and highest rates across your open deposits.' : '');

  return (
    <Card ref={ref} onLayout={onLayout} noPadding testID="portfolio-points-card">
      <View className={`${CARD_CONTENT_INSET} pb-[16px]`}>
        <LedgerHeadingRow summary>
          <View className="flex-row items-center gap-[16px]">
            <View className="card-title-hint z-[1] flex-row items-center gap-[8px]">
              <CardTitle>Points</CardTitle>
              <InfoHint hint={hint} accessibilityLabel="How points work" />
            </View>
            {!compact && badge}
          </View>
          {breakdown && (
            <DisclosureButton
              label="Details"
              accessibilityLabel="Points details"
              accessibilityState={{ expanded: open }}
              expanded={open}
              alignEnd
              onPress={toggleCollapsed}
              testID="points-details"
            />
          )}
        </LedgerHeadingRow>

        {state.status === 'locked' && <SupportingText>Sign in to sync your points.</SupportingText>}
        {state.status === 'no-epochs' && (
          <SupportingText>
            Points start with the first published epoch. Funds already in the pool will be counted from when they arrived.
          </SupportingText>
        )}
        {state.status === 'loading' && <Skeleton width={120} height={28} accessibilityLabel="Total points loading" />}
        {state.status === 'error' && <SupportingText>Points are temporarily unavailable.</SupportingText>}

        {totals && (breakdown || !incomplete) && (
          <View className="flex-row flex-wrap items-baseline gap-x-[10px] gap-y-[4px]">
            <Text className="font-pp-sans-semi-bold text-[28px] leading-[34px] tracking-[-0.5px] text-text" testID="points-total">
              <FigureText text={formatPoints(pointsTotal(totals))} />
            </Text>
            <SupportingText>estimate</SupportingText>
            {totals.pending > 0n && (
              <SupportingText testID="points-under-review">
                <FigureText text={formatPoints(totals.pending)} /> under review
              </SupportingText>
            )}
          </View>
        )}
        {compact && badge && <View className="mt-[8px] self-start">{badge}</View>}
        {totals && !breakdown && !incomplete && (
          <SupportingText>No points yet. Funds in the pool earn points from the moment they arrive.</SupportingText>
        )}
        {incomplete && (
          <NoticeSurface tone="warning" className="mt-[12px] gap-[4px] p-[12px]" testID="points-incomplete">
            {missing > 0 && (
              <SupportingText>
                {missing === 1 ? '1 note is' : `${missing} notes are`} excluded until this device has the missing details.
              </SupportingText>
            )}
            {unavailableChains.length > 0 && (
              <SupportingText>Totals exclude {unavailableChains.join(', ')}. We’ll retry automatically.</SupportingText>
            )}
          </NoticeSurface>
        )}

        {open && state.status === 'ready' && (
          <View className="mt-[16px]" testID="points-breakdown">
            {!compact && (
              <LedgerHeader className="-mx-[12px] gap-[12px]">
                <LedgerHeadingCell label="Position" className="min-w-0 flex-1" />
                <LedgerHeadingCell label="Points" className={POINTS_COLUMN} />
                <LedgerHeadingCell label="Per day" className={DAILY_COLUMN} />
              </LedgerHeader>
            )}
            {breakdown.rows.map(row => (
              <PositionRow key={row.key} row={row} nowSeconds={state.computedAt} compact={compact} />
            ))}
            {breakdown.small && <FoldedRow fold={breakdown.small} kind="small" compact={compact} />}
            {breakdown.closed && <FoldedRow fold={breakdown.closed} kind="closed" compact={compact} />}
            <SupportingText className="mt-[10px]">
              This device calculates your points. They may change before claims open.
            </SupportingText>
          </View>
        )}
      </View>
    </Card>
  );
}
