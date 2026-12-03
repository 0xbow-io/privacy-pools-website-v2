import { DialogButton } from '@/components/ui/dialog-button';
import { ActionNotice, ActionNoticeText } from '@/components/ui/dialog-notice';
import React from 'react';
import { View, Pressable } from 'react-native';
import { SelectionMark } from '@/components/ui/selection-mark';

/**
 * FullWithdrawalGuard (A3) — trips when the user selects 100% of their
 * balance. Hard warning + acknowledgment checkbox; the withdraw CTA stays
 * disabled until acknowledged. The escape hatch resets the selection to 75%
 * in one tap (the parent owns the amount state and performs the reset).
 */
export function FullWithdrawalGuard({
  acknowledged,
  onAcknowledge,
  onEscape,
}: {
  acknowledged: boolean;
  onAcknowledge: (value: boolean) => void;
  onEscape: () => void;
}) {
  return (
    <ActionNotice
      tone="danger"
      testID="full-withdrawal-guard"
      title="Full withdrawal"
    >
      <ActionNoticeText className="text-text-secondary">
        A full withdrawal is easier to link to your deposit.
      </ActionNoticeText>
      <View className="mt-[2px] items-start gap-[4px] max-[540px]:flex-row max-[540px]:flex-wrap max-[540px]:items-center max-[540px]:justify-between max-[540px]:gap-x-[8px]">
        <Pressable
          className="max-w-full min-h-[32px] flex-row items-center gap-[6px]"
          onPress={() => onAcknowledge(!acknowledged)}
          accessibilityRole="checkbox"
          aria-checked={acknowledged}
          accessibilityState={{ checked: acknowledged }}
          testID="full-withdrawal-ack"
        >
          <SelectionMark selected={acknowledged} compactNeutral />
          <ActionNoticeText className="shrink font-pp-sans-medium">
            I accept this risk
          </ActionNoticeText>
        </Pressable>
        <DialogButton
          compact
          className="self-start max-[540px]:self-center"
          onPress={onEscape}
          testID="full-withdrawal-escape"
        >
          Use 75%
        </DialogButton>
      </View>
    </ActionNotice>
  );
}
