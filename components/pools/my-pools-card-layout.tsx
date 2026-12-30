import { useCompactPhoneLayout } from '@/hooks/use-window-layout';
import { LedgerColumnFilter, LedgerColumnLabel } from '@/components/ui/ledger-column-filter';
import type { FilterColumn } from '@/services/ledger-filters';
import { Pill } from '@/components/ui/pill';
import { LedgerHeader, LedgerHeadingCell } from '@/components/ui/ledger-header';
import { LedgerPlaceholder, LedgerFigure, AssetIdentity, AssetValue, LedgerAmount, LedgerSwapPair, LedgerTimestamp, MetricLabel } from '@/components/ui/asset-ledger';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { SupportingText, transactionValueType } from '@/components/ui/typography';
import { TransactionStatusMark } from './transaction-status-mark';
import React, { useState } from 'react';
import { PoolAssetLink } from './pool-asset-link';
import { Platform, View, Text, Pressable } from 'react-native';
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

export function BalanceHeaderActions({ children }: { children: React.ReactNode }) {
  return <View className="ml-auto max-w-full flex-row flex-wrap items-center justify-end gap-[8px] self-start mt-[6px] -mb-[6px] max-[540px]:my-0 min-[541px]:-mb-[12px]">{children}</View>;
}

export function BalanceYieldPill({ label }: { label: string }) {
  const phone = useCompactPhoneLayout();
  return <Pill testID="summary-yield" tone="chart-yield" compact={phone} label={phone ? label.replace(/ yield earned$/, ' yield') : label} />;
}

export function PrivateBalanceTotal({ children }: { children: string | null }) {
  return <Text testID="private-balance-total" numberOfLines={1} className="font-pp-sans-semi-bold text-[30px] leading-[38px] min-[640px]:text-[36px] min-[640px]:leading-[44px] tracking-[-1px] text-text">{children}</Text>;
}

export const BALANCE_LEDGER_MIN_WIDTH = 480;
const BALANCE_COLUMNS = {
  identity: 'min-w-[118px] flex-[1.25]',
  yield: 'min-w-[48px] flex-[0.65] items-end',
  earned: 'min-w-[96px] flex-1 items-end',
  amount: 'min-w-[108px] flex-[1.15] items-end',
  row: 'flex-row items-start gap-[12px]',
} as const;

export const balanceApyType = 'font-pp-sans-medium text-[16px] leading-[22px] max-[540px]:text-[14px] max-[540px]:leading-[20px]';

export function MyPoolsAssetYield({ chainId, tokenAddress }: { chainId: number; tokenAddress: string }) {
  const { yield: live, loading } = useShareYield({ chainId, tokenAddress });
  if (!loading && !live) return <LedgerPlaceholder />;
  return <Text testID="balance-metric-value" className={`${balanceApyType} ${live ? 'text-text' : 'text-text-secondary'}`}>
    <LedgerFigure text={live ? `${formatApyPercent(live.netApyPercent)}%` : loading ? '…' : ''} />
  </Text>;
}

function BalanceColumnLabel({ column }: { column: keyof typeof BALANCE_COLUMN_LABELS }) {
  return <MetricLabel dense>{BALANCE_COLUMN_LABELS[column]}</MetricLabel>;
}
const BALANCE_COLUMN_LABELS = { identity: 'Asset', yield: 'APY', earned: 'Yield earned', amount: 'Balance' } as const;

const registrationIdentity = 'min-w-[240px] flex-[1.25]';

export function MyPoolsBalanceColumns({ registrationLayout = false } = {}) {
  return <LedgerHeader testID="balance-column-headings" className="-mx-[12px] gap-[12px]">
    {(['identity', 'yield', 'earned', 'amount'] as const).map(column => <LedgerHeadingCell key={column} label={BALANCE_COLUMN_LABELS[column]}
      className={registrationLayout && column === 'identity' ? registrationIdentity : BALANCE_COLUMNS[column]} />)}
  </LedgerHeader>;
}

export function MyPoolsBalanceRow({ symbol, name, chainId, chain, amount, usd, apy, earned, stackMetrics = false, onPress, testID, identityAction, compactActionRow = false, registrationLayout = false }: {
  symbol: string; name: string; chainId: number; chain: string; amount: string; usd: string;
  compactActionRow?: boolean; registrationLayout?: boolean; identityAction?: React.ReactNode; apy: React.ReactNode; earned?: { quantity: string; value: string }; stackMetrics?: boolean; onPress: () => void; testID: string;
}) {
  const phone = useCompactPhoneLayout();
  const phoneMetrics = phone && !identityAction;
  const assetLink = Platform.OS === 'web' ? <View className="-m-[2px]"><PoolAssetLink asset={symbol} chainId={chainId} /></View> : undefined;
  const earnedValue = earned ? <AssetValue dense compactPhone={phone ? 'secondary' : false} align={phoneMetrics ? 'left' : 'right'} loadingLabel="Loading yield earned" quantity={earned.quantity} value={earned.value} /> : null;
  const mobileAction = stackMetrics && compactActionRow && !!identityAction;
  const balanceValue = <AssetValue dense compactPhone={phoneMetrics} align={phoneMetrics ? 'left' : 'right'} value={cardAmount(usd)} quantity={cardAmount(amount)} />;
  return <View testID="balance-ledger-row" className="ledger-action-row relative -mx-[12px] gap-[8px] rounded-control px-[12px] py-[10px]">
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`View ${name} pool`} testID={testID}
        className="interaction-surface absolute inset-0 rounded-control" />
    <View pointerEvents={identityAction ? "box-none" : "none"} className={BALANCE_COLUMNS.row}>
      <View pointerEvents="box-none" className={stackMetrics ? 'min-w-0 flex-1' : registrationLayout ? registrationIdentity : BALANCE_COLUMNS.identity}>
        {identityAction ? <View pointerEvents="box-none" className="flex-row items-center gap-[16px]">
          <View pointerEvents="none"><AssetIdentity icon={assetLink} inline dense symbol={symbol} name={name} chain={chain} chainId={chainId} /></View>
          {identityAction}
        </View> : <AssetIdentity icon={assetLink} dense symbol={symbol} name={name} chain={chain} chainId={chainId} />}
      </View>
      {!phoneMetrics && !stackMetrics && <>
        <View testID="balance-yield-column" className={BALANCE_COLUMNS.yield}>{apy ?? <LedgerPlaceholder />}</View>
        <View testID="balance-earned-column" className={BALANCE_COLUMNS.earned}>{earnedValue ?? <LedgerPlaceholder />}</View>
      </>}
      {!phoneMetrics && !mobileAction && <View testID="balance-amount-column" className={stackMetrics ? 'max-w-[50%] min-w-0' : BALANCE_COLUMNS.amount}>
        {balanceValue}
      </View>}
    </View>
    {phoneMetrics && <View pointerEvents="none" testID="balance-mobile-metrics" className="flex-row items-start gap-[6px]">
      <View testID="balance-amount-column" className="min-w-0 flex-1 gap-[2px]"><BalanceColumnLabel column="amount" />{balanceValue}</View>
      <View className="min-w-0 flex-1 gap-[2px]"><BalanceColumnLabel column="earned" />{earnedValue ?? <LedgerPlaceholder />}</View>
      <View className="min-w-[40px] items-start gap-[2px]"><BalanceColumnLabel column="yield" />{apy ?? <LedgerPlaceholder />}</View>
    </View>}
    {mobileAction && <View pointerEvents="none" className="flex-row items-start justify-between gap-[6px]">
      {!!apy && <View><BalanceColumnLabel column="yield" />{apy}</View>}
      {!!earned && <View className="min-w-0 shrink items-end"><BalanceColumnLabel column="earned" />{earnedValue}</View>}
      <View testID="balance-amount-column" className="items-end"><BalanceColumnLabel column="amount" />{balanceValue}</View>
    </View>}
    {!phoneMetrics && stackMetrics && !mobileAction && (apy || earned) && <View pointerEvents="box-none" testID="balance-mobile-metrics" className="flex-row flex-wrap items-start justify-between gap-x-[16px] gap-y-[8px]">
      {earned && <View className="min-w-0 flex-row items-start gap-[8px] max-[540px]:flex-col max-[540px]:gap-[2px]">
        <BalanceColumnLabel column="earned" />
        {earnedValue}
      </View>}
      {apy && <View className="ml-auto flex-row items-center gap-[8px] max-[540px]:flex-col max-[540px]:items-end max-[540px]:gap-[2px]">
        <BalanceColumnLabel column="yield" />
        {apy}
      </View>}
    </View>}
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
        <View className={`w-[32px] items-center max-[540px]:ml-0 ${width < 320 ? 'ml-[8px]' : 'ml-[12px]'}`}>{menu}</View>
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
  const phone = useCompactPhoneLayout();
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
  // The table has no asset column: that filter shares the amount's heading.
  const asset = width < MY_POOLS_SUMMARY_WIDTH ? undefined : visibleGroups.find(column => column.label === 'Asset');
  const headings = visibleGroups.filter(column => column !== asset);
  const filter = (column: FilterColumn, iconOnly = false) => <LedgerColumnFilter column={column} open={open === column.label} onOpen={onOpen}
    iconOnly={iconOnly} alignEnd={column.label === 'Details'} width={width} search={search} onSearch={onSearch} />;
  // Align both rows to the same left, centre and right anchors on phones.
  if (phone) return <LedgerHeader testID="my-pools-filters" className="gap-y-[4px] max-[349px]:px-[8px]">
    {headings.map((column, index) => <View key={column.label}
      className={`relative w-1/3 flex-row overflow-visible ${index % 3 === 2 ? 'justify-end' : index % 3 === 1 ? 'justify-center' : 'justify-start'} ${open === column.label ? 'z-[99999]' : 'z-[1]'}`}>
      {filter(column)}
    </View>)}
  </LedgerHeader>;
  return <TransactionHeader width={width} labels={headings.map(column => column.label)} open={open === 'Asset' && asset ? 'Amount' : open}
    renderLabel={(label, index, iconOnly) => label === 'Amount' && asset
      ? <View className="flex-row items-center gap-[16px]">{filter(asset)}{filter(headings[index])}</View>
      : filter(headings[index], iconOnly)} />;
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
      {renderLabel(label, index, !summary && label === 'Status' && !columns.network)}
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
