import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

import { Card, CardTitle } from '@/components/ui/card';
import { DisclosureButton } from '@/components/ui/disclosure-button';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { displayTokenSymbol } from '@/services/share-display';
import { getChainConfig } from '@/config/chains';
import { Skeleton } from '@/components/ui/skeleton';
import { useCollapsed } from '@/hooks/use-collapsed';
import { usePoints, type PointsState } from '@/hooks/use-points';
import {
  formatCohort,
  formatCountdown,
  formatPoints,
  pointsBreakdown,
  pointsTotal,
  type PointsFold,
  type PointsRow,
} from '@/services/points';

const INSET = 'px-[16px] min-[640px]:px-[24px]';
const POINTS_COLUMN = 'w-[72px] text-right min-[640px]:w-[104px]';
const PER_DAY_COLUMN = 'w-[56px] text-right min-[640px]:w-[96px]';

function Line({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View className={`flex-row items-center gap-[8px] border-t border-t-border-light py-[12px] ${INSET}`} testID={testID}>
      {children}
    </View>
  );
}

/** What is unusual about a row, or null when it simply accrues. */
function rowNote(row: PointsRow, nowSeconds: number): string | null {
  if (row.status === 'pending-review') return 'Under review';
  if (row.pending > 0n) return `${formatPoints(row.pending)} under review`;
  if (row.status === 'activating') {
    return row.activatesAt === null ? 'Not earning yet' : `Starts in ${formatCountdown(Math.max(0, row.activatesAt - nowSeconds))}`;
  }
  return null;
}

function PositionRow({ row, nowSeconds, showRate }: { row: PointsRow; nowSeconds: number; showRate: boolean }) {
  const chainName = getChainConfig(row.chainId)?.displayName ?? '';
  const note = rowNote(row, nowSeconds);
  const rate = showRate ? formatCohort(row.cohortBps) : '';
  return (
    <Line testID="points-row">
      <View className="min-w-0 flex-1 flex-row items-center gap-[10px]">
        <TokenNetworkIcon symbol={row.symbol} size={24} chainId={row.chainId} />
        <View className="min-w-0 flex-1">
          <View className="flex-row flex-wrap items-baseline gap-x-[8px]">
            <Text className="font-pp-sans-semi-bold text-[15px] leading-[20px] text-text">{row.symbol ? displayTokenSymbol(row.symbol) : 'Unknown asset'}</Text>
            {!!chainName && <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">{chainName}</Text>}
            {!!rate && <Text className="font-pp-sans-medium text-[13px] leading-[20px] text-accent" testID="points-row-rate">{rate}</Text>}
          </View>
          {!!note && <Text className="font-pp-sans text-[12px] leading-[16px] text-warning" testID="points-row-note">{note}</Text>}
        </View>
      </View>
      <Text className={`font-pp-sans-medium text-[15px] leading-[20px] text-text ${POINTS_COLUMN}`}>{formatPoints(pointsTotal(row))}</Text>
      <Text className={`font-pp-sans-medium text-[15px] leading-[20px] text-text ${PER_DAY_COLUMN}`}>{formatPoints(row.pointsPerDay)}</Text>
    </Line>
  );
}

function FoldedRow({ fold, kind, showRate = false }: { fold: PointsFold; kind: 'small' | 'closed'; showRate?: boolean }) {
  const text = 'font-pp-sans text-[14px] leading-[20px] text-text-muted';
  const rate = showRate ? formatCohort(fold.cohortBps) : '';
  return (
    <Line testID={`points-${kind}-row`}>
      <Text className={`min-w-0 flex-1 ${text}`}>
        {fold.count} {kind} {fold.count === 1 ? 'position' : 'positions'}{rate ? ` · ${rate}` : ''}
      </Text>
      <Text className={`${text} ${POINTS_COLUMN}`}>{formatPoints(fold.points)}</Text>
      <Text className={`${text} ${PER_DAY_COLUMN}`}>{kind === 'closed' ? '' : formatPoints(fold.pointsPerDay)}</Text>
    </Line>
  );
}

function Message({ children, tone = 'text-text-secondary' }: { children: ReactNode; tone?: string }) {
  return <Text className={`font-pp-sans text-[13px] leading-[18px] ${tone}`}>{children}</Text>;
}

/**
 * Points on the Portfolio page. Every figure is computed on this device by the
 * SDK, from the account's own notes and the parameters the ASP publishes with
 * each epoch (hooks/use-points.ts). With points disabled it renders nothing.
 */
export function PointsCard({ locked = false }: { locked?: boolean }) {
  return <PointsCardView state={usePoints(locked)} />;
}

/**
 * Presentation only; the account-scoped calculation remains in usePoints.
 *
 * Closed, the card never shows points per day: it gives away roughly how much
 * the account holds, and this is the view people screenshot. What makes the
 * total incomplete is shown whether the card is open or closed.
 */
export function PointsCardView({ state }: { state: PointsState }) {
  const [collapsed, toggleCollapsed] = useCollapsed('portfolio-points', true);

  if (state.status === 'disabled') return null;

  const totals = state.status === 'ready' ? state.totals : null;
  const breakdown = totals && totals.rows.length > 0 ? pointsBreakdown(totals.rows) : null;
  const open = breakdown !== null && !collapsed;
  const unavailableChains = state.status === 'ready'
    ? state.unavailableChainIds.map((chainId) => getChainConfig(chainId)?.displayName ?? `chain ${chainId}`)
    : [];
  const incomplete = (totals?.unknownTimeCount ?? 0) > 0 || unavailableChains.length > 0;

  return (
    <Card noPadding testID="portfolio-points-card">
      <View className={`flex-row flex-wrap items-center justify-between gap-x-[16px] gap-y-[8px] py-[16px] ${INSET}`}>
        <View className="gap-[4px]">
          <CardTitle>Points</CardTitle>
          {state.status === 'locked' ? (
            <Message>Sign in to sync your points.</Message>
          ) : state.status === 'no-epochs' ? (
            <Message>
              Points start with the first published epoch. Funds already in the pool will be counted from when they arrived.
            </Message>
          ) : state.status === 'loading' ? (
            <View className="min-h-[34px] justify-center">
              <Skeleton width={120} height={28} accessibilityLabel="Total points loading" />
            </View>
          ) : totals ? (
            <View className="flex-row flex-wrap items-baseline gap-x-[8px]">
              <Text className="font-pp-sans-semi-bold text-[28px] leading-[34px] tracking-[-0.5px] text-text" testID="points-total">
                {formatPoints(pointsTotal(totals))}
              </Text>
              <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">estimate</Text>
              {totals.pending > 0n && (
                <Text className="font-pp-sans text-[14px] leading-[20px] text-warning" testID="points-under-review">
                  {formatPoints(totals.pending)} under review
                </Text>
              )}
            </View>
          ) : (
            <Text className="font-pp-sans-semi-bold text-[16px] leading-[34px] text-text-muted">Unavailable</Text>
          )}
        </View>
        {breakdown && (
          <View className="flex-row items-center gap-[12px]">
            {breakdown.sharedCohort && (
              <View className="rounded-control bg-accent-soft px-[10px] py-[4px]" testID="points-rate-chip">
                <Text className="font-pp-sans-medium text-[13px] leading-[18px] text-accent">{formatCohort(breakdown.sharedCohort)} early rate</Text>
              </View>
            )}
            <DisclosureButton
              label="Details"
              accessibilityLabel="Points details"
              accessibilityState={{ expanded: open }}
              expanded={open}
              alignEnd
              onPress={toggleCollapsed}
              testID="points-details"
            />
          </View>
        )}
      </View>

      {totals && totals.rows.length === 0 && (
        <View className={`pb-[16px] ${INSET}`}>
          <Message>No points yet. Funds in the pool earn points from the moment they arrive.</Message>
        </View>
      )}

      {incomplete && (
        <View className={`gap-[6px] pb-[16px] ${INSET}`} testID="points-incomplete">
          {totals && totals.unknownTimeCount > 0 && (
            <Message tone="text-warning">
              {totals.unknownTimeCount === 1 ? '1 note is' : `${totals.unknownTimeCount} notes are`} not counted yet
              because some of {totals.unknownTimeCount === 1 ? 'its' : 'their'} details are not known on this device yet.
            </Message>
          )}
          {unavailableChains.length > 0 && (
            <Message tone="text-warning">
              Points on {unavailableChains.join(', ')} could not be loaded and are not included. They will be retried
              automatically.
            </Message>
          )}
        </View>
      )}

      {open && state.status === 'ready' && (
        <View testID="points-breakdown">
          <Line>
            <Text className="min-w-0 flex-1 font-pp-sans text-[13px] leading-[18px] text-text-secondary">Position</Text>
            <Text className={`font-pp-sans text-[13px] leading-[18px] text-text-secondary ${POINTS_COLUMN}`}>Points</Text>
            <Text className={`font-pp-sans text-[13px] leading-[18px] text-text-secondary ${PER_DAY_COLUMN}`}>Per day</Text>
          </Line>
          {breakdown.rows.map((row) => (
            <PositionRow key={row.key} row={row} nowSeconds={state.computedAt} showRate={!breakdown.sharedCohort} />
          ))}
          {breakdown.small && <FoldedRow fold={breakdown.small} kind="small" showRate={!breakdown.sharedCohort} />}
          {breakdown.closed && <FoldedRow fold={breakdown.closed} kind="closed" />}
          <Line>
            <Message>
              Worked out on this device. Points are estimated, can&apos;t be claimed yet and may be recalculated.
            </Message>
          </Line>
        </View>
      )}
    </Card>
  );
}
