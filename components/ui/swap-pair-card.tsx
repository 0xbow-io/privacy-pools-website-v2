import { estimatedUsdLabel } from '@/services/estimated-usd';
import { OutputAmount } from '@/components/ui/output-usd';
import { AmountPanel, AmountPanelHeader, AmountPanelLabel } from '@/components/ui/action-controls';
import { Text, useWindowDimensions } from 'react-native';
import { compactPhoneLayout } from '@/services/header-nav';
import { AssetSelector } from '@/components/ui/asset-selector';
import { displayTokenSymbol } from '@/services/share-display';

/** Derived recipient amount: same hierarchy and control treatment as Shield/Swap. */
export function SwapPairCard({ label, symbol, chainId, onPress, disabled = false, borderless = false, expanded, figure, outputUsd, usdLoading, caption, captionTone = 'secondary', testID }: {
  label: string;
  symbol: string;
  chainId?: number;
  onPress: () => void;
  disabled?: boolean;
  borderless?: boolean;
  expanded?: boolean;
  figure?: string | null;
  outputUsd?: number | null;
  usdLoading?: boolean;
  caption?: string | null;
  captionTone?: 'secondary' | 'warning';
  testID?: string;
}) {
  const { width } = useWindowDimensions();
  const tight = compactPhoneLayout(width);
  return (
    <AmountPanel compact={tight} output className="w-full">
      <AmountPanelHeader ><AmountPanelLabel >{label}</AmountPanelLabel></AmountPanelHeader>
      <OutputAmount compact={tight} figure={figure} symbol={displayTokenSymbol(symbol)} loading={usdLoading} equivalentID="send-output-usd"
        usd={outputUsd === 0 ? '$0.00' : outputUsd == null ? null : estimatedUsdLabel(outputUsd)}
        selector={<AssetSelector expanded={expanded} borderless={borderless} recessed symbol={symbol} chainId={chainId} onPress={onPress} disabled={disabled} accessibilityLabel={`${label}: ${displayTokenSymbol(symbol)}`} testID={testID} />} />
      {caption ? <Text className={`font-pp-sans text-[13px] leading-[18px] ${captionTone === 'warning' ? 'text-warning' : 'text-text-secondary'}`}>{caption}</Text> : null}
    </AmountPanel>
  );
}
