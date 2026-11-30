import { LedgerColumnFilter, type FilterColumn } from '@/components/ui/ledger-column-filter';
import { LedgerHeader } from '@/components/ui/ledger-header';
import { AssetIdentity, AssetValue, LedgerAmount, LedgerSwapPair, LedgerTimestamp, MetricLabel } from '@/components/ui/asset-ledger';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { SupportingText, transactionValueType } from '@/components/ui/typography';
import { TransactionStatusMark } from './transaction-status-mark';
import { DisclosureChevron } from '@/components/ui/card';
import React, { useState } from 'react';
import { PoolAssetLink } from './pool-asset-link';
import { Platform, View, Text, Pressable } from 'react-native';
import { FigureText } from '@/components/ui/share-figure';
import { useShareYield } from '@/hooks/use-share-yield';
import { formatApyPercent } from '@/services/share-yield';
import { useBackHandler } from '@/hooks/use-back-handler';
import { CopyIconButton } from '@/components/ui/copy-address';
import { MY_POOLS_TABLE_WIDTH, MY_POOLS_SUMMARY_WIDTH, myPoolsLedgerColumns, myPoolsSummaryAmountWidth, myPoolsSwapNeedsOwnLine } from '@/services/my-pools-layout';
import { cardAmount, type LedgerStatus } from '@/services/my-pools-display';

/** One content grid for both personal cards; smaller screens retain room for amounts. */
export const myPoolsCardInset = (width: number) => width < 320 ? 'px-[14px]' : width < MY_POOLS_TABLE_WIDTH ? 'px-[22px]' : 'px-[32px]';

// Header and rows share these slots. Empty data never shifts adjacent figures.
// Reserve a single line for common legacy names before compacting the ledger.
export const BALANCE_LEDGER_MIN_WIDTH = 480;
const BALANCE_COLUMNS = {
  identity: 'min-w-[140px] flex-1',
  yield: 'w-[56px] items-end',
  earned: 'w-[120px] items-end',
  amount: 'w-[128px] items-end',
  row: 'flex-row items-start gap-[12px]',
} as const;

export function MyPoolsAssetYield({ chainId, tokenAddress }: { chainId: number; tokenAddress: string }) {
  const { yield: live, loading } = useShareYield({ chainId, tokenAddress });
  return <Text testID="balance-metric-value" className={`font-pp-sans-medium text-[16px] leading-[22px] ${live ? 'text-text' : 'text-text-secondary'}`}>
    <FigureText text={live ? `${formatApyPercent(live.netApyPercent)}%` : loading ? '…' : ''} />
  </Text>;
}

function BalanceColumnLabel({ column }: { column: keyof typeof BALANCE_COLUMN_LABELS }) {
  return <MetricLabel dense>{BALANCE_COLUMN_LABELS[column]}</MetricLabel>;
}
const BALANCE_COLUMN_LABELS = { identity: 'Asset', yield: 'APY', earned: 'Yield earned', amount: 'Balance' } as const;

export function MyPoolsBalanceColumns() {
  return <View testID="balance-column-headings" className={`${BALANCE_COLUMNS.row} pb-[2px]`}>
    {(['identity', 'yield', 'earned', 'amount'] as const).map(column => <View key={column} className={BALANCE_COLUMNS[column]}>
      <BalanceColumnLabel column={column} />
    </View>)}
  </View>;
}

export function MyPoolsBalanceRow({ symbol, name, chainId, chain, amount, usd, apy, earned, stackMetrics = false, onPress, testID }: {
  symbol: string; name: string; chainId: number; chain: string; amount: string; usd: string;
  apy: React.ReactNode; earned?: { quantity: string; value: string }; stackMetrics?: boolean; onPress: () => void; testID: string;
}) {
  const earnedValue = earned ? <AssetValue dense loadingLabel="Loading yield earned" quantity={earned.quantity} value={earned.value} /> : null;
  return <View testID="balance-ledger-row" className="relative -mx-[12px] gap-[8px] rounded-control px-[12px] py-[10px]">
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`View ${name} pool`} testID={testID}
        className="interaction-surface absolute inset-0 rounded-control" />
    <View pointerEvents="none" className={BALANCE_COLUMNS.row}>
      <View className={stackMetrics ? 'min-w-0 flex-1' : BALANCE_COLUMNS.identity}>
        <AssetIdentity dense symbol={symbol} name={name} chain={chain} chainId={chainId} />
      </View>
      {!stackMetrics && <>
        <View testID="balance-yield-column" className={BALANCE_COLUMNS.yield}>{apy}</View>
        <View testID="balance-earned-column" className={BALANCE_COLUMNS.earned}>{earnedValue}</View>
      </>}
      <View testID="balance-amount-column" className={stackMetrics ? 'max-w-[50%] min-w-0' : BALANCE_COLUMNS.amount}>
        <AssetValue dense value={cardAmount(usd)} quantity={cardAmount(amount)} />
      </View>
    </View>
    {stackMetrics && (apy || earned) && <View pointerEvents="box-none" testID="balance-mobile-metrics" className="flex-row flex-wrap items-start justify-between gap-x-[16px] gap-y-[8px]">
      {earned && <View className="min-w-0 flex-row items-start gap-[8px]">
        <BalanceColumnLabel column="earned" />
        {earnedValue}
      </View>}
      {apy && <View className="ml-auto flex-row items-center gap-[8px]">
        <BalanceColumnLabel column="yield" />
        {apy}
      </View>}
    </View>}
  </View>;
}


function ExpandedField({ label, children, testID, labelID }: { label: string; children: React.ReactNode; testID?: string; labelID?: string }) {
  return <View className="min-w-0 gap-[3px]">
    <SupportingText muted testID={labelID}>{label}</SupportingText>
    <Text testID={testID} className={transactionValueType}>{children}</Text>
  </View>;
}

export function MyPoolsTransactionRow({ width, date, time, title, route, status, network, amount, pair, detailsLabel, details, detailsAddress, menu, onOpen }: {
  width: number; date: string; time: string; title: string; route: string; network: string; status: LedgerStatus | null;
  amount: React.ReactNode; pair: boolean; detailsLabel: string; details: string; detailsAddress?: string; menu: React.ReactNode; onOpen: () => void;
}) {
  const summary = width < MY_POOLS_SUMMARY_WIDTH;
  const columns = myPoolsLedgerColumns(width);
  const [expanded, setExpanded] = useState(false);
  const DesktopContent = Platform.OS === 'web' ? View : Pressable;
  const separateAmount = pair && myPoolsSwapNeedsOwnLine(width);
  const summaryTracks = width < 340 ? '-mx-[4px] gap-[3px]' : 'gap-[8px]';
  const type = <View pointerEvents={summary ? "box-none" : "auto"} className="min-w-0 flex-row items-center" style={/* nw-keep(measured-or-inset): the desktop type starts at the matching header slot. */ { gap: summary ? (width < 340 ? 3 : 10) : columns.network ? columns.gap : columns.status + columns.gap - 20 }}>
    {columns.network > 0 ? <View style={{ width: columns.status }} className="flex-row items-center gap-[6px]">
      <TransactionStatusMark status={status} />
      {status && <View className="min-w-0 shrink"><SupportingText>{status.label}</SupportingText></View>}
    </View> : <TransactionStatusMark status={status} />}
    <View pointerEvents={summary ? "none" : "auto"} testID="transaction-identity" className="min-w-0 flex-1 gap-[3px]">
      <Text numberOfLines={summary ? 2 : 1} className={transactionValueType}>{title}</Text>
      {!!route && <Text numberOfLines={1} className="font-pp-sans text-[12px] leading-[18px] text-text-secondary">{route}</Text>}
    </View>
  </View>;
  const detailValue = <><FigureText text={details} />{detailsAddress && <CopyIconButton value={detailsAddress} size={12} />}</>;
  const detail = <View className="gap-[3px] min-w-0 shrink">
    <SupportingText muted testID="transaction-detail-label">{detailsLabel}</SupportingText>
    <SupportingText testID="transaction-detail-value">{detailValue}</SupportingText>
  </View>;
  const roomyDetails = myPoolsSummaryAmountWidth(width) >= 244;
  const amountTrack = { width: myPoolsSummaryAmountWidth(width) };
  return <View testID="my-pools-transaction-row" className="transaction-ledger-row relative -mx-[12px] rounded-control px-[12px] py-[10px] gap-[8px]">
    <Pressable accessibilityRole="button" accessibilityLabel={`View details for ${title} on ${date} at ${time}`}
      onPress={onOpen} className="interaction-surface absolute inset-0 rounded-control" />
    {summary ? <>
      <View pointerEvents="box-none" className={`min-h-[44px] flex-row items-center ${summaryTracks}`}>
        <View pointerEvents="box-none" className="flex-1 min-w-0">{type}</View>
        {!separateAmount && <View pointerEvents="none" style={amountTrack} className="min-w-0 flex-row items-center">{amount}</View>}
        <Pressable accessibilityRole="button" accessibilityLabel={`${expanded ? 'Collapse' : 'Expand'} ${title} on ${date} at ${time}`}
          hitSlop={5} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}
          className="interaction-control rounded-control">
          <DisclosureChevron expanded={expanded} />
        </Pressable>
      </View>
      {separateAmount && <View pointerEvents="none" className="min-w-0">{amount}</View>}
      {expanded && <View testID="my-pools-transaction-details" className={`flex-row items-start ${summaryTracks}`}>
        <View className={roomyDetails ? 'min-w-0 flex-1 pl-[30px]' : 'min-w-0 flex-1'}>
          <ExpandedField label="Time" labelID="transaction-time-label" testID="transaction-date-time">{date} · {time}</ExpandedField>
        </View>
        <View style={/* nw-keep(measured-or-inset): Align expanded details with the measured amount column. */ roomyDetails ? amountTrack : undefined} className={roomyDetails ? 'min-w-0' : 'min-w-0 flex-[2]'}>
          <View className="w-full max-w-[244px] flex-row items-start gap-[8px]">
            <View className="min-w-0 flex-[1.35]"><ExpandedField label={detailsLabel} labelID="transaction-detail-label" testID="transaction-detail-value">{detailValue}</ExpandedField></View>
            <View className="min-w-[64px] flex-1"><ExpandedField label="Network">{network}</ExpandedField></View>
          </View>
        </View>
        <View className="w-[28px] items-center">{menu}</View>
      </View>}
    </> : <DesktopContent accessible={false} onPress={Platform.OS === 'web' ? undefined : onOpen} className="flex-row items-center" style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { gap: columns.gap }}>
      <View style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { width: columns.time }} className="gap-[3px]"><LedgerTimestamp date={date} time={time} testID="transaction" /></View>
      <View style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { width: columns.transaction }}>{type}</View>
      <View className="min-w-0 flex-1 flex-row items-center">{amount}</View>
      {columns.network > 0 && <View testID="transaction-network" style={{ width: columns.network }}>
        <SupportingText>{network}</SupportingText>
      </View>}
      <View style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { width: columns.details }}>{detail}</View>
      <View style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { width: columns.actions }}>{menu}</View>
    </DesktopContent>}
  </View>;
}

export function MyPoolsColumnFilters({ width, groups, search, onSearch }: {
  width: number;
  groups: FilterColumn[]; search: string; onSearch: (value: string) => void;
}) {
  const [open, onOpen] = useState<string | null>(null);
  const summary = width < MY_POOLS_SUMMARY_WIDTH;
  const columns = myPoolsLedgerColumns(width);
  const visibleGroups = !columns.network ? groups : groups.flatMap(column => {
    if (column.label !== 'Details') return [column];
    const network = column.groups.find(group => group.label === 'Network');
    return network ? [
      { label: 'Network', active: network.value !== 'All', groups: [network] },
      { ...column, active: !!search.trim(), groups: column.groups.filter(group => group !== network) },
    ] : [column];
  });
  useBackHandler(open !== null, () => onOpen(null));
  return <LedgerHeader testID="my-pools-filters" className={summary ? '' : '-mx-[12px]'} style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { columnGap: summary ? 24 : columns.gap, rowGap: 4 }}>
    {visibleGroups.map((column) => <View key={column.label}
      style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ summary ? { flexShrink: 0 } : column.label === 'Time' ? { width: columns.time } : column.label === 'Status' ? { width: columns.status } : column.label === 'Transaction' ? { width: columns.transaction - columns.status - columns.gap } : column.label === 'Network' ? { width: columns.network } : column.label === 'Details' ? { width: columns.details + columns.actions + columns.gap } : { flex: 1 }}
      className={`relative overflow-visible ${open === column.label ? 'z-[99999]' : 'z-[1]'}`}>
      <LedgerColumnFilter column={column} open={open === column.label} onOpen={onOpen}
        compactTrigger={!summary} iconOnly={column.label === 'Status' && !columns.network} alignEnd={column.label === 'Details'} width={width} search={search} onSearch={onSearch} />
    </View>)}
  </LedgerHeader>;
}

type LedgerLeg = { walletTokenAddress?: string; asset: string; chainId: number; amount: string; usd: string };

export function MyPoolsSwapAmounts({ from, to, width, contentWidth }: { from: LedgerLeg; to: LedgerLeg; width: number; contentWidth: number }) {
  const columns = myPoolsLedgerColumns(width);
  const summary = width < MY_POOLS_SUMMARY_WIDTH;
  const cellWidth = summary ? myPoolsSummaryAmountWidth(width) : contentWidth - columns.time - columns.transaction - columns.details - columns.network - columns.actions - columns.gap * (columns.network ? 5 : 4);
  const compact = summary || cellWidth < 328;
  const leg = (value: LedgerLeg) => {
    const mark = <TokenNetworkIcon symbol={value.asset} chainId={value.chainId} size={compact ? 18 : 32} />;
    const icon = summary ? mark : <PoolAssetLink asset={value.asset} chainId={value.chainId} walletTokenAddress={value.walletTokenAddress}>{mark}</PoolAssetLink>;
    return <LedgerAmount intrinsic compact={compact} icon={icon} amount={value.amount} usd={value.usd} />;
  };
  return <View className={summary ? 'w-full max-w-[244px]' : compact ? 'w-full max-w-[256px]' : 'w-full max-w-[360px]'}><LedgerSwapPair aligned compact={compact} from={leg(from)} to={leg(to)} /></View>;
}
