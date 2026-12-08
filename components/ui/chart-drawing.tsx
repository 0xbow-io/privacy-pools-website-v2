import { memo } from 'react';
import { Platform } from 'react-native';
import Svg, { Path, Defs, LinearGradient, Stop } from 'react-native-svg';

const ChartGrid = memo(function ChartGrid({ width, top, bottom, color }: { width: number; top: number; bottom: number; color: string }) {
  // Browsers rasterize subpixel SVG paths more strongly than individual lines.
  const gridOpacity = Platform.OS === 'web' ? 0.16 : 0.24;
  const horizontalGrid = Array.from({ length: Math.floor((bottom - top) / 24) + 1 },
    (_, index) => `M0 ${top + index * 24}H${width}`).join(' ');
  const verticalGrid = Array.from({ length: Math.floor(width / 24) + 1 },
    (_, index) => `M${index * 24} ${top}V${bottom}`).join(' ');
  return <>
    <Path d={horizontalGrid} fill="none" stroke={color} strokeWidth={0.35} strokeOpacity={gridOpacity} />
    <Path d={verticalGrid} fill="none" stroke={color} strokeWidth={0.35} strokeOpacity={gridOpacity} />
  </>;
});

/** Static SVG never rerenders during pointer inspection. */
export const ChartDrawing = memo(function ChartDrawing({ plotWidth, height, top, bottom, line, area, bridges, bars, color, grid, gradient }: {
  plotWidth: number; height: number; top: number; bottom: number; line?: string; area?: string; bars?: { key: string; outline: string }[]; bridges?: string; color: string; grid: string; gradient: string;
}) {
  // nw-keep(svg-or-canvas): measured chart geometry and theme colors are SVG inputs.
  return <Svg width="100%" height={height} pointerEvents="none">
    <Defs><LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={color} stopOpacity={0.22} /><Stop offset="1" stopColor={color} stopOpacity={0.01} /></LinearGradient>
      {bars && <LinearGradient id={gradient + '-edge'} x1="0%" y1="0%" x2="0%" y2="100%">
        <Stop offset="0" stopColor={color} /><Stop offset="1" stopColor={color} stopOpacity={0.01} />
      </LinearGradient>}
    </Defs>
    <ChartGrid width={plotWidth} top={top} bottom={bottom} color={grid} />
    {area && <Path d={area} fill={`url(#${gradient})`} />}
    {bars?.map(bar => <Path key={bar.key} d={bar.outline} fill={`url(#${gradient})`}
      stroke={`url(#${gradient}-edge)`} strokeWidth={2.5} strokeLinejoin="round" />)}
    {bridges && <Path d={bridges} fill="none" stroke={color} strokeWidth={2} strokeDasharray="4 3" />}
    {line && <Path d={line} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />}
  </Svg>;
});
