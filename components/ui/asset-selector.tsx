import { SelectorArrow } from './selector-trigger';
import { Pressable, Text, View } from 'react-native';
import { displayTokenSymbol } from '@/services/share-display';
import { TokenNetworkIcon } from './token-network-icon';

export function AssetSelector({ symbol, chainId, label, onPress, disabled, accessibilityLabel, testID, logoUri, recessed = false, borderless = false, expanded }: {
  symbol: string;
  chainId: number | undefined;
  label?: string;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  logoUri?: string;
  recessed?: boolean;
  borderless?: boolean;
  expanded?: boolean;
}) {
  const Container = onPress ? Pressable : View;
  return (
    <Container
      hitSlop={6}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={onPress ? { disabled: Boolean(disabled), expanded } : undefined}
      aria-expanded={onPress ? expanded : undefined}
      testID={testID}
      className={`${onPress && !disabled ? (borderless ? 'interaction-surface interaction-focus active:bg-control-pressed' : 'interaction-control active:bg-control-pressed') : ''} min-h-[32px] flex-row items-center gap-[6px] rounded-control ${borderless ? (onPress ? 'pl-[13px] pr-[9px] py-[4px]' : 'px-[11px] py-[4px]') : 'border border-control-border focus:border-text-secondary px-[10px] py-[3px]'} ${recessed ? 'bg-output-control-surface' : 'bg-control-surface'}`}
    >
      <TokenNetworkIcon symbol={symbol} size={24} badgeTestnetLabel={false} chainId={chainId} logoUri={logoUri} />
      <Text className="font-pp-sans-medium text-[15px] text-text">{label ?? displayTokenSymbol(symbol)}</Text>
      {onPress && <SelectorArrow expanded={expanded} />}
    </Container>
  );
}
