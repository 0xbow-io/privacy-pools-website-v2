import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

/** Keep paired panels 8px apart. The optional arrow overlaps both edges. */
export function PairOutput({ children, precedingGap = 0, showArrow = false, onReverse, testID }: {
  children: ReactNode;
  precedingGap?: number;
  showArrow?: boolean;
  onReverse?: () => void;
  testID?: string;
}) {
  if (!showArrow) {
    // nw-keep(measured-or-inset): the input may sit in a separate form or portal with its own gap.
    return <View testID="amount-pair-output" className="w-full" style={{ marginTop: 8 - precedingGap }}>{children}</View>;
  }
  const arrow = (
    <View pointerEvents="none" className="h-[36px] w-[36px] items-center justify-center rounded-inner bg-card-background">
      <View className="h-[30px] w-[30px] items-center justify-center rounded-control border border-border bg-surface-raised">
        <Text allowFontScaling={false} accessible={false} aria-hidden
          className="text-center font-pp-sans-semi-bold text-[20px] leading-[24px] text-text">↓</Text>
      </View>
    </View>
  );
  return (
    // nw-keep(measured-or-inset): absorb the existing form or inline portal gap before the output.
    <View pointerEvents="box-none" className="z-[1] w-full" style={{ marginTop: -(precedingGap + 18) }}>
      <View pointerEvents="box-none" className="z-[1] h-[44px] -mb-[18px] items-center justify-center" testID="amount-pair-direction">
        {onReverse ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Reverse the swap pair" onPress={onReverse}
            testID={testID} className="interaction-artwork h-[44px] w-[44px] shrink-0 items-center justify-center rounded-control menu-option-focus">
            {arrow}
          </Pressable>
        ) : arrow}
      </View>
      {children}
    </View>
  );
}
