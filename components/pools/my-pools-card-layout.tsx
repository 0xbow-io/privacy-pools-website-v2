import { useCompactPhoneLayout } from '@/hooks/use-window-layout';
import { LedgerColumnLabel, LedgerColumnFilter, type FilterColumn } from '@/components/ui/ledger-column-filter';
import { LedgerHeader, LedgerHeadingCell } from '@/components/ui/ledger-header';
import { LedgerFigure, AssetIdentity, AssetValue, LedgerAmount, LedgerSwapPair, LedgerTimestamp, MetricLabel } from '@/components/ui/asset-ledger';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { SupportingText, transactionValueType } from '@/components/ui/typography';
import { TransactionStatusMark } from './transaction-status-mark';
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

/** The same inset drives both card padding and the space available to its rows. */
export function myPoolsCardPadding(width: number) {
  if (width < 320) return { pixels: 14, className: 'px-[14px]' };
  if (width < MY_POOLS_TABLE_WIDTH) return { pixels: 22, className: 'px-[22px]' };
  return { pixels: 32, className: 'px-[32px]' };
}

export const myPoolsCardInset = (width: number) => myPoolsCardPadding(width).className;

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
  if (!live) return <Text testID="balance-metric-value" className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary"><FigureText text={loading ? '…' : '—'} /></Text>;
  return <View className="rounded-control border border-accent bg-accent-soft px-[8px] py-[2px]">
    <Text testID="balance-metric-value" className="font-pp-sans-medium text-[13px] leading-[18px] text-accent">
      <FigureText text={`${formatApyPercent(live.netApyPercent)}%`} />
    </Text>
  </View>;
}

const BALANCE_COLUMN_LABELS = { identity: 'Asset', yield: 'APY', earned: 'Yield earned', amount: 'Balance' } as const;

function BalanceColumnLabel({ column }: { column: keyof typeof BALANCE_COLUMN_LABELS }) {
  return <MetricLabel dense>{BALANCE_COLUMN_LABELS[column]}</MetricLabel>;
}

/** The holdings table: one bordered box, a header bar and divided rows. */
export function MyPoolsBalanceTable({ header, children }: { header: boolean; children: React.ReactNode }) {
  return <View testID="balance-table" className="overflow-hidden rounded-inner border border-border">
    {header && <View testID="balance-column-headings" className={`${BALANCE_COLUMNS.row} items-center border-b border-border bg-background-secondary px-[16px] py-[10px]`}>
      {(['identity', 'yield', 'earned', 'amount'] as const).map(column => <View key={column} className={BALANCE_COLUMNS[column]}>
        <Text className="font-pp-sans-medium text-[11px] leading-[16px] tracking-[0.6px] text-text-muted">{BALANCE_COLUMN_LABELS[column].toUpperCase()}</Text>
      </View>)}
    </View>}
    {children}
  </View>;
}

/** Yield earned on a row: the coin figure in the accent, its dollars under it. */
function EarnedValue({ earned }: { earned?: { quantity: string; value: string } }) {
  if (!earned) return <Text className="font-pp-sans text-[13px] leading-[18px] text-text-muted">No yield</Text>;
  return <View className="items-end gap-[2px]">
    <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-accent"><FigureText loadingWidth={56} text={cardAmount(earned.quantity)} /></Text>
    <Text className="font-pp-sans text-[12px] leading-[16px] text-text-secondary"><FigureText loadingWidth={40} text={cardAmount(earned.value)} /></Text>
  </View>;
}

export function MyPoolsBalanceRow({ symbol, name, chainId, chain, amount, usd, apy, earned, stackMetrics = false, onPress, testID }: {
  symbol: string; name: string; chainId: number; chain: string; amount: string; usd: string;
  apy: React.ReactNode; earned?: { quantity: string; value: string }; stackMetrics?: boolean; onPress: () => void; testID: string;
}) {
  const earnedValue = <EarnedValue earned={earned} />;
  return <View testID="balance-ledger-row" className="relative gap-[8px] border-t border-border px-[16px] py-[12px] first:border-t-0">
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`View ${name} pool`} testID={testID}
        className="interaction-surface absolute inset-0" />
    <View pointerEvents="none" className={`${BALANCE_COLUMNS.row} items-center`}>
      <View className={stackMetrics ? 'min-w-0 flex-1' : BALANCE_COLUMNS.identity}>
        <AssetIdentity dense symbol={symbol} name={name} chain={chain} chainId={chainId} />
      </View>
      {!stackMetrics && <>
        <View testID="balance-yield-column" className={BALANCE_COLUMNS.yield}>{apy ?? <Text className="font-pp-sans text-[14px] leading-[20px] text-text-muted">—</Text>}</View>
        <View testID="balance-earned-column" className={BALANCE_COLUMNS.earned}>{earnedValue}</View>
      </>}
      <View testID="balance-amount-column" className={stackMetrics ? 'max-w-[50%] min-w-0' : BALANCE_COLUMNS.amount}>
        <AssetValue dense value={cardAmount(usd)} quantity={cardAmount(amount)} />
      </View>
    </View>
    {stackMetrics && (apy || earned) && <View pointerEvents="box-none" testID="balance-mobile-metrics" className="flex-row flex-wrap items-center justify-between gap-x-[16px] gap-y-[8px]">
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

const ALLOCATION_HUES: Record<string, string> = { ETH: 'bg-hue-eth', WETH: 'bg-hue-eth', USDC: 'bg-hue-usdc', USDT: 'bg-hue-usdt', DAI: 'bg-hue-dai' };
const ALLOCATION_FALLBACK = ['bg-warning', 'bg-success', 'bg-accent', 'bg-text-muted'];

/** How the balance splits across assets, by dollar value. */
export function MyPoolsAllocation({ parts, hideSmall, onToggleSmall, canHideSmall }: {
  parts: { key: string; label: string; symbol: string; usd: number }[];
  hideSmall: boolean; onToggleSmall: () => void; canHideSmall: boolean;
}) {
  const total = parts.reduce((sum, part) => sum + part.usd, 0);
  if (!(total > 0) || parts.length < 2) return null;
  let fallback = 0;
  const hued = parts.filter(part => part.usd > 0).map(part => ({ ...part, hue: ALLOCATION_HUES[part.symbol.toUpperCase()] ?? ALLOCATION_FALLBACK[fallback++ % ALLOCATION_FALLBACK.length], share: part.usd / total }));
  const percent = (share: number) => share >= 0.001 ? `${(share * 100).toFixed(1)}%` : '<0.1%';
  return <View testID="balance-allocation" className="gap-[8px]">
    <View className="h-[6px] flex-row gap-[2px] overflow-hidden rounded-pill">
      {hued.map(part => <View key={part.key} className={`h-full ${part.hue}`} style={/* nw-keep(measured-or-inset): segment width is the asset's share of the balance. */ { flexGrow: Math.max(part.share, 0.004), flexBasis: 0 }} />)}
    </View>
    <View className="flex-row flex-wrap items-center gap-x-[14px] gap-y-[4px]">
      {hued.map(part => <View key={part.key} className="flex-row items-center gap-[6px]">
        <View className={`h-[8px] w-[8px] rounded-pill ${part.hue}`} />
        <Text className="font-pp-sans text-[12px] leading-[16px] text-text-secondary">{part.label} {percent(part.share)}</Text>
      </View>)}
      {canHideSmall && <Pressable accessibilityRole="button" onPress={onToggleSmall} className="ml-auto">
        <Text className="font-pp-sans text-[12px] leading-[16px] text-text-secondary underline">{hideSmall ? 'Show all' : 'Hide <$10'}</Text>
      </Pressable>}
    </View>
  </View>;
}

export function MyPoolsTransactionRow({ width, date, time, title, route, status, network, amount, pair, detailsLabel, details, detailsAddress, menu, onOpen }: {
  width: number; date: string; time: string; title: string; route: string; network: string; status: LedgerStatus | null;
  amount: React.ReactNode; pair: boolean; detailsLabel: string; details: string; detailsAddress?: string; menu: React.ReactNode; onOpen: () => void;
}) {
  const summary = width < MY_POOLS_SUMMARY_WIDTH;
  const columns = myPoolsLedgerColumns(width);
  const DesktopContent = Platform.OS === 'web' ? View : Pressable;
  const dateTime = [date, time].filter(Boolean).join(' ') || 'Time unavailable';
  const accessibleRowName = date && time ? `${title} on ${date} at ${time}` : `${title}, ${dateTime}`;
  const phone = useCompactPhoneLayout();
  const separateAmount = width < 264 || (!phone && pair && myPoolsSwapNeedsOwnLine(width));
  const summaryTracks = phone ? 'gap-[6px]' : width < 320 ? 'gap-[4px] pr-[4px]' : 'gap-[8px] pr-[6px]';
  const type = <View pointerEvents={summary ? "box-none" : undefined} className={`min-w-0 flex-row items-center ${summary ? '-ml-[6px] gap-[16px] max-[540px]:ml-0 max-[540px]:gap-[10px]' : ''}`} style={/* nw-keep(measured-or-inset): the desktop type starts at the matching header slot. */ summary ? undefined : { gap: columns.network ? columns.gap : columns.status + columns.gap - 20 }}>
    {columns.network > 0 ? <View style={{ width: columns.status }} className="flex-row items-center gap-[6px]">
      <TransactionStatusMark status={status} />
      {status && <View className="min-w-0 shrink"><SupportingText>{status.label}</SupportingText></View>}
    </View> : <TransactionStatusMark status={status} />}
    <View pointerEvents="none" testID="transaction-identity" className="min-w-0 flex-1 gap-[3px]">
      <Text numberOfLines={summary ? undefined : 1} className={transactionValueType}>{title}</Text>
      {!!route && <Text numberOfLines={summary ? 2 : 1} className="font-pp-sans text-[12px] leading-[18px] text-text-secondary">{route}</Text>}
      {summary && <Text testID="transaction-date-time" className="-mr-[12px] font-pp-sans text-[12px] leading-[16px] text-text-secondary">{dateTime}</Text>}
    </View>
  </View>;
  const detail = <View className="min-w-0 gap-[3px]">
    <SupportingText muted testID="transaction-detail-label">{detailsLabel}</SupportingText>
    <View className="min-w-0 flex-row items-center gap-[4px]">
      <SupportingText className="min-w-0 shrink" numberOfLines={detailsAddress ? 1 : undefined} testID="transaction-detail-value"><LedgerFigure text={details} /></SupportingText>
      {detailsAddress && <CopyIconButton value={detailsAddress} size={12} leading="" />}
    </View>
  </View>;
  const amountTrack = { width: phone ? Math.max(132, Math.round(width * 0.38)) : myPoolsSummaryAmountWidth(width) };
  return <View testID="my-pools-transaction-row" className="ledger-action-row relative -mx-[12px] rounded-control px-[12px] py-[10px] gap-[8px]">
    <Pressable accessibilityRole="button" accessibilityLabel={`View details for ${accessibleRowName}`}
      onPress={onOpen} className="interaction-surface absolute inset-0 rounded-control" />
    {summary ? <>
      <View pointerEvents="box-none" className={`min-h-[44px] flex-row items-center ${summaryTracks}`}>
        <View pointerEvents="box-none" className="flex-1 min-w-0">{type}</View>
        {!separateAmount && <View pointerEvents="none" style={/* nw-keep(measured-or-inset): Size the amount track from the available ledger width. */ amountTrack} className={phone && pair ? 'min-w-0 shrink self-start flex-row' : 'min-w-0 shrink flex-row items-center'}>{amount}</View>}
        <View className={`w-[28px] items-center max-[540px]:ml-0 ${width < 320 ? 'ml-[8px]' : 'ml-[12px]'}`}>{menu}</View>
      </View>
      {separateAmount && <View pointerEvents="none" className="min-w-0 max-[540px]:pl-[30px]">{amount}</View>}
    </> : <DesktopContent accessible={false} onPress={Platform.OS === 'web' ? undefined : onOpen} className="flex-row items-center" style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { gap: columns.gap }}>
      <View style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { width: columns.time }} className="gap-[3px]"><LedgerTimestamp date={date || 'Time unavailable'} time={time} testID="transaction" /></View>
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
  return <TransactionHeader width={width} labels={visibleGroups.map(column => column.label)} open={open}
    renderLabel={(_, index, iconOnly) => {
      const column = visibleGroups[index];
      return <LedgerColumnFilter column={column} open={open === column.label} onOpen={onOpen}
        compactTrigger={!summary} iconOnly={iconOnly} alignEnd={column.label === 'Details'} width={width} search={search} onSearch={onSearch} />;
    }} />;
}

export function EmptyTransactionHeader({ width, outset = false }: { width: number; outset?: boolean }) {
  const labels = width < MY_POOLS_SUMMARY_WIDTH ? ['Transaction', 'Amount']
    : ['Time', 'Status', 'Transaction', 'Amount', ...(myPoolsLedgerColumns(width).network ? ['Network'] : []), 'Details'];
  return <TransactionHeader width={width} labels={labels} outset={outset} renderLabel={(label, _, iconOnly) =>
    <View className="min-h-[28px] justify-center"><LedgerColumnLabel label={label} iconOnly={iconOnly} /></View>} />;
}

function TransactionHeader({ width, labels, open, outset = false, renderLabel }: {
  width: number; labels: string[]; open?: string | null; outset?: boolean; renderLabel: (label: string, index: number, iconOnly: boolean) => React.ReactNode;
}) {
  const summary = width < MY_POOLS_SUMMARY_WIDTH;
  const columns = myPoolsLedgerColumns(width);
  return <LedgerHeader testID={open === undefined ? 'transaction-headings' : 'my-pools-filters'} className={`${!summary || outset ? '-mx-[12px]' : ''} ${summary && open === undefined ? 'justify-between' : ''}`}
    style={/* nw-keep(measured-or-inset): align the heading strip with the transaction row tracks. */ { columnGap: summary ? 24 : columns.gap, rowGap: 4 }}>
    {labels.map((label, index) => <View key={label}
      style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ summary ? { flexShrink: 0 } : label === 'Time' ? { width: columns.time } : label === 'Status' ? { width: columns.status } : label === 'Transaction' ? { width: columns.transaction - columns.status - columns.gap } : label === 'Network' ? { width: columns.network } : label === 'Details' ? { width: columns.details + columns.actions + columns.gap } : { flex: 1 }}
      className={`relative overflow-visible ${open === label ? 'z-[99999]' : 'z-[1]'}`}>
      {renderLabel(label, index, label === 'Status' && !columns.network)}
    </View>)}
  </LedgerHeader>;
}

type LedgerLeg = { walletTokenAddress?: string; asset: string; chainId: number; amount: string; usd: string };

export function MyPoolsSwapAmounts({ from, to, width }: { from: LedgerLeg; to: LedgerLeg; width: number }) {
  const columns = myPoolsLedgerColumns(width);
  const summary = width < MY_POOLS_SUMMARY_WIDTH;
  const cellWidth = summary ? myPoolsSummaryAmountWidth(width) : width - columns.time - columns.transaction - columns.details - columns.network - columns.actions - columns.gap * (columns.network ? 5 : 4);
  const compact = summary || cellWidth < 328;
  const phone = useCompactPhoneLayout();
  const leg = (value: LedgerLeg) => {
    const mark = <TokenNetworkIcon symbol={value.asset} chainId={value.chainId} size={phone ? 18 : compact ? 18 : 32} />;
    const icon = summary ? mark : <PoolAssetLink asset={value.asset} chainId={value.chainId} walletTokenAddress={value.walletTokenAddress}>{mark}</PoolAssetLink>;
    return <LedgerAmount swapLeg={phone} summaryColumn={phone} intrinsic compact={compact} icon={icon} amount={value.amount} usd={value.usd} />;
  };
  if (phone) return <View className="w-full gap-[4px]">
    <View testID="swap-input" accessibilityLabel={`Swap input: ${from.amount}`}>{leg(from)}</View>
    <View testID="swap-output" accessibilityLabel={`Swap output: ${to.amount}`}>{leg(to)}</View>
  </View>;
  return <View className={summary ? 'w-full max-w-[244px] max-[540px]:max-w-full' : compact ? 'w-full max-w-[256px]' : 'w-full max-w-[360px]'}><LedgerSwapPair compact={compact} from={leg(from)} to={leg(to)} /></View>;
}
