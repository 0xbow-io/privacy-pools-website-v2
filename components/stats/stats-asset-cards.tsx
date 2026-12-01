import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { LedgerColumnFilter, type FilterColumn } from '@/components/ui/ledger-column-filter';
import { ClearFiltersButton } from '@/components/ui/clear-filters-button';
import { getYieldShareToken } from '@/services/share-yield';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
import { SHEET_MAX_WIDTH } from '@/components/ui/dialog-actions';
import { LedgerHeader } from '@/components/ui/ledger-header';
import { PageControls } from '@/components/ui/page-controls';
import { NavigationAction } from '@/components/ui/navigation-action';
import { AssetIdentity, CompactMetricGrid, FinancialMetric } from '@/components/ui/asset-ledger';
import { SupportingText } from '@/components/ui/typography';
import { memo, useMemo, useState } from 'react';
import { useWindowDimensions, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CARD_CONTENT_INSET, Card, CardTitle, CardCount, CARD_TOOLBAR_ROW } from '@/components/ui/card';
import { BlockchainFilter } from '@/components/pools/blockchain-filter';
import { getChainConfig } from '@/config/chains';
import { getPoolPath, isSupersededLegacyPool } from '@/config/pool-paths';
import { LOADING_FIGURE } from '@/services/token-format';
import { formatUsd } from '@/services/format-fiat';
import { displayTokenSymbol } from '@/services/share-display';
import { LiveYieldMetric } from '@/components/yield/yield-metric';
import { EXPLORE_POOLS_COLLAPSED_ROWS, applyChainFilter, poolsWindow, showMoreLabel, matchesPoolRange } from '@/services/explore-pools';
import type { GlobalStatisticsView, StatsAssetRow } from '@/hooks/use-global-statistics';

/**
 * Every per-asset figure the ASP can publish, in display order. Declared once
 * so the card can work out which of them the deployed API actually sends and
 * lay every row out on the SAME columns — a per-row "omit if null" made the
 * figures shift sideways from row to row whenever one pool was missing a field.
 */
const STAT_COLUMNS: { key: string; label: string; get: (row: StatsAssetRow) => string | null }[] = [
  { key: 'deposited', label: 'Deposited', get: (r) => (r.depositsUsd === null ? null : formatUsd(r.depositsUsd)) },
  { key: 'deposits', label: 'Deposits', get: (r) => (r.depositsCount === null ? null : r.depositsCount.toLocaleString('en-US')) },
  { key: 'withdrawals', label: 'Withdrawals', get: (r) => (r.withdrawalsCount === null ? null : r.withdrawalsCount.toLocaleString('en-US')) },
  { key: 'transfers', label: 'Transfers', get: (r) => (r.transfersCount === null ? null : r.transfersCount.toLocaleString('en-US')) },
  { key: 'avgDeposit', label: 'Avg deposit', get: (r) => (r.avgDepositUsd === null ? null : formatUsd(r.avgDepositUsd)) },
  { key: 'medianDeposit', label: 'Median deposit', get: (r) => (r.medianDepositUsd === null ? null : formatUsd(r.medianDepositUsd)) },
];

type StatColumn = (typeof STAT_COLUMNS)[number];
const wideStat = (column: StatColumn) => ['deposited', 'avgDeposit', 'medianDeposit'].includes(column.key);
const statColumnClass = (column: StatColumn) => wideStat(column) ? 'min-w-[136px] flex-1 basis-[136px]' : 'min-w-[80px] flex-1 basis-[80px]';

function PoolHeadings({ columns, filters, open, onOpen, width, compact }: { columns: StatColumn[]; filters: FilterColumn[]; open: string | null; onOpen: (value: string | null) => void; width: number; compact: boolean }) {
  const control = (filter: FilterColumn, index: number) => <LedgerColumnFilter column={filter} open={open === filter.label} onOpen={onOpen} alignEnd={index > 0} alignLabelEnd={!compact && index > 0} width={width} />;
  if (compact) {
    if (width < 480) return null;
    return <LedgerHeader testID="explore-pool-headings" className="mx-[12px] mb-[4px] gap-x-[24px] gap-y-[4px]">
      {filters.map((filter, index) => <View key={filter.label} className={open === filter.label ? 'z-[99999]' : 'z-[1]'}>{control(filter, index)}</View>)}
    </LedgerHeader>;
  }
  return <LedgerHeader testID="explore-pool-headings" className="mx-[12px] mb-[4px] gap-[20px]">
    <View className={`w-[176px] min-h-[32px] justify-center ${open === 'Asset' ? 'z-[99999]' : 'z-[1]'}`}>{control(filters[0], 0)}</View>
    <View className="flex-1 flex-row items-center gap-[20px]">
      {['APY', 'Pool TVL', ...columns.map(column => column.label)].map((label, index) => {
        const filter = filters.find(item => item.label === label);
        const track = index < 2 ? (index === 0 ? 'min-w-[80px] flex-1 basis-[80px]' : 'min-w-[136px] flex-1 basis-[136px]') : statColumnClass(columns[index - 2]);
        return <View key={label} className={`${track} items-end ${open === label ? 'z-[99999]' : 'z-[1]'}`}>
          {filter && control(filter, index + 1)}
        </View>;
      })}
    </View>
  </LedgerHeader>;
}

// The Chain menu is absolutely positioned inside the card header and has to
// escape the card's own overflow:hidden. Card applies the caller's `style`
// last, which is the documented way to override it (DROPDOWN_ZINDEX_PATTERN.md).
// nw-keep(forwarded-style-contract): caller-last overflow must beat Card's base class
const CARD_OVERFLOW = { overflow: 'visible' } as const;

/** Pool rows keep all published statistics visible in aligned, compact columns. */
const AssetRow = memo(function AssetRow({ row, columns, wideColumns, compact, gridColumns }: { row: StatsAssetRow | null; columns: StatColumn[]; wideColumns: StatColumn[]; compact: boolean; gridColumns: 2 | 3 }) {
  const router = useRouter();
  const symbol = row ? displayTokenSymbol(row.symbol) : '';
  const chainLabel = row ? getChainConfig(row.chainId)?.displayName ?? `Chain ${row.chainId}` : '';
  const phone = compact && gridColumns === 2;
  const yieldMetric = row ? <LiveYieldMetric heading={compact} compact denseValue={phone} align="end" chainId={row.chainId} tokenAddress={row.tokenAddress} testID={`stats-pool-apy-${row.chainId}-${row.symbol}`} /> : <FinancialMetric compact denseValue={phone} align="end" label={compact ? "APY" : ""} loading value={null} />;
  const tvl = <FinancialMetric compact denseValue={phone} reserveDetail={compact} align={compact ? 'start' : 'end'} label={compact ? 'Pool TVL' : ''} value={row?.tvlTokenText ?? null} loading={!row || row.tokenLoading} detailLoading={!row} detail={!row ? LOADING_FIGURE : row.tvlUsd !== null ? formatUsd(row.tvlUsd) : undefined} />;
  const metric = (column: StatColumn) => <FinancialMetric key={column.key} compact denseValue={phone} align={compact && !(phone && column.key === 'transfers') ? 'start' : 'end'} label={compact ? column.label : ''}
    value={!row ? null : column.key === 'deposited' ? row.totalDepositedTokenText ?? null : column.key === 'avgDeposit' ? row.avgDepositTokenText ?? null : column.key === 'medianDeposit' ? row.medianDepositTokenText ?? null : column.get(row)}
    loading={!row || (wideStat(column) && row.tokenLoading)} detailLoading={!row} detail={wideStat(column) && (row ? column.get(row) : LOADING_FIGURE)} />;
  return <View testID={row ? "explore-pool-ledger-row" : "explore-pool-loading-row"} className={`relative ${CARD_CONTENT_INSET} py-[12px]`}>
    {row && <Pressable className="absolute inset-y-[4px] inset-x-[12px] rounded-control interaction-surface"
      onPress={() => router.push(getPoolPath(row.symbol, row.chainId) as Parameters<typeof router.push>[0])}
      accessibilityRole="button" accessibilityLabel={`${symbol} pool statistics on ${chainLabel}`}
      testID={`stats-pool-row-${row.chainId}-${row.symbol}`} />}
    <View pointerEvents="box-none" className="ledger-row-content flex-row flex-wrap items-start gap-x-[20px] gap-y-[12px]">
      {/* The two-line identity keeps the same band whether this pool has an
          APY or not. Match the compact metric label, gap and value heights. */}
      <View className={compact ? "w-full min-h-[44px] min-[640px]:min-h-[48px] min-[1024px]:min-h-[50px] flex-row items-start gap-[12px]" : "w-[176px] flex-row"}>
        {row ? <AssetIdentity inline={phone} symbol={row.symbol} name={symbol} chain={chainLabel} chainId={row.chainId} /> : (
          <View className="flex-1 flex-row items-center gap-[8px] min-[640px]:gap-[12px]">
            <View aria-hidden className="h-[32px] w-[32px] shrink-0" />
            <View className="gap-[2px]">
              <Skeleton width={52} height={22} accessibilityLabel="Loading pool asset" />
              <Skeleton width={72} height={18} accessibilityLabel="Loading network" />
            </View>
          </View>
        )}
        {compact && !phone && yieldMetric}
      </View>
      {phone ? <>
        <CompactMetricGrid columns={3} tight tracks="pool">
          {tvl}
          {columns.filter(column => column.key === 'deposited').map(metric)}
          {yieldMetric}
        </CompactMetricGrid>
        <CompactMetricGrid columns={3} tight tracks="pool">{columns.filter(column => column.key !== 'deposited').map(metric)}</CompactMetricGrid>
      </> : compact ? <CompactMetricGrid columns={gridColumns}>
        {tvl}{columns.map(metric)}
      </CompactMetricGrid> : <View className="flex-1 flex-row gap-[20px]">
        <View className="min-w-[80px] flex-1 basis-[80px]">{yieldMetric}</View>
        <View className="min-w-[136px] flex-1 basis-[136px]">{tvl}</View>
        {wideColumns.map(column => <View key={column.key} className={statColumnClass(column)}>{columns.includes(column) && metric(column)}</View>)}
      </View>}
    </View>
  </View>;
});

/**
 * Per-pool (per-asset) rows — REAL data, all of it from
 * `apiClient.getAssetsStats('all')` (`AssetsStatsResponse.assets`):
 *   Pool TVL $      ← totalInAssetValueUsd (stablecoin-repaired, see the hook)
 *   Pool TVL token  ← totalInAssetValue ÷ decimals
 *   Deposited       ← totalDepositsValueUsd
 *   Deposits        ← totalDepositsCount
 * Nothing here is fabricated, and any field the ASP omits is omitted from the
 * card rather than rendered as a zero.
 *
 * EVERY CHAIN THE BUILD SERVES, not the selected one: Explore is the protocol
 * page, so a viewer standing on Citrea should still see the mainnet and
 * Optimism pools. The table's own Chain control (top right) narrows it, and it
 * is the SAME BlockchainFilter the transactions feed below uses, so the two
 * controls behave identically instead of being two dropdowns that look alike.
 *
 * All of the arithmetic (scope, order, window) lives in services/explore-pools.ts:
 * CI runs `bun test services scripts` and never renders a component.
 */
export function StatsAssetCards({ stats, clipOffscreen }: { stats: GlobalStatisticsView; clipOffscreen: boolean }) {
  const { assets, chainOptions, isAssetsLoading, error } = stats;
  // A column earns its place only if SOME pool has that figure — a field the
  // deployed API never sends stays off the card entirely, rather than becoming
  // a strip of em dashes.
  const loadingDirectory = isAssetsLoading && assets.length === 0;
  // Start with the totals and counts. Deposit-size averages are optional
  // enrichments and only gain columns when the feed actually supplies them.
  const activeColumns = useMemo(() => STAT_COLUMNS.filter(column => loadingDirectory
    ? column.key !== 'avgDeposit' && column.key !== 'medianDeposit'
    : assets.some(row => column.get(row) !== null)), [assets, loadingDirectory]);

  // Sparse feeds can omit entire count columns. Keep the same column tracks
  // for the remaining headings and figures when switching to the live data.
  const wideColumns = useMemo(() => STAT_COLUMNS.filter(column =>
    (column.key !== 'avgDeposit' && column.key !== 'medianDeposit') || activeColumns.includes(column)), [activeColumns]);
  const viewport = useWindowDimensions();
  const { width: cardWidth, ref, onLayout } = useMeasuredWidth(Math.min(viewport.width - 40, PAGE_CONTENT_MAX_WIDTH));
  // Header and data share exact column minima; switch the whole ledger together.
  const ledgerMinWidth = 48 + 176 + 80 + 136 + wideColumns.reduce((sum, column) => sum + (wideStat(column) ? 136 : 80), 0) + (wideColumns.length + 2) * 20;
  const compact = cardWidth < ledgerMinWidth;
  const gridColumns = cardWidth >= 540 ? 3 : 2;

  const [chainFilter, setChainFilter] = useState<Set<number>>(new Set());
  const [filterOpen, setFilterOpen] = useState(false);
  // A plain pool a share replaced (legacy ETH once ppETH opened) is not a pool
  // to explore: two rows named ETH with the closed one on top by TVL was the
  // reading this avoids (Pat, 2026-09-18). Its notes stay reachable from My
  // balances and its -legacy URL.
  const listed = useMemo(() => assets.filter(row => !isSupersededLegacyPool(row.symbol, row.chainId)), [assets]);
  const [columnValues, setColumnValues] = useState<Record<string, string>>({});
  const [openColumn, setOpenColumn] = useState<string | null>(null);
  const numericValue = (row: StatsAssetRow, key: string): number | null => ({
    tvl: row.tvlUsd, deposited: row.depositsUsd, deposits: row.depositsCount,
    withdrawals: row.withdrawalsCount, transfers: row.transfersCount,
    avgDeposit: row.avgDepositUsd, medianDeposit: row.medianDepositUsd,
  } as Record<string, number | null>)[key] ?? null;
  const hasColumnFilters = Object.values(columnValues).some(value => value !== 'All');
  const scopedRows = applyChainFilter(listed, chainFilter);
  const rows = !hasColumnFilters ? scopedRows : scopedRows.filter(row => {
    if (columnValues.Asset && columnValues.Asset !== 'All' && displayTokenSymbol(row.symbol) !== columnValues.Asset) return false;
    const yieldBearing = Boolean(getYieldShareToken(row.chainId, row.tokenAddress));
    if (columnValues.APY === 'Yield-bearing' && !yieldBearing || columnValues.APY === 'Non-yield' && yieldBearing) return false;
    return [{ key: 'tvl', label: 'Pool TVL' }, ...activeColumns].every(column => matchesPoolRange(numericValue(row, column.key), columnValues[column.label] ?? 'All'));
  });
  const makeFilter = (label: string, options: string[], groupLabel = label): FilterColumn => ({ label, active: !!columnValues[label] && columnValues[label] !== 'All', groups: [{
    label: groupLabel, value: columnValues[label] ?? 'All', options,
    onChange: value => setColumnValues(previous => ({ ...previous, [label]: value })),
  }] });
  const ranges = ['All', 'Zero', 'Above zero', 'At least 100', 'At least 1,000', 'At least 100,000'];
  const columnFilters = [makeFilter('Asset', ['All', ...new Set(listed.map(row => displayTokenSymbol(row.symbol)))]),
    makeFilter('APY', ['All', 'Yield-bearing', 'Non-yield']), makeFilter('Pool TVL', ranges, 'Pool TVL (USD)'),
    ...activeColumns.map(column => makeFilter(column.label, ranges, wideStat(column) ? `${column.label} (USD)` : column.label))];

  // The expansion and the page are stored WITH the chain selection they belong
  // to, so narrowing the filter falls back to the short table by derivation:
  // no reset effect, no state write during render. (`poolsWindow` still clamps
  // the page, for the case the list shrinks under the SAME selection because a
  // refetch dropped a pool.)
  const viewKey = JSON.stringify([[...chainFilter].sort((a, b) => a - b), columnValues]);
  const [pager, setPager] = useState({ viewKey, expanded: false, page: 0 });
  const onCurrentView = pager.viewKey === viewKey;
  // The top-10 collapse is for the unfiltered list. With chains picked, the
  // three richest pools were often all on one chain (Ethereum's three, on
  // prod), so choosing Ethereum + Citrea looked like Citrea had been ignored:
  // its pool sat behind "Show more" (Pat, 2026-09-04). A chosen filter shows
  // everything it matches, paged.
  const win = poolsWindow({
    total: rows.length,
    expanded: hasColumnFilters || chainFilter.size > 0 || (onCurrentView && pager.expanded),
    page: onCurrentView ? pager.page : 0,
  });
  const visible = rows.slice(win.start, win.end);

  // Keep dropdowns free to extend past their rows while open.
  const clipRows = clipOffscreen && !filterOpen && openColumn === null;
  const header = (
    <View className={`z-[99999] ${CARD_TOOLBAR_ROW} min-[541px]:min-h-[62px] justify-between gap-[10px] overflow-visible ${CARD_CONTENT_INSET} pt-[14px] pb-0 min-[541px]:pb-[10px]`}>
      <View className="flex-row items-baseline gap-[6px]">
        <CardTitle>Pools</CardTitle>
        {loadingDirectory ? <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><Skeleton width={20} height={20} /></View> : !(error && assets.length === 0) && <CardCount>{rows.length}</CardCount>}
      </View>
      <View className="flex-row flex-wrap items-center gap-[14px] overflow-visible">
        {(hasColumnFilters || chainFilter.size > 0) && <ClearFiltersButton testID="pools-clear-filters" onPress={() => { setColumnValues({}); setChainFilter(new Set()); setOpenColumn(null); }} />}
        {/* Only worth a control when there is something to choose between. */}
        {chainOptions.length >= 2 ? (
          <BlockchainFilter
            closeOnSelect
            open={filterOpen}
            onToggle={() => { setOpenColumn(null); setFilterOpen(!filterOpen); }}
            onClose={() => setFilterOpen(false)}
            options={chainOptions}
            selected={chainFilter}
            onChange={setChainFilter}
            align="end"
          />
        ) : null}
      </View>
    </View>
  );

  if (assets.length === 0 && !isAssetsLoading) {
    return (
      // Same overflow contract as the populated card below, so the message and
      // the table are the same shape.
      <Card noPadding style={CARD_OVERFLOW} ref={ref} onLayout={onLayout}>
        {header}
        <View className="p-[20px]">
          <SupportingText size="small" muted>
            {error
                ? `Pool statistics are unavailable right now (${error})`
                : 'No pool statistics published yet.'}
          </SupportingText>
        </View>
      </Card>
    );
  }

  return (
    // ONE container, pools as rows inside it — they were separate cards with
    // a gutter between each, which spent a lot of height on chrome and made
    // three pools look like three unrelated things.
    //
    // z-[90] beats the transactions card's z-[80] below: the Chain menu opens
    // downward, over that card (DROPDOWN_ZINDEX_PATTERN.md).
    <Card noPadding removeClippedSubviews={clipRows} className="z-[90]" style={CARD_OVERFLOW} ref={ref} onLayout={onLayout}>
      {header}
      {/* Below the header's stacking context, so the row borders cannot paint
          over an open Chain menu (DROPDOWN_ZINDEX_PATTERN.md §6). */}
      <View removeClippedSubviews={clipRows} className="z-[1] pb-[8px]">
        {viewport.width > SHEET_MAX_WIDTH && <PoolHeadings columns={wideColumns} filters={columnFilters} open={openColumn} onOpen={value => { setFilterOpen(false); setOpenColumn(value); }} width={cardWidth} compact={compact} />}
        {rows.length === 0 && !isAssetsLoading ? (
          <View className="p-[20px]">
            <SupportingText size="small" muted>
              No pools on the selected chains.
            </SupportingText>
          </View>
        ) : null}
        {loadingDirectory && <SkeletonGroup label="Loading pools">
          {Array.from({ length: Math.min(stats.configuredPoolCount, EXPLORE_POOLS_COLLAPSED_ROWS) }, (_, index) =>
            <AssetRow key={index} row={null} wideColumns={wideColumns} columns={activeColumns} compact={compact} gridColumns={gridColumns} />)}
          {stats.configuredPoolCount > EXPLORE_POOLS_COLLAPSED_ROWS && (
            <View className={`items-end ${CARD_CONTENT_INSET} pt-[4px] pb-[12px]`}>
              <View className="h-[32px] justify-center"><Skeleton width={96} height={18} /></View>
            </View>
          )}
        </SkeletonGroup>}
        {visible.map((row) => (
          <AssetRow
            key={row.key}
            row={row}
            gridColumns={gridColumns}
            wideColumns={wideColumns}
            columns={activeColumns}
            compact={compact}
          />
        ))}
        {!hasColumnFilters && chainFilter.size === 0 && (win.showMore || (onCurrentView && pager.expanded)) ? (
          <View className={`items-end ${CARD_CONTENT_INSET} pt-[4px] pb-[12px]`}>
            <NavigationAction alignEnd expanded={onCurrentView && pager.expanded}
              label={onCurrentView && pager.expanded ? "Show less" : showMoreLabel(win.showMoreCount, win.hiddenCount)}
              onPress={() => setPager({ viewKey, expanded: !(onCurrentView && pager.expanded), page: 0 })}
              accessibilityState={{ expanded: onCurrentView && pager.expanded }}
              accessibilityLabel={onCurrentView && pager.expanded ? "Show fewer pools" : `Show ${win.showMoreCount} more pools`} testID="stats-pools-load-more" />
          </View>
        ) : null}
        {win.showPager ? (
          <View className="flex-row justify-end px-[16px] py-[8px]">
            <PageControls page={win.page + 1} pages={win.pageCount} label="pools"
              previousTestID="stats-pools-prev-page" nextTestID="stats-pools-next-page"
              onPrevious={() => setPager({ viewKey, expanded: true, page: win.page - 1 })}
              onNext={() => setPager({ viewKey, expanded: true, page: win.page + 1 })} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}
