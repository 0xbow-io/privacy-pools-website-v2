// nw-keep(svg-or-canvas): theme foreground/background ink and caller SVG props render the shared information glyph.
import Svg, { Circle, Text, type SvgProps } from 'react-native-svg';
import { Colors, Fonts } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

/** Filled info mark with the same bold Geist letterform as the interface. */
export function InfoIcon({ size = 20, color = 'currentColor', ...props }: SvgProps & { size?: number }) {
  const { colorScheme } = useTheme();
  return <Svg width={size} height={size} viewBox="0 0 24 24" {...props} color={color}>
    <Circle cx={12} cy={12} r={11} fill="currentColor" stroke="none" />
    <Text x={12} y={18} textAnchor="middle" fontFamily={Fonts.bold} fontWeight="700" fontSize={18} fill={Colors[colorScheme].background} stroke="none">i</Text>
  </Svg>;
}
