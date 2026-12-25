import { Link, type Href } from 'expo-router';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/components/theme-provider';
import { AppIcon } from '@/components/ui/app-icon';
import { AssetIdentity, AssetValue, ledgerValueType } from '@/components/ui/asset-ledger';
import { ChartCaption } from '@/components/ui/attribution-link';
import { Card, CARD_CONTENT_INSET, CardTitle, DisclosureChevron, LedgerHeadingRow } from '@/components/ui/card';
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
import { Colors } from '@/constants/theme-data';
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

const POINTS_COLUMN = 'w-[144px] items-end';
const DAILY_COLUMN = 'w-[112px] items-end';

function rowNote(row: PointsRow, nowSeconds: number): string | null {
  if (row.pending > 0n) return `${localizeFigures(formatPoints(row.pending))} under review`;
  if (row.status === 'pending-review') return 'Under review';
  if (row.status === 'activating') {
    return row.activatesAt === null ? 'Not earning yet' : `Starts in ${formatCountdown(Math.max(0, row.activatesAt - nowSeconds))}`;
  }
  return null;
}

function Figures({ points, daily, compact }: {
  points: bigint; daily?: bigint; compact: boolean;
}) {
  const total = formatPoints(points);
  const rate = daily === undefined ? null : formatPoints(daily);
  if (compact) {
    return <View className="max-w-[54%] items-end gap-[2px]">
      <AssetValue dense compactPhone value={`${total} pts`} />
      {rate && <SupportingText><FigureText text={`${rate}/day`} /></SupportingText>}
    </View>;
  }

  return <>
    <View className={POINTS_COLUMN}><AssetValue value={total} /></View>
    <View className={DAILY_COLUMN}>{rate && <AssetValue value={rate} />}</View>
  </>;
}

function PositionRow({ row, nowSeconds, compact }: { row: PointsRow; nowSeconds: number; compact: boolean }) {
  const network = getChainConfig(row.chainId);
  const chain = network?.displayName ?? `Chain ${row.chainId}`;
  const token = network && getKnownTokenMetadata(row.tokenId, row.chainId);
  const symbol = token?.symbol ?? row.symbol;
  const name = token ? poolDisplayLabel(symbol, row.chainId) : displayTokenSymbol(symbol) || 'Unknown asset';
  const note = rowNote(row, nowSeconds);
  const identity = <AssetIdentity inline={!compact} dense={compact} symbol={symbol} name={name} chain={chain} chainId={row.chainId} />;
  const status = note && <Text testID="points-row-note" className="shrink font-pp-sans text-[13px] leading-[18px] min-[640px]:text-[14px] min-[640px]:leading-[20px] text-text">{note}</Text>;

  return (
    <View testID="points-row" className="ledger-action-row relative -mx-[12px] rounded-control px-[12px] py-[12px] min-[640px]:py-[8px]">
      {token && (
        <Link asChild href={getPoolPath(symbol, row.chainId) as Href}>
          <Pressable accessibilityRole="link" accessibilityLabel={`View ${name} pool on ${chain}`}
            className="interaction-surface absolute inset-0 rounded-control" />
        </Link>
      )}
      <View pointerEvents="none" className="flex-row items-start gap-[12px] min-[640px]:items-center min-[640px]:gap-[16px]">
        {compact ? identity : (
          // Hang the token icon in the gutter so wrapped notes align with the network name.
          <View className="min-w-0 flex-1 flex-row flex-wrap items-end gap-x-[12px] gap-y-[2px] pl-[44px]">
            <View className="-ml-[44px] shrink flex-row">{identity}</View>
            {status}
          </View>
        )}
        <Figures points={pointsTotal(row)} daily={row.pointsPerDay} compact={compact} />
      </View>
      {compact && status && (
        <View pointerEvents="none" className="ml-[40px] mt-[2px] min-[640px]:ml-[44px]">
          {status}
        </View>
      )}
    </View>
  );
}

function FoldedRow({ fold, kind, compact }: { fold: PointsFold; kind: 'small' | 'closed'; compact: boolean }) {
  return (
    <View className="flex-row items-center gap-[12px] py-[12px] min-[640px]:py-[8px] min-[640px]:gap-[16px]" testID={`points-${kind}-row`}>
      <Text className={`min-w-0 flex-1 font-pp-sans ${ledgerValueType} text-text-secondary`}>
        {fold.count} {kind} {fold.count === 1 ? 'position' : 'positions'}
      </Text>
      <Figures points={fold.points} daily={kind === 'small' ? fold.pointsPerDay : undefined} compact={compact} />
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
  const { colorScheme } = useTheme();
  const narrow = width < 324;
  const compact = width < 600;
  const { width: pillWidth, ref: pillRef, onLayout: measurePill } = useMeasuredWidth(120);
  if (state.status === 'disabled') return null;

  const totals = state.status === 'ready' ? state.totals : null;
  const breakdown = totals && totals.rows.length > 0 ? pointsBreakdown(totals.rows) : null;
  const open = breakdown !== null && !collapsed;
  const unavailableChains = state.status === 'ready'
    ? state.unavailableChainIds.map((chainId) => getChainConfig(chainId)?.displayName ?? `chain ${chainId}`)
    : [];
  const missing = totals?.unknownTimeCount ?? 0;
  const incomplete = missing > 0 || unavailableChains.length > 0;
  const total = totals && (breakdown || !incomplete) ? formatPoints(pointsTotal(totals)) : null;
  const totalSize = width < 335 && total && total.length > 10
    ? 'text-[22px] leading-[30px]'
    : 'text-[28px] leading-[34px]';
  const rate = breakdown?.earlyRate;
  // Allow for card padding, title and hint, gaps and the full Details button.
  const iconOnly = compact && rate && width < pillWidth + 208;
  const title = (
    <View className={`card-title-hint z-[1] flex-row items-center ${width < 288 && rate ? 'gap-[4px]' : 'gap-[8px]'}`}>
      <CardTitle>Points</CardTitle>
      <InfoHint hint="Your device estimates new points using the last published epoch’s rates." accessibilityLabel="How points work" />
    </View>
  );

  const summary = totals && total !== null && (
    <View className={compact ? 'items-start gap-[4px]' : 'max-w-full flex-row flex-wrap items-baseline gap-x-[16px] gap-y-[4px]'}>
      <View className="max-w-full flex-row flex-wrap items-baseline gap-x-[8px]">
        <Text className={`font-pp-sans-semi-bold tracking-[-0.5px] text-text ${totalSize}`} testID="points-total">
          <FigureText text={total} />
        </Text>
        {breakdown && (
          <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary" testID="points-estimate">estimate</Text>
        )}
      </View>
      {totals.pending > 0n && (
        <View className="pl-[22px]">
          <Text testID="points-under-review" className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">
            <Text className="font-pp-sans-medium"><FigureText text={formatPoints(totals.pending)} /></Text> under review
          </Text>
          {/* Keep the text baseline aligned with the estimate regardless of the icon size. */}
          <View className="absolute left-0 top-0 h-[20px] justify-center">
            {/* nw-keep(data-color): the clock SVG uses the same secondary theme colour as the review text. */}
            <AppIcon name="clock" size={16} color={Colors[colorScheme].textSecondary} />
          </View>
        </View>
      )}
    </View>
  );

  const actions = (
    <View className={compact ? 'flex-row items-center gap-[8px]' : 'flex-row items-center gap-[16px]'}>
      {rate && (
        <View ref={pillRef} onLayout={measurePill}>
          <Pill tone="info" label={`${formatCohort(rate)} early rate`} compact={narrow} testID="points-rate-chip" />
        </View>
      )}
      {iconOnly ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Points details"
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          onPress={toggleCollapsed}
          testID="points-details"
          className="menu-option-focus -my-[5px] -ml-[8px] -mr-[16px] h-[44px] w-[44px] items-center justify-center"
        >
          <DisclosureChevron expanded={open} />
        </Pressable>
      ) : (
        <DisclosureButton
          label="Details"
          accessibilityLabel="Points details"
          accessibilityState={{ expanded: open }}
          aria-expanded={open}
          expanded={open}
          alignEnd
          onPress={toggleCollapsed}
          testID="points-details"
        />
      )}
    </View>
  );

  return (
    <Card ref={ref} onLayout={onLayout} noPadding testID="portfolio-points-card">
      <View className={`${CARD_CONTENT_INSET} pb-[16px] ${open ? 'min-[640px]:pb-[24px]' : ''}`}>
        {breakdown && !compact ? (
          <View className="pt-[16px] flex-row items-center justify-between gap-[16px]">
            <View className="min-w-0 shrink items-start gap-[4px]">
              {title}
              {summary}
            </View>
            {actions}
          </View>
        ) : (
          <>
            <LedgerHeadingRow summary keepActionsInline={!!breakdown}>
              {title}
              {breakdown && actions}
            </LedgerHeadingRow>
            {summary}
          </>
        )}

        {state.status === 'locked' && <SupportingText>Sign in to sync your points.</SupportingText>}
        {state.status === 'no-epochs' && (
          <SupportingText>
            Points start with the first published epoch. Funds already in the pool will be counted from when they arrived.
          </SupportingText>
        )}
        {state.status === 'loading' && <Skeleton width={120} height={28} accessibilityLabel="Total points loading" />}
        {state.status === 'error' && <SupportingText>Points are temporarily unavailable.</SupportingText>}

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
              <LedgerHeader className="-mx-[12px] gap-[16px]">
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
            <View className="mt-[12px]">
              <ChartCaption>Points are estimated on this device and may change. Claims aren’t available yet.</ChartCaption>
            </View>
          </View>
        )}
      </View>
    </Card>
  );
}
