import { Text, View } from 'react-native';
import { useShareNameText } from '@/hooks/use-share-rates';
import { ProgressIndicator } from '@/components/ui/progress-indicator';

export function FlowProgress({ message, chainId }: { message?: string; chainId?: number }) {
  const shareText = useShareNameText(chainId);
  return (
    <View className="w-full flex-row items-center gap-[12px]">
      <ProgressIndicator />
      <Text accessibilityLiveRegion="polite" className="min-w-0 flex-1 font-pp-sans-medium text-[15px] leading-[22px] text-text">
        {shareText(message || 'Preparing…')}
      </Text>
    </View>
  );
}
