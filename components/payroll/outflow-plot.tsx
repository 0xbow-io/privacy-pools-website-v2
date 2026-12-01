import { Fragment, useId, useRef, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { ChartDrawing } from '@/components/ui/chart-drawing';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { tvlAxis } from '@/services/pool-tvl-history';
import { useC } from './ui';

type Month = { key: string; label: string; value: number };

export function PayrollOutflowPlot({ data, compact, format, formatFull }: {
  data: Month[]; compact: boolean; format: (value: number) => string; formatFull: (value: number) => string;
}) {
  const colors = useC();
  const { width, ref, onLayout } = useMeasuredWidth(0);
  const [inspection, setInspection] = useState<{ data: Month[]; index: number } | null>(null);
  const active = inspection?.data === data ? inspection.index : null;
  const setActive = (index: number | null) => setInspection(previous => {
    if (index === null) return null;
    return previous?.data === data && previous.index === index ? previous : { data, index };
  });
  const touchOrigin = useRef(0);

  const height = compact ? 146 : 184;
  const top = 22, bottom = height - 25;
  const axis = tvlAxis(Math.max(0, ...data.map(month => month.value)));
  const axisWidth = Math.max(38, ...axis.ticks.map(value => format(value).length * 8 + 6));
  const plotWidth = Math.max(0, width - axisWidth);
  const slot = plotWidth / data.length;
  const gradient = useId().replace(/:/g, '');
  const x = (i: number) => slot * (i + 0.5);
  const y = (value: number) => bottom - (bottom - top) * value / axis.ceiling;
  const selected = active === null ? undefined : data[active];
  const labelStep = Math.max(1, Math.ceil(32 / Math.max(1, slot)));

  const barWidth = Math.min(64, slot * 0.68);
  const bars = data.flatMap((month, i) => {
    if (month.value <= 0) return [];
    const left = x(i) - barWidth / 2;
    return [{ key: month.key, outline: `M${left} ${bottom}V${y(month.value)}h${barWidth}V${bottom}` }];
  });
  const inspectX = (offset: number) => setActive(Math.max(0, Math.min(data.length - 1, Math.floor(offset / slot))));

  return <View ref={ref} onLayout={onLayout} testID="payroll-outflow-plot"
    // nw-keep(measured-or-inset): plot and interaction layer share the responsive chart height.
    style={{ height }}>
    {width > 0 && <>
      {/* nw-keep(svg-or-canvas): coordinates are scaled from monthly outflows and measured width. */}
      <View pointerEvents="none" className="absolute inset-0">
        <ChartDrawing plotWidth={plotWidth} top={top} bottom={bottom} height={height} bars={bars}
          color={colors.buttonAction} gradient={gradient} grid={colors.textSecondary} />
      </View>
      <Svg width={width} height={height} pointerEvents="none">
        {axis.ticks.map(value => <SvgText fontFamily="Geist_400Regular" key={value} x={width} y={y(value) + 4} textAnchor="end"
          fontSize={12} fill={colors.textSecondary}>{format(value)}</SvgText>)}
        {data.map((month, i) => <Fragment key={month.key}>
          {!compact && !selected && month.value > 0 && slot > format(month.value).length * 8 &&
            <SvgText fontFamily="Geist_400Regular" x={x(i)} y={y(month.value) - 6} textAnchor="middle" fontSize={14} fill={colors.textSecondary}>{format(month.value)}</SvgText>}
          {(data.length - 1 - i) % labelStep === 0 && <SvgText fontFamily="Geist_400Regular" x={x(i)} y={height - 3} textAnchor="middle"
            fontSize={compact ? 12 : 14} fill={colors.textSecondary}>{month.label}</SvgText>}
        </Fragment>)}
        {selected && active !== null && <>
          <Line x1={x(active)} x2={x(active)} y1={top} y2={bottom} stroke={colors.buttonAction} strokeOpacity={0.3} />
          <Circle cx={x(active)} cy={y(selected.value)} r={4} fill={colors.cardBackground} stroke={colors.buttonAction} strokeWidth={2} />
        </>}
      </Svg>
      {selected && <Text testID="payroll-outflow-inspection" pointerEvents="none" className="absolute top-0 left-0 font-pp-sans-medium text-[14px] text-text">{selected.label} {formatFull(selected.value)}</Text>}
      {/* nw-keep(measured-or-inset): hit targets span only the measured plot, excluding the price axis. */}
      <View className="absolute left-0 top-0 bottom-0 flex-row" style={{ width: plotWidth, touchAction: 'pan-y' }}
        onPointerMove={e => {
          if (Platform.OS !== 'web') return;
          const surface = e.currentTarget as unknown as HTMLElement;
          inspectX(e.nativeEvent.clientX - surface.getBoundingClientRect().left);
        }} onPointerLeave={() => setActive(null)}>
        {data.map((month, i) => <Pressable key={month.key} className="flex-1" accessibilityRole="button"
          accessibilityLabel={month.label + ', ' + formatFull(month.value)}
          onHoverIn={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
          onPress={() => setActive(i)}
          onTouchStart={e => { touchOrigin.current = e.nativeEvent.pageX - e.nativeEvent.locationX - i * slot; setActive(i); }}
          onTouchMove={e => { if (Platform.OS !== 'web') inspectX(e.nativeEvent.pageX - touchOrigin.current); }}
        />)}
      </View>
    </>}
  </View>;
}
