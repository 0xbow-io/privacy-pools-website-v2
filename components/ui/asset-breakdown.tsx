import { Skeleton, SkeletonGroup } from './skeleton';
import { displayTokenSymbol } from '@/services/share-display';
import { useLayoutEffect, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { TokenNetworkIcon } from './token-network-icon';
import { HoverHint } from './hover-hint';
import { FigureText } from './share-figure';

export type AllocationAsset = {
  symbol: string; chain: string; chainId: number; quantity: string; value: string;
  percentage: number; color: string; label?: string;
};
const percentageLabel = (value: number) => value > 0 && value < 0.1 ? '<0.1%' : `${Number(value.toFixed(1))}%`;

/** One compact content scale for segments, asset chips and the overflow list. */
function AllocationTooltip({ assets }: { assets: AllocationAsset[] }) {
  return <View className="w-[272px] max-w-full gap-[12px] p-[2px]">{assets.map(asset =>
    <View key={`${asset.chainId}:${asset.symbol}`} className="min-w-0 flex-row items-center gap-[8px]" testID="allocation-row">
      <TokenNetworkIcon symbol={asset.symbol} chainId={asset.chainId} size={22} />
      <View className="min-w-0 flex-1 gap-[2px]">
        <View className="flex-row flex-wrap items-center gap-[6px]">
          <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text">{displayTokenSymbol(asset.symbol)}</Text>
          <Text className="font-pp-sans text-[12px] leading-[18px] text-text-secondary">{percentageLabel(asset.percentage)}</Text>
        </View>
        <Text className="font-pp-sans text-[12px] leading-[18px] text-text-secondary">{asset.chain}</Text>
      </View>
      <View className="min-w-0 shrink items-end gap-[2px]">
        <Text testID="allocation-quantity" className="font-pp-sans-medium text-[14px] leading-[20px] text-text text-right"><FigureText text={asset.quantity} /></Text>
        <Text testID="allocation-usd" className="font-pp-sans text-[12px] leading-[18px] text-text-secondary text-right"><FigureText text={asset.value} /></Text>
      </View>
    </View>)}</View>;
}

/** Four leading asset/chain positions; the remainder is available without expanding the card. */
export function AssetBreakdown({ assets, loading = false }: { assets: AllocationAsset[]; loading?: boolean }) {
  const ordered = [...assets].sort((a, b) => b.percentage - a.percentage);
  const [width, setWidth] = useState(360);
  const legend = useRef<View>(null);
  useLayoutEffect(() => {
    const node = legend.current;
    if (loading || !node) return;
    // Fit the chips during layout, including when pending balances resolve.
    // onLayout below tracks subsequent changes to the card.
    if (Platform.OS === 'web') {
      const measured = (node as unknown as HTMLElement).clientWidth;
      if (measured > 0) setWidth(measured);
    } else {
      node.measure((_x, _y, measured) => { if (measured > 0) setWidth(measured); });
    }
  }, [loading]);
  const visibleCount = Math.min(4, Math.max(1, Math.floor((width - (assets.length > 3 ? 60 : 0)) / 100)));
  const rest = ordered.slice(visibleCount);
  if (loading) return <SkeletonGroup label="Loading asset breakdown" className="gap-[12px]">
    <Skeleton width="100%" height={10} />
    <View className="h-[30px] justify-center px-[6px]"><Skeleton width={80} height={16} /></View>
  </SkeletonGroup>;
  return <View className="gap-[12px]" testID="asset-breakdown" ref={legend} onLayout={event => event.nativeEvent.layout.width > 0 && setWidth(event.nativeEvent.layout.width)}>
    <View className="h-[10px] flex-row overflow-hidden rounded-control">{ordered.map(asset => <View key={`${asset.chainId}:${asset.symbol}`} className="border-r border-r-card-background"
      // nw-keep(measured-or-inset): the segment flex weight is its exact portfolio allocation.
      style={{ flex: asset.percentage }}>
      <HoverHint hint={`${displayTokenSymbol(asset.symbol)} on ${asset.chain}: ${asset.quantity}, ${asset.value}`} maxWidth={316} wrap content={<AllocationTooltip assets={[asset]} />}>
        {/* nw-keep(data-color): asset brand color belongs to the allocation datum. */}
        <View className="h-[10px] w-full" style={{ backgroundColor: asset.color }} />
      </HoverHint></View>)}</View>
    <View className="flex-row items-center gap-[6px]">
    {ordered.slice(0, visibleCount).map(asset => <HoverHint key={`${asset.chainId}:${asset.symbol}`} hint={`${displayTokenSymbol(asset.symbol)} on ${asset.chain}: ${asset.quantity}, ${asset.value}, ${percentageLabel(asset.percentage)}`} maxWidth={316} wrap
      content={<AllocationTooltip assets={[asset]} />}><View className="flex-row items-center gap-[4px] px-[6px] py-[6px]">
        <TokenNetworkIcon symbol={asset.symbol} chainId={asset.chainId} size={18} />
        <Text className="font-pp-sans-medium text-[12px] leading-[16px] text-text">{displayTokenSymbol(asset.symbol)}</Text>
        <Text className="font-pp-sans text-[12px] leading-[16px] text-text-secondary">{percentageLabel(asset.percentage)}</Text>
      </View></HoverHint>)}
    {rest.length > 0 && <HoverHint testID="allocation-more" accessibilityLabel={`Show ${rest.length} more assets`}
      hint={rest.map(asset => `${displayTokenSymbol(asset.symbol)} on ${asset.chain}: ${percentageLabel(asset.percentage)}`).join('; ')} wrap maxWidth={316}
      content={<AllocationTooltip assets={rest} />}>
      <View className="px-[8px] py-[6px]"><Text className="font-pp-sans-medium text-[12px] leading-[16px] text-text">More</Text></View>
    </HoverHint>}
    </View>
  </View>;
}
