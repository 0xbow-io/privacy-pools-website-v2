import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { accountIdenticon } from '@/services/account-identicon';

/** Decorative, locally drawn account mark. The parent supplies the accessible label. */
export function AccountIdenticon({ address }: { address: string }) {
  const { colors, cells } = useMemo(() => accountIdenticon(address), [address]);
  return (
    <View testID="account-identicon" accessible={false} className="h-[20px] w-[20px] shrink-0 overflow-hidden rounded-[4px]">
      {/* nw-keep(svg-or-canvas): identicon cells use locally derived address colors. */}
      <Svg width={20} height={20} viewBox="0 0 4 4">
        <Rect width={4} height={4} fill={colors[1]} />
        {cells.map((color, i) => color !== 1 && (
          <Rect key={i} x={i % 4} y={Math.floor(i / 4)} width={1} height={1} fill={colors[color]} />
        ))}
      </Svg>
    </View>
  );
}
