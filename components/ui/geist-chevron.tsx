// nw-keep(svg-or-canvas): preserve the filled outline from the Geist Select control.
import Svg, { Path, type SvgProps } from 'react-native-svg';

type ChevronProps = SvgProps & { size?: number };

function GeistChevron({ up, size = 16, ...props }: ChevronProps & { up?: boolean }) {
  return <Svg {...props} width={size} height={size} viewBox="0 0 16 16">
    <Path fill="currentColor" stroke="none" transform={up ? 'rotate(180 8 8)' : undefined}
      d="M8.7 10.85a1 1 0 0 1-1.4 0L1.93 5.5 3 4.44l5 5 5-5 1.06 1.06z" />
  </Svg>;
}

export function ChevronDown(props: ChevronProps) {
  return <GeistChevron {...props} />;
}

export function ChevronUp(props: ChevronProps) {
  return <GeistChevron up {...props} />;
}
