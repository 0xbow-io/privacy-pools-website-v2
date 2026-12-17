import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { AmountMetadata, AmountValue } from '@/components/ui/action-controls';
import { InlineFigureSkeleton } from '@/components/ui/share-figure';
import { AppIcon } from '@/components/ui/app-icon';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

export function AmountUnitSwitch({ onPress, label, children, testID }: {
  onPress: () => void; label: string; children: ReactNode; testID: string;
}) {
  const { colorScheme } = useTheme();
  // The swap mark says the figure is a switch (QA 2026-12-16: the token/$
  // toggle was found only by being told about it).
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    testID={testID} hitSlop={6} className="min-h-[20px] flex-row items-center gap-[4px] interaction-focus interaction-feedback">
    {children}
    {/* nw-keep(data-color): glyph color is a runtime theme token (vector-icon sink) */}
    <AppIcon name="arrows-up-down" size={12} color={Colors[colorScheme].textSecondary} />
  </Pressable>;
}

/** Changing the readout is local to this card. Quotes and submitted amounts keep their original units. */
export function OutputAmount({ figure, usd, symbol, loading, compact, selector, balance, figureID, equivalentID, loadingID }: {
  figure?: string | null; usd: string | null; symbol: string; loading?: boolean; compact: boolean;
  selector: ReactNode; balance?: ReactNode; figureID?: string; equivalentID: string; loadingID?: string;
}) {
  const [preferUsd, setPreferUsd] = useState(false);
  const priced = usd != null;
  const showUsd = preferUsd && (priced || loading);
  const pending = loading && <InlineFigureSkeleton width={52} label="Loading output value" />;
  const equivalent = <AmountMetadata numberOfLines={1} testID={equivalentID}>
    {showUsd ? (pending || (figure == null ? null : `${figure} ${symbol}`)) : pending || usd}
  </AmountMetadata>;
  return <>
    <View className="min-h-[38px] flex-row items-center justify-between gap-[8px]">
      <AmountValue compact={compact} testID={loading && loadingID ? loadingID : figureID} className="min-w-0 flex-1" numberOfLines={1}>
        {loading ? <InlineFigureSkeleton width={120} height={compact ? 22 : 28} label="Loading output amount" /> : showUsd ? usd : figure}
      </AmountValue>
      {selector}
    </View>
    <View className="min-h-[20px] flex-row flex-wrap items-center justify-between gap-x-[12px] gap-y-[8px]">
      {priced && !loading ? <AmountUnitSwitch testID={equivalentID + '-toggle'} label={showUsd ? 'Show output in tokens' : 'Show output in dollars'}
        onPress={() => setPreferUsd(value => !value)}>{equivalent}</AmountUnitSwitch> : equivalent}
      {balance}
    </View>
  </>;
}
