import { Pressable, Text, View } from 'react-native';

function PageArrow({ direction, label, disabled, onPress, testID }: {
  direction: 'previous' | 'next'; label: string; disabled: boolean; onPress: () => void; testID?: string;
}) {
  const previous = direction === 'previous';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${previous ? 'Previous' : 'Next'} ${label} page`}
    accessibilityState={{ disabled }} disabled={disabled} testID={testID} onPress={onPress}
    className="pagination-arrow menu-option-focus h-[44px] w-[44px] items-center justify-center rounded-control">
    <Text className={`font-pp-sans-medium text-[16px] leading-[20px] ${disabled ? 'text-text-muted' : 'text-text'}`}>
      {previous ? '←' : '→'}
    </Text>
  </Pressable>;
}

/** Shared pagination chrome. Callers retain page sizing, clamping and filter resets. */
export function PageControls({ page, pages, onPrevious, onNext, label, indicatorTestID, previousTestID, nextTestID }: {
  page: number; pages: number; onPrevious: () => void; onNext: () => void; label: string;
  indicatorTestID?: string; previousTestID?: string; nextTestID?: string;
}) {
  if (pages <= 1) return null;
  return <View className="relative flex-row items-center self-center">
    <View aria-hidden pointerEvents="none" className="absolute inset-x-0 inset-y-[6px] rounded-inner border border-border bg-background-secondary" />
    <PageArrow direction="previous" label={label} disabled={page <= 1} onPress={onPrevious} testID={previousTestID} />
    <Text accessibilityLiveRegion="polite" accessibilityLabel={`Page ${page} of ${pages}`} testID={indicatorTestID}
      className="text-center font-pp-sans-medium text-[13px] leading-[18px] tabular-nums text-text">{page} of {pages}</Text>
    <PageArrow direction="next" label={label} disabled={page >= pages} onPress={onNext} testID={nextTestID} />
  </View>;
}
