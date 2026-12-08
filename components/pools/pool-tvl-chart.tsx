import { useCompactPhoneLayout } from '@/hooks/use-window-layout';
import { isTestnetChain } from '@/config/chains';
import { formatCompactTokenAmount } from '@/services/explore-pools';
import { formatUsd } from '@/services/format-fiat';
import { AppIcon } from '@/components/ui/app-icon';
import { Skeleton } from '@/components/ui/skeleton';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { View, Text } from 'react-native';
import { ChartDrawing } from '@/components/ui/chart-drawing';
import { ChartCaption, StatisticsAttribution } from '@/components/ui/attribution-link';
import Svg, { Line, Circle } from 'react-native-svg';
import { Card, CardTitle } from '@/components/ui/card';
import { ActionTabButton, SegmentedTabGroup } from '@/components/ui/action-controls';
import { SupportingText } from '@/components/ui/typography';
import { useTheme } from '@/components/theme-provider';
import { Colors, PoolChartColors } from '@/constants/theme';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { usePoolTvlHistory } from '@/hooks/use-pool-tvl-history';
import { historyPlotState, windowTvlHistory, tvlAxis, tvlPointIndex, type TvlPoint, type TvlHistory } from '@/services/pool-tvl-history';
import { displayTokenSymbol, isShareSymbol } from '@/services/share-display';
import { localizeFigures } from '@/services/number-locale';

const RANGES = [{ label: '1D', days: 1 }, { label: '1W', days: 7 }, { label: '1M', days: 30 }, { label: 'All', days: null }] as const;
const axisDateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
const hoverDateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const observationDateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const observationGap = (a: TvlPoint, b: TvlPoint) => Math.floor(b.time / 86400000) - Math.floor(a.time / 86400000) > 1;
const HEIGHT = 200, TOP = 8, BOTTOM = HEIGHT - 20;
const smallQuantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });
const largeQuantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const quantityFormat = { format: (value: number) => (value < 1 ? smallQuantity : largeQuantity).format(value) };
const axisFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 });

function chartGeometry(points: TvlPoint[], width: number, observedStart?: number) {
  const plotWidth = Math.max(1, width - 54);
  const first = points[0], last = points.at(-1);
  const maximum = points.reduce((max, point) => Math.max(max, point.value), 0);
  const axis = tvlAxis(maximum);
  const ceiling = maximum > 0 ? maximum * 1.04 : axis.ceiling;
  const ticks = axis.ticks.filter(value => value <= ceiling);
  const start = observedStart ?? first?.time;
  const x = (time: number) => start === undefined || !last || last.time <= start ? plotWidth : (time - start) / (last.time - start) * plotWidth;
  const y = (value: number) => BOTTOM - value / ceiling * (BOTTOM - TOP);
  const gap = (a: TvlPoint, b: TvlPoint) => observedStart !== undefined && observationGap(a, b);
  const bridges = points.flatMap((p, i) => i && gap(points[i - 1], p)
    ? [`M${x(points[i - 1].time)},${y(points[i - 1].value)} L${x(p.time)},${y(p.value)}`] : []).join(' ');
  const line = points.map((p, i) => !i || gap(points[i - 1], p) ? `M${x(p.time)},${y(p.value)}` : `H${x(p.time)}V${y(p.value)}`).join(' ');
  const outline = points.map((p, i) => !i ? `M${x(p.time)},${y(p.value)}` : gap(points[i - 1], p) ? `L${x(p.time)},${y(p.value)}` : `H${x(p.time)}V${y(p.value)}`).join(' ');
  const area = points.length > 1 ? `${outline} L${x(last!.time)},${BOTTOM} L${x(first!.time)},${BOTTOM} Z` : '';
  return { plotWidth, first, last, ticks, x, y, line, area, bridges };
}

/** The chart reads held public data; pointer movement only changes the inspected point. */
export function TvlHistoryChart({ history, pending, symbol = '', supported = true, title = 'Pool TVL over time', currency, observedSince, pool = false, testnet = false, testID = 'pool-tvl-chart' }: {
  history: TvlHistory | null; pending: boolean; symbol?: string; supported?: boolean; title?: string; currency?: 'USD'; observedSince?: number; pool?: boolean; testnet?: boolean; testID?: string;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const swatch = PoolChartColors[displayTokenSymbol(symbol).toUpperCase()];
  const seriesColor = swatch?.[colorScheme] ?? (symbol ? colors.textSecondary : colors.buttonAction);
  const gradient = useId().replace(/:/g, '');
  const [range, setRange] = useState(observedSince === undefined ? 2 : 3);
  const { width, ref, onLayout } = useMeasuredWidth(0);
  const [inspection, setInspection] = useState<{ points: TvlPoint[]; index: number } | null>(null);
  const frame = useRef<number | null>(null);
  const pointer = useRef(0);
  const days = RANGES[range].days;
  const start = observedSince === undefined ? undefined : Math.max(observedSince, days && history ? history.asOf - days * 86400000 : observedSince);
  const points = useMemo(() => start === undefined ? windowTvlHistory(history?.points ?? [], days)
    : (history?.points ?? []).filter(point => point.time >= start), [history, days, start]);
  // The legend describes the saved history across ranges. Keeping it stable
  // prevents wrapped captions from moving the card below when the range changes.
  const historyHasGaps = useMemo(() => observedSince !== undefined &&
    history?.points.some((point, i, series) => i > 0 && observationGap(series[i - 1], point)), [history, observedSince]);
  const geometry = useMemo(() => chartGeometry(points, width, start), [points, width, start]);
  const { first, last, plotWidth, x, y } = geometry;
  const available = supported && !history?.error && points.length > 0;
  const plotState = historyPlotState({ supported, pending, available, points, width });
  const loadingPlot = plotState === 'loading';
  const drawValues = plotState === 'ready';
  const selectedIndex = inspection?.points === points ? inspection.index : null;
  const inspectingEnd = selectedIndex === points.length - 1;
  const selected = selectedIndex === null ? last : points[Math.min(selectedIndex, points.length - 1)];
  const clearInspection = () => { if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; setInspection(null); };
  useEffect(() => { return () => { if (frame.current !== null) cancelAnimationFrame(frame.current); frame.current = null; }; }, [points]);
  const inspect = (location: number) => {
    pointer.current = location;
    if (!drawValues || frame.current !== null || !first || !last) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const left = start ?? first.time;
      const time = left + Math.max(0, Math.min(1, pointer.current / plotWidth)) * (last.time - left);
      const index = tvlPointIndex(points, time);
      if (start !== undefined && (time < first.time || (points[index + 1] && observationGap(points[index], points[index + 1]) && Math.abs(x(time) - x(points[index].time)) > 4))) {
        setInspection(null);
        return;
      }
      setInspection(previous => previous?.points === points && previous.index === index ? previous : { points, index });
    });
  };
  const phone = useCompactPhoneLayout();
  const compactHeader = width > 0 && width < 500;
  const token = displayTokenSymbol(symbol);
  const fullValue = selected && (currency === 'USD' ? formatUsd(selected.value) : `${quantityFormat.format(selected.value)} ${token}`);
  const valueLabel = compactHeader && currency !== 'USD' && selected && selected.value >= 1000
    ? formatCompactTokenAmount(selected.value, token) : fullValue;
  const longCompactValue = !phone && compactHeader && (valueLabel?.length ?? 0) > 8;
  const valueSize = longCompactValue && width < 280 ? 'text-[16px]' : longCompactValue && width < 310 ? 'text-[20px]' : 'text-[26px]';
  const showRanges = loadingPlot || (supported && !history?.error && Boolean(history?.points.length));
  const titleAboveValue = compactHeader && showRanges && (loadingPlot || available);
  const compactEmpty = compactHeader && !showRanges;
  const emptyPool = pool && plotState === 'empty';
  const value = (loadingPlot || available || (!supported && !pool)) && <View className={supported ? "min-h-[32px] justify-center" : undefined}>{!loadingPlot && available && selected ? <Text testID="pool-tvl-value" accessibilityLabel={fullValue} className={`font-pp-sans-medium leading-[32px] text-text ${valueSize}`}>{valueLabel ? localizeFigures(valueLabel) : valueLabel}</Text>
        : loadingPlot ? <Skeleton testID="tvl-value-loading" width={160} height={32} accessibilityLabel={`Loading ${title} value`} /> : supported ? null : <SupportingText>{history?.error || 'History is not available yet.'}</SupportingText>}</View>;
  const rangeControl = showRanges && <SegmentedTabGroup accessibilityLabel={`${title} time range`} className="ml-auto gap-[4px]">
      {RANGES.map((item, index) => <ActionTabButton key={item.label} selected={range === index} compact={compactHeader} narrow={compactHeader} roomy={!compactHeader} dense staticThumb onPress={() => { clearInspection(); setRange(index); }}>{item.label}</ActionTabButton>)}
    </SegmentedTabGroup>;
  return <Card testID={testID} className="gap-[12px]">
    {phone ? <View className={pool ? "gap-[2px]" : "gap-[8px]"}>
      <View className={pool ? "flex-row items-center justify-between gap-[8px]" : "flex-row items-start justify-between gap-[8px]"}>
        <View className="min-w-0 flex-1"><CardTitle>{title}</CardTitle></View>
        {rangeControl}
      </View>
      {value}
    </View> : <>
      {titleAboveValue && <CardTitle>{title}</CardTitle>}
      <View className={compactHeader ? 'flex-row items-center justify-between gap-[4px]' : 'flex-row flex-wrap items-start justify-between gap-x-[16px] gap-y-[12px]'}>
        <View className={compactHeader ? 'min-w-0 flex-1' : 'grow shrink basis-[160px] min-w-[160px] max-w-full gap-[8px]'}>
          {!titleAboveValue && <CardTitle>{title}</CardTitle>}
          {value}
        </View>
        {rangeControl}
      </View>
    </>}
    <View testID="pool-tvl-plot" className={supported && !compactEmpty && !emptyPool ? "w-full min-h-[218px]" : "w-full"} ref={ref} onLayout={onLayout}
      onPointerMove={event => inspect(event.nativeEvent.offsetX)} onPointerLeave={clearInspection}
      onTouchStart={event => inspect(event.nativeEvent.locationX)} onTouchMove={event => inspect(event.nativeEvent.locationX)} onTouchEnd={clearInspection}
      accessibilityLabel={loadingPlot ? `Loading ${title}` : !drawValues ? undefined : observedSince !== undefined ? 'Portfolio value in USD observed on this device' : available && first && last ? `On-chain TVL in ${currency ?? displayTokenSymbol(symbol)}, from ${quantityFormat.format(first.value)} to ${quantityFormat.format(last.value)}. Includes pending deposits.` : 'Pool history unavailable'}>
      {loadingPlot ? <Skeleton testID="tvl-plot-loading" width="100%" height={HEIGHT + 18} accessibilityLabel={`Loading ${title}`} /> : drawValues ? <ChartDrawing {...geometry} height={HEIGHT} top={TOP} bottom={BOTTOM} color={seriesColor} grid={colors.textSecondary} gradient={gradient} />
         : emptyPool ? <View testID="empty-pool-history" className="flex-row items-center gap-[10px] border-t border-border-light pt-[16px] pb-[4px]">
          <AppIcon name="chart-bar" size={20} color={colors.textSecondary} />
          <View className="min-w-0 flex-1 gap-[3px]">
            <Text className="font-pp-sans-semi-bold text-[14px] leading-[20px] text-text">TVL history unavailable</Text>
            <SupportingText>{supported ? 'See Statistics above for the latest pool figures.' : 'Historical TVL is unavailable for this network.'}</SupportingText>
          </View>
        </View> : supported ? <View className={compactEmpty ? "py-[12px] items-center" : "min-h-[218px] items-center justify-center"}><SupportingText>{available ? 'More history is needed to draw this range.' : history?.error || 'History is not available yet.'}</SupportingText></View> : null}
      {/* nw-keep(svg-or-canvas): only the inspection marker changes with the pointer. */}
      {drawValues && selected && <View pointerEvents="none" className="absolute inset-0"><Svg width="100%" height={HEIGHT}>
        <Line x1={x(selected.time)} x2={x(selected.time)} y1={TOP} y2={BOTTOM} stroke={seriesColor} strokeOpacity={selectedIndex === null ? 0 : 0.3} />
        <Circle cx={x(selected.time)} cy={y(selected.value)} r={4} fill={colors.cardBackground} stroke={seriesColor} strokeWidth={2} />
      </Svg></View>}
      {drawValues && geometry.ticks.map(value => <Text key={value} pointerEvents="none" testID="pool-tvl-tick" className="absolute right-0 font-pp-sans text-[12px] text-text-secondary"
        // nw-keep(measured-or-inset): labels align to chart scale coordinates.
        style={{ top: y(value) - 8 }}>{localizeFigures(axisFormat.format(value).replace('K', 'k'))}</Text>)}
      {drawValues && first && last && <View className="relative h-[18px]">
        <View style={/* nw-keep(measured-or-inset): date labels follow the measured plot width. */ { width: plotWidth }} className="flex-row justify-between">
          <SupportingText size="small" muted className={selectedIndex === null ? '' : 'opacity-0'}>{axisDateFormat.format(start ?? first.time)}</SupportingText>
          <SupportingText size="small" muted className={selectedIndex === null || inspectingEnd ? '' : 'opacity-0'}>{axisDateFormat.format(last.time)}</SupportingText>
        </View>
        {/* nw-keep(measured-or-inset): clamp the moving date within the plot at either edge. */}
        <SupportingText testID="tvl-hover-date" size="small" muted pointerEvents="none" className="absolute top-0 text-center" style={{ width: Math.min(72, plotWidth), left: selected ? Math.max(0, Math.min(plotWidth - 72, x(selected.time) - 36)) : 0 }}>{selectedIndex !== null && !inspectingEnd && selected ? hoverDateFormat.format(selected.time) : ' '}</SupportingText>
      </View>}
    </View>

    {supported && !emptyPool && !compactEmpty && !loadingPlot && !drawValues && <View aria-hidden className="min-h-[20px]" />}
    {observedSince !== undefined && loadingPlot && <View className="min-h-[20px] justify-center">
      <Skeleton width={220} height={12} accessibilityLabel="Loading portfolio observation date" />
    </View>}
    {observedSince !== undefined && drawValues && selected && <ChartCaption>
      {selected.estimated ? 'Balance estimated locally for' : 'Balance calculated locally on'} {observationDateFormat.format(selected.time)}.{historyHasGaps ? ' Dashed lines mark gaps in the history.' : ''}
    </ChartCaption>}
    {observedSince === undefined && ((drawValues && history) || loadingPlot) && <StatisticsAttribution testnet={testnet}
      date={drawValues && history ? new Date(history.asOf).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : null}
      loadingLabel="Loading chart timestamp" />}
  </Card>;
}

/** Pool data stays separate from the shared chart renderer. */
export function PoolTvlChart({ chainId, asset, decimals, symbol, supported = true }: {
  chainId: number; asset: string; decimals: number; symbol: string; supported?: boolean;
}) {
  const { history, pending } = usePoolTvlHistory(chainId, asset, decimals, isShareSymbol(symbol));
  return <TvlHistoryChart history={history} pending={pending} pool symbol={symbol} supported={supported} testnet={isTestnetChain(chainId)} />;
}
