import { AppIcon } from '@/components/ui/app-icon';
import React from 'react';
import { Alert, Linking, Platform, Pressable, Text, View } from 'react-native';

import { HoverHint } from '@/components/ui/hover-hint';
import { explorerNameFromUrl, explorerPrivacyText } from '@/services/explorer-privacy';

export { explorerNameFromUrl, explorerPrivacyText };

const DANGER = '#E11D48';

/**
 * A red warning triangle whose text only shows on hover (web) or tap (touch).
 * The text never renders inline (Mike, DEV-573 review). It makes no request.
 */
export function WarningTriangleHint({ text, size = 13 }: { text: string; size?: number }) {
  const icon = (
    // nw-keep(data-color): danger red into the vector-icon sink
    <AppIcon name="alert-triangle-filled" size={size} color={DANGER} />
  );
  if (Platform.OS !== 'web') {
    return (
      <Pressable
        testID="explorer-privacy-hint"
        accessibilityRole="button"
        accessibilityLabel="Privacy warning"
        accessibilityHint={text}
        hitSlop={8}
        onPress={() => Alert.alert('Privacy warning', text)}
      >
        {icon}
      </Pressable>
    );
  }
  return (
    <HoverHint hint={text} wrap testID="explorer-privacy-hint">
      <View accessibilityRole="image" accessibilityLabel={`Privacy warning: ${text}`}>
        {icon}
      </View>
    </HoverHint>
  );
}

/** DEV-573: the triangle beside every external explorer link. */
export function ExplorerPrivacyHint({ explorerName, size = 13 }: { explorerName: string; size?: number }) {
  return <WarningTriangleHint text={explorerPrivacyText(explorerName)} size={size} />;
}

/** Receipt links keep the privacy explanation independently focusable and tappable. */
export function ReceiptExplorerLink({ url, label, explorerName = explorerNameFromUrl(url), testID }: {
  url: string; label: string; explorerName?: string; testID?: string;
}) {
  return <View className="self-start flex-row items-center gap-[6px]">
    <Pressable accessibilityRole="link" accessibilityLabel={label} testID={testID}
      className="external-action interaction-feedback menu-option-focus -ml-[8px] px-[8px] min-h-[32px] shrink flex-row items-center gap-[2px] rounded-control"
      onPress={() => Linking.openURL(url)}>
      <Text className="shrink font-pp-sans-medium text-[14px] leading-[20px] text-primary">{label}</Text>
      <Text accessible={false} aria-hidden className="directional-action-arrow w-[20px] text-center font-pp-sans-medium text-[18px] leading-[24px] text-primary">↗</Text>
    </Pressable>
    <ExplorerPrivacyHint explorerName={explorerName} size={16} />
  </View>;
}
