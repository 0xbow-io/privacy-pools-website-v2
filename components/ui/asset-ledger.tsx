import { Children, type ReactNode } from 'react';
import { cardAmount } from '@/services/my-pools-display';
import { splitLoadingFigures } from '@/services/token-format';
import { Text, View } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { AppIcon } from './app-icon';
import { TokenNetworkIcon } from './token-network-icon';
import { SupportingText, transactionValueType } from './typography';
import { FigureText } from './share-figure';
import { Skeleton } from './skeleton';
import { InfoHint } from './info-hint';

// Phone ledgers use one scale for both sides of the row.
export const ledgerValueType = 'text-[16px] leading-[22px] min-[640px]:text-[18px] min-[640px]:leading-[24px]';
const ledgerDetailType = 'text-[13px] leading-[18px] min-[640px]:text-[14px] min-[640px]:leading-[20px]';

/** A missing table value has one visual treatment across personal and public ledgers. */
export function LedgerPlaceholder() {
  return <SupportingText muted accessibilityLabel="No value">—</SupportingText>;
}

export function LedgerFigure(props: Parameters<typeof FigureText>[0]) {
  return props.text === '—' || props.text === 'Unavailable' ? <LedgerPlaceholder /> : <FigureText {...props} />;
}

/** Asset identity is always name over network. Yield and quantities are separate data. */
export function AssetIdentity({ symbol, name, chain, chainId, dense = false, inline = false, icon }: { icon?: ReactNode; symbol: string; name: string; chain: string; chainId: number; dense?: boolean; inline?: boolean }) {
  return <View testID="asset-identity" className={`min-w-0 flex-row items-center gap-[8px] min-[640px]:gap-[12px] ${inline ? 'shrink' : 'flex-1'}`}>
    {icon ?? <TokenNetworkIcon symbol={symbol} chainId={chainId} />}
    <View className={`min-w-0 gap-[2px] ${inline ? 'shrink' : 'flex-1'}`}>
      <Text className={`font-pp-sans-medium ${dense ? 'text-[16px] leading-[22px]' : ledgerValueType} text-text`}>{name}</Text>
      <Text className={`font-pp-sans ${dense ? 'text-[13px] leading-[18px]' : ledgerDetailType} text-text-secondary`}>{chain}</Text>
    </View>
  </View>;
}

/** Ledger rows share two equal asset columns. Reserve the end of the first column for the arrow. */
export function LedgerSwapPair({ from, to, stacked = false, compact = false, captioned = false, aligned = false }: {
  from: ReactNode; to: ReactNode; stacked?: boolean; compact?: boolean; captioned?: boolean; aligned?: boolean;
}) {
  const { colorScheme } = useTheme();
  const arrow = <View accessible={false} aria-hidden testID="swap-arrow" className={`shrink-0 self-center ${captioned && !stacked ? 'mt-[22px]' : ''}`}>
    {/* nw-keep(data-color): the shared ledger arrow uses the secondary text token. */}
    <AppIcon name={stacked ? 'arrow-down' : 'arrow-right'} size={captioned ? 24 : compact && stacked ? 18 : 16} color={Colors[colorScheme].textSecondary} />
  </View>;
  const input = <View testID="swap-input" className="min-w-0 max-w-full shrink">{from}</View>;
  if (captioned && stacked) {
    return <View className="min-w-0 gap-[8px]">
      {input}
      <View className="w-[48px] items-center">{arrow}</View>
      <View testID="swap-output" className="min-w-0">{to}</View>
    </View>;
  }
  if (stacked && compact) {
    return <View className="min-w-0 max-w-full shrink flex-row items-center gap-[4px]">
      {arrow}
      <View className="min-w-0 shrink items-start gap-[2px]">
        {input}
        <View testID="swap-output" className="min-w-0 max-w-full shrink">{to}</View>
      </View>
    </View>;
  }
  if (captioned && !stacked) {
    return <View className="w-full min-w-0 flex-row items-center justify-between gap-[12px]">
      {input}
      {arrow}
      <View testID="swap-output" className="min-w-0 shrink">{to}</View>
    </View>;
  }
  if (aligned && compact && !stacked) {
    return <View className="w-full min-w-0 flex-row items-center gap-[12px]">
      <View testID="swap-input" className="min-w-0 flex-1">{from}</View>
      {arrow}
      <View testID="swap-output" className="min-w-0 flex-1">{to}</View>
    </View>;
  }
  if (aligned && !stacked) {
    return <View className="w-full min-w-0 flex-row items-center">
      <View className="min-w-0 flex-1 flex-row items-center">
        <View testID="swap-input" className="min-w-0 flex-1">{from}</View>
        <View className="w-[32px] shrink-0 items-center justify-center pr-[12px]">{arrow}</View>
      </View>
      <View testID="swap-output" className="min-w-0 flex-1">{to}</View>
    </View>;
  }
  const layout = stacked
    ? `${aligned ? 'items-start' : 'items-center'} ${compact ? '' : 'self-start gap-[4px]'}`
    : compact ? 'flex-row items-center gap-[8px]' : 'flex-row items-center gap-[12px]';
  return <View className={`min-w-0 max-w-full shrink ${layout}`}>
    {input}
    {arrow}
    <View testID="swap-output" className="min-w-0 max-w-full shrink">{to}</View>
  </View>;
}

export function CompactLedgerQuantity({ amount, numberOfLines }: { amount: string; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} className="shrink font-pp-sans text-[13px] leading-[17px] text-text"><LedgerFigure text={cardAmount(amount)} /></Text>;
}

/** Both figures are token quantities. Direction comes from the arrow and reading order. */
export function CompactSwapAmounts({ from, to, numberOfLines }: { from: string; to: string; numberOfLines?: number }) {
  return <LedgerSwapPair aligned stacked compact
    from={<CompactLedgerQuantity amount={from} numberOfLines={numberOfLines} />}
    to={<CompactLedgerQuantity amount={to} numberOfLines={numberOfLines} />} />;
}

/** Compact ledger cells shared by transaction and payment request rows. */
export function LedgerTimestamp({ date, time, testID }: { date: string; time: string; testID?: string }) {
  return <View className="gap-[3px]">
    <SupportingText testID={testID && `${testID}-date`}>{date}</SupportingText>
    <SupportingText muted testID={testID && `${testID}-time`}>{time}</SupportingText>
  </View>;
}

export function LedgerAmount({ icon, amount, usd, hint, intrinsic = false, compact = false, swapLeg = false, summaryColumn = false }: { swapLeg?: boolean; summaryColumn?: boolean; compact?: boolean; icon?: ReactNode; amount: string; usd: string; hint?: ReactNode; intrinsic?: boolean }) {
  return <View className={`min-w-0 flex-row items-center ${compact ? 'gap-[4px]' : 'gap-[8px]'} ${summaryColumn ? 'max-[540px]:gap-[7px] max-[540px]:w-full' : ''} ${intrinsic ? 'shrink' : 'flex-1'}`}>
    {icon && <View className={swapLeg ? "w-[24px] shrink-0 self-start" : summaryColumn ? "shrink-0 min-[541px]:px-[2px] max-[540px]:self-start" : "shrink-0"}>{icon}</View>}
    <View className={`min-w-0 ${swapLeg ? 'gap-0' : 'gap-[3px]'} ${summaryColumn ? 'max-[540px]:grow max-[540px]:items-start' : ''} ${intrinsic ? 'shrink' : 'flex-1'}`}>
      <View className="flex-row items-center gap-[4px]">
        <Text className={swapLeg ? 'shrink font-pp-sans-medium text-[13px] leading-[16px] text-text' : `shrink ${transactionValueType}`}><LedgerFigure text={amount} /></Text>
        {hint}
      </View>
      <SupportingText size="small" className={swapLeg ? 'text-[11px] leading-[13px]' : summaryColumn ? 'min-[375px]:max-[540px]:text-[13px]' : ''}><LedgerFigure text={splitLoadingFigures(amount).length > 1 ? '…' : usd} /></SupportingText>
    </View>
  </View>;
}

/** Token quantity leads everywhere; its USD equivalent is supporting information. */
export function AssetValue({ value, quantity, hint, loadingLabel, dense = false, compactPhone = false, align = 'right' }: { value: string; quantity?: string; hint?: ReactNode; loadingLabel?: string; dense?: boolean; compactPhone?: boolean | 'secondary'; align?: 'left' | 'right' }) {
  const quantityLoading = splitLoadingFigures(quantity ?? '').length > 1;
  const grouped = Boolean(loadingLabel && quantityLoading);
  const content = <View aria-hidden={grouped || undefined} importantForAccessibility={grouped ? 'no-hide-descendants' : 'auto'} testID="asset-value" className={`min-w-0 shrink gap-[2px] ${align === 'right' ? 'items-end' : 'items-start'}`}>
    <View className="max-w-full flex-row items-center gap-[4px]">
      <Text testID="asset-quantity" className={`shrink font-pp-sans-medium ${compactPhone === 'secondary' ? 'text-[14px] leading-[20px]' : compactPhone ? 'text-[14px] leading-[20px] min-[375px]:text-[16px]' : dense ? 'text-[16px] leading-[22px]' : ledgerValueType} text-text ${align === 'right' ? 'text-right' : 'text-left'}`}><LedgerFigure text={quantity ?? value} /></Text>{hint}
    </View>
    {quantity && (quantityLoading || value !== '—') && <Text testID="asset-usd" className={`font-pp-sans ${dense ? 'text-[13px] leading-[18px]' : ledgerDetailType} text-text-secondary ${align === 'right' ? 'text-right' : 'text-left'}`}><LedgerFigure loadingWidth={48} text={quantityLoading ? '…' : value} /></Text>}
  </View>;
  return grouped ? <View accessible accessibilityRole="progressbar" accessibilityLabel={loadingLabel}>{content}</View> : content;
}

/** Metric headings keep the same readable type and optional independent hint. */
export function MetricLabel({ children, hint, hintLabel, testID, sectionHeading = false, dense = false }: { children: string; hint?: string; hintLabel?: string; testID?: string; sectionHeading?: boolean; dense?: boolean }) {
  const text = <Text className={`${sectionHeading ? 'font-pp-sans-medium text-[14px]' : dense ? 'font-pp-sans text-[13px] min-[640px]:text-[14px]' : 'font-pp-sans text-[13px] min-[640px]:text-[15px]'} leading-[20px] text-text-secondary`}>{children}</Text>;
  if (!hint) return text;
  return <View className="flex-row items-center gap-[6px]">
    {text}
    <InfoHint hint={hint} accessibilityLabel={hintLabel ?? `About ${children.toLowerCase()}`} testID={testID} />
  </View>;
}

/** Shared tracks keep the same column starts even when the last row is incomplete. */
const compactTracks = {
  equal: ['flex-1', 'flex-1', 'flex-1'],
  balance: ['flex-1', 'w-[80px] min-[541px]:w-[70px]', 'flex-1 min-[390px]:min-w-[110px]'],
  pool: ['flex-[1.16]', 'flex-[1.16]', 'flex-[0.68]'],
} as const;

export function CompactMetricGrid({ children, columns = 2, tight = false, tracks = 'equal' }: { children: ReactNode; columns?: 2 | 3; tight?: boolean; tracks?: keyof typeof compactTracks }) {
  const metrics = Children.toArray(children);
  return <View testID="compact-metric-grid" className="w-full gap-[12px] min-[640px]:gap-[20px]">
    {metrics.map((_, index) => index % columns === 0 && <View key={index} className={`flex-row items-start ${tight ? 'gap-[6px]' : 'gap-[12px]'}`}>
      {Array.from({ length: columns }, (_, column) => <View key={column} className={`min-w-0 ${compactTracks[tracks][column]}`}>
        {metrics[index + column]}
      </View>)}
    </View>)}
  </View>;
}

/** Group each label with its value more tightly on phone and tablet screens. */
export const metricStackGap = 'gap-[2px] min-[640px]:gap-[4px] min-[1024px]:gap-[6px]';

export function MetricStack({ label, hint, twoLineLabel = false, align = 'start', testID, children }: { label: string; hint?: string; twoLineLabel?: boolean; align?: 'start' | 'end'; testID?: string; children: ReactNode }) {
  return <View testID={testID} className={`min-w-0 ${metricStackGap} ${align === 'end' ? 'items-end' : ''}`}>
    {Boolean(label) && (twoLineLabel ? <View className="min-h-[40px]"><MetricLabel hint={hint}>{label}</MetricLabel></View> : <MetricLabel hint={hint}>{label}</MetricLabel>)}
    {children}
  </View>;
}

function MetricPlaceholder({ label, prominent, compact }: { label: string; prominent: boolean; compact: boolean }) {
  const height = prominent ? 'h-[38px] min-[640px]:h-[48px]' : compact
    ? 'h-[22px] min-[640px]:h-[24px]' : 'h-[28px] min-[640px]:h-[34px]';
  return <Skeleton width={120} className={`max-w-full ${height}`} accessibilityLabel={label ? `${label} loading` : 'Loading value'} />;
}

/** Shared financial hierarchy; callers own meaning, formatting and loading truth. */
export function FinancialMetric({ label, value, emptyValue = 'Unavailable', detail, reserveDetail = false, loading = false, detailLoading = loading || splitLoadingFigures(value ?? '').length > 1, prominent = false, compact = false, denseValue = false, compactStatus = false, twoLineLabel = false, align = 'start', hint, valueHint, testID }: {
  label: string; value: string | null; emptyValue?: string; detail?: ReactNode; reserveDetail?: boolean; loading?: boolean; detailLoading?: boolean; prominent?: boolean; compact?: boolean; denseValue?: boolean; compactStatus?: boolean; twoLineLabel?: boolean; align?: 'start' | 'end'; hint?: string; valueHint?: ReactNode; testID?: string;
}) {
  const missing = value == null || value === '—';
  const displayValue = missing ? emptyValue : value;
  const regularValueType = displayValue === 'Unavailable'
    ? 'text-[16px] leading-[28px] min-[640px]:leading-[34px]'
    : 'text-[22px] leading-[28px] min-[640px]:text-[26px] min-[640px]:leading-[34px]';
  const figure = loading ? <MetricPlaceholder label={label} prominent={prominent} compact={compact} />
    : missing && emptyValue === '—' ? <LedgerPlaceholder /> : <Text className={`${prominent ? 'text-[32px] leading-[38px] min-[640px]:text-[40px] min-[640px]:leading-[48px]' : compactStatus && displayValue === 'Unavailable' ? 'text-[14px] leading-[22px]' : denseValue ? 'text-[15px] leading-[21px]' : compact ? ledgerValueType : regularValueType} shrink ${prominent ? 'font-pp-sans-semi-bold' : 'font-pp-sans-medium'} text-text ${align === 'end' ? 'text-right' : ''}`}>{missing ? emptyValue : <FigureText text={displayValue} />}</Text>;
  const valueLine = valueHint && !loading ? <View className={`flex-row flex-wrap items-center gap-[6px] ${align === 'end' ? 'justify-end' : ''}`}>
    {figure}{valueHint}
  </View> : figure;
  const showDetail = Boolean(detail) && (detailLoading || detail !== '—');
  return <MetricStack twoLineLabel={twoLineLabel} testID={testID} label={label} hint={hint} align={align}>
    {showDetail || reserveDetail ? <View className={`min-w-0 gap-[2px] ${align === 'end' ? 'items-end' : ''}`}>
      {valueLine}
      <Text aria-hidden={!showDetail || undefined} className={`font-pp-sans ${prominent ? 'text-[16px] leading-[22px] min-[640px]:text-[20px] min-[640px]:leading-[28px]' : compact ? ledgerDetailType : ledgerValueType} text-text-secondary ${align === 'end' ? 'text-right' : ''}`}>{!showDetail ? ' ' : detailLoading ? <LedgerFigure text="…" /> : typeof detail === 'string' ? <LedgerFigure text={detail} /> : detail}</Text>
    </View> : valueLine}
  </MetricStack>;
}
