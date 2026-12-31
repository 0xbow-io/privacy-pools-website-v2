import { Text, View } from 'react-native';
import { useShareNameText } from '@/hooks/use-share-rates';
import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { AppIcon } from '@/components/ui/app-icon';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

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

/** 'yours' waits for the user, 'active' runs on its own. */
export type FlowStepState = 'done' | 'yours' | 'active' | 'todo' | 'failed';

/**
 * The legs of an operation that runs past its own transaction (a bridge), each
 * marked from status the flow already holds. The active leg can carry the live
 * line beside it.
 */
export function FlowSteps({ steps, activeDetail, testID }: {
  steps: { key: string; label: string; state: FlowStepState }[];
  activeDetail?: string | null;
  testID?: string;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  return (
    <View className="w-full gap-[6px] rounded-inner bg-output-surface px-[14px] py-[10px]" testID={testID}>
      {steps.map((step) => (
        <View key={step.key} className="w-full flex-row items-start gap-[10px]" testID={testID ? `${testID}-${step.key}-${step.state}` : undefined}>
          <View className="h-[20px] w-[20px] items-center justify-center">
            {step.state === 'active' ? <ProgressIndicator label={step.label} />
              // nw-keep(data-color): glyph color is a runtime theme token (vector-icon sink)
              : <AppIcon
                name={step.state === 'done' ? 'circle-check-filled' : step.state === 'failed' ? 'circle-x-filled' : step.state === 'yours' ? 'circle-dot-filled' : 'circle'}
                size={18}
                color={step.state === 'done' ? colors.success : step.state === 'failed' ? colors.danger : step.state === 'yours' ? colors.text : colors.textMuted}
              />}
          </View>
          <View className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-[8px]">
            <Text className={`font-pp-sans-medium text-[14px] leading-[20px] ${step.state === 'todo' ? 'text-text-muted' : step.state === 'failed' ? 'text-danger' : 'text-text'}`}>
              {step.label}
            </Text>
            {(step.state === 'active' || step.state === 'yours' || step.state === 'failed') && !!activeDetail && (
              <Text accessibilityLiveRegion="polite" className="shrink font-pp-sans text-[13px] leading-[20px] text-text-secondary">
                {activeDetail}
              </Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}
