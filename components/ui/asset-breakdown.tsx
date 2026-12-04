import { Skeleton, SkeletonGroup } from './skeleton';
import { displayTokenSymbol } from '@/services/share-display';
import { useLayoutEffect, useRef, useState } from 'react';
import { Link, type Href } from 'expo-router';
import { getPoolPath } from '@/config/pool-paths';
import { Platform, Pressable, Text, View } from 'react-native';
import { useCompactPhoneLayout } from '@/hooks/use-window-layout';
import { TokenNetworkIcon } from './token-network-icon';
import { HoverHint } from './hover-hint';
import { FigureText } from './share-figure';

export type AllocationAsset = {
  symbol: string; chain: string; chainId: number; quantity: string; value: string;
  percentage: number; color: string; label?: string; poolSymbol?: string;
};
export const percentageLabel = (value: number) => value > 0 && value < 0.1 ? '<0.1%' : `${Number(value.toFixed(1))}%`;

/** One compact content scale for segments, asset chips and the overflow list. */
function AllocationTooltip({ assets }: { assets: AllocationAsset[] }) {
  return <View className="w-[272px] max-w-full gap-[12px] p-[2px]">{assets.map(asset => <AllocationRow key={`${asset.chainId}:${asset.symbol}`} asset={asset} />)}</View>;
}

function AllocationRow({ asset }: { asset: AllocationAsset }) {
  return <View className="min-w-0 flex-row items-center gap-[8px]" testID="allocation-row">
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
    </View>;
}

/** A position uses the same track and tooltip, with its unallocated portion left visible. */
export function AllocationBar({ assets, position = false }: { assets: AllocationAsset[]; position?: boolean }) {
  const track = <View className={`h-[10px] flex-row overflow-hidden rounded-control ${position || !assets.length ? 'bg-border' : 'bg-background-secondary'}`}>
    {assets.map(asset => {
      const fill = <View className="h-[10px] w-full" style={/* nw-keep(data-color): each segment uses its asset color. */ { backgroundColor: asset.color }} />;
      return <View key={`${asset.chainId}:${asset.symbol}`} className={position ? (asset.percentage > 0 ? 'min-w-[4px]' : '') : 'border-r border-r-card-background'}
        style={/* nw-keep(measured-or-inset): segment width follows its portfolio allocation. */ { flex: asset.percentage }}>
        {position ? fill : <AllocationHint asset={asset}>{fill}</AllocationHint>}
      </View>;
    })}
    {position && assets.length > 0 && <View style={/* nw-keep(measured-or-inset): fill the remainder of the allocation track. */ { flex: Math.max(0, 100 - assets[0].percentage) }} />}
  </View>;
  if (!position || !assets.length) return track;
  const asset = assets[0];
  return <AllocationHint asset={asset} highlightTrigger={false}>
    <View className="flex-row items-center gap-[10px] py-[3px]">
      <View className="min-w-0 flex-1">{track}</View>
      <Text className="min-w-[44px] shrink-0 text-right font-pp-sans text-[13px] leading-[19px] text-text-secondary">{percentageLabel(asset.percentage)}</Text>
    </View>
  </AllocationHint>;
}

function AllocationHint({ asset, children, highlightTrigger = true }: { highlightTrigger?: boolean; asset: AllocationAsset; children: React.ReactNode }) {
  return <HoverHint highlightTrigger={highlightTrigger} hint={`${displayTokenSymbol(asset.symbol)} on ${asset.chain}: ${asset.quantity}, ${asset.value}`}
    maxWidth={316} wrap content={<AllocationTooltip assets={[asset]} />}>{children}</HoverHint>;
}

export function EmptyAssetBreakdown({ label }: { label: string }) {
  return <View className="gap-[8px] pt-[2px]">
    <HoverHint hint={label} highlightTrigger={false} maxWidth={106}>
      <AllocationBar assets={[]} />
    </HoverHint>
    <Text className="font-pp-sans text-[13px] leading-[18px] text-text-secondary">{label}</Text>
  </View>;
}

/** Size the legend to its card, reserving room for More only when holdings overflow. */
export function AssetBreakdown({ assets, loading = false, compact = false, hoverOverflow = false }: { hoverOverflow?: boolean; assets: AllocationAsset[]; loading?: boolean; compact?: boolean }) {
  const phone = useCompactPhoneLayout();
  const phoneLegend = compact && phone;
  const ordered = [...assets].sort((a, b) => b.percentage - a.percentage);
  const [expanded, setExpanded] = useState(false);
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
  const chipSlotWidth = phoneLegend ? 92 : 100;
  const moreSlotWidth = phoneLegend ? 48 : 60;
  const visibleCount = assets.length * chipSlotWidth <= width
    ? assets.length
    : Math.max(1, Math.floor((width - moreSlotWidth) / chipSlotWidth));
  const rest = ordered.slice(visibleCount);
  const spacing = compact ? 'gap-[6px]' : 'gap-[12px]';
  if (loading) return <SkeletonGroup label="Loading asset breakdown" className={spacing}>
    <Skeleton width="100%" height={10} />
    <View className="h-[30px] justify-center px-[6px]"><Skeleton width={80} height={16} /></View>
  </SkeletonGroup>;
  return <View className={spacing} testID="asset-breakdown" ref={legend} onLayout={event => event.nativeEvent.layout.width > 0 && setWidth(event.nativeEvent.layout.width)}>
    <AllocationBar assets={ordered} />
    <View className={phoneLegend ? "flex-row flex-wrap items-center gap-[4px]" : "flex-row items-center gap-[6px]"}>
      {ordered.slice(0, visibleCount).map(asset => (
        <Link key={`${asset.chainId}:${asset.poolSymbol ?? asset.symbol}`} href={getPoolPath(asset.poolSymbol ?? asset.symbol, asset.chainId) as Href} asChild>
          <Pressable accessibilityRole="link" accessibilityLabel={`View ${displayTokenSymbol(asset.symbol)} pool on ${asset.chain}, ${percentageLabel(asset.percentage)}`}
            className={`interaction-surface flex-row items-center gap-[4px] rounded-control py-[6px] ${phoneLegend ? 'px-[2px]' : 'px-[6px]'}`}>
            <TokenNetworkIcon symbol={asset.symbol} chainId={asset.chainId} size={phoneLegend ? 22 : 18} />
            <Text className="font-pp-sans-medium text-[12px] leading-[16px] text-text">{displayTokenSymbol(asset.symbol)}</Text>
            <Text className="font-pp-sans text-[12px] leading-[16px] text-text-secondary">{percentageLabel(asset.percentage)}</Text>
          </Pressable>
        </Link>
      ))}
      {rest.length > 0 && hoverOverflow && <HoverHint testID="allocation-more" accessibilityLabel={`Show ${rest.length} more assets`}
        hint={rest.map(asset => `${displayTokenSymbol(asset.symbol)} on ${asset.chain}: ${percentageLabel(asset.percentage)}`).join(', ')}
        wrap maxWidth={316} content={<AllocationTooltip assets={rest} />}>
        <View className="px-[8px] py-[6px]"><Text className="font-pp-sans-medium text-[12px] leading-[16px] text-text">More</Text></View>
      </HoverHint>}
      {rest.length > 0 && !hoverOverflow && <Pressable testID="allocation-more" accessibilityRole="button"
        accessibilityState={{ expanded }} accessibilityLabel={expanded ? 'Show fewer assets' : `Show ${rest.length} more assets`}
        onPress={() => setExpanded(open => !open)} className="interaction-surface rounded-control px-[8px] py-[6px]">
        <Text className="font-pp-sans-medium text-[12px] leading-[16px] text-text">{expanded ? 'Less' : 'More'}</Text>
      </Pressable>}
    </View>
    {expanded && rest.length > 0 && <View className="gap-[4px]">{rest.map(asset => (
      <Link key={`${asset.chainId}:${asset.poolSymbol ?? asset.symbol}`} href={getPoolPath(asset.poolSymbol ?? asset.symbol, asset.chainId) as Href} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={`View ${displayTokenSymbol(asset.symbol)} pool on ${asset.chain}, ${asset.quantity}, ${asset.value}`}
          onPress={() => setExpanded(false)} className="interaction-surface rounded-control p-[6px]">
          <AllocationRow asset={asset} />
        </Pressable>
      </Link>
    ))}</View>}
  </View>;
}
