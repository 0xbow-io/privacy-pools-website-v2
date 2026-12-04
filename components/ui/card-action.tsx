import { useCompactPhoneLayout } from '@/hooks/use-window-layout';
import { Pressable, Text } from 'react-native';
import { AppIcon, type IconName as AppIconName } from './app-icon';
import { ACTION_CARD_LABEL_TYPE, NEUTRAL_CONTROL_SURFACE, BUTTON_HEIGHT, buttonInk, buttonSurface } from './action-card-styles';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

export function ArrowAction({ label, phoneLabel, onPress, testID, primary = false, disabled = false, leadingIcon }: { label: string; phoneLabel?: string; onPress: () => void; testID?: string; primary?: boolean; disabled?: boolean; leadingIcon?: AppIconName }) {
  const { colorScheme } = useTheme();
  const phone = useCompactPhoneLayout();
  const short = phone && !!phoneLabel;
  const tone = primary ? 'primary' : 'secondary';
  const surface = !primary && !disabled ? NEUTRAL_CONTROL_SURFACE
    : `menu-option-focus flex-row items-center rounded-control ${buttonSurface(tone, disabled)}`;
  const ink = buttonInk(tone, disabled);
  const colors = Colors[colorScheme];
  // nw-keep(data-color): AppIcon takes the same themed ink as the button label.
  const iconColor = disabled ? colors.buttonDisabledText : primary ? colors.buttonActionText : colors.text;
  return (
    <Pressable hitSlop={5} accessibilityRole="button" accessibilityLabel={phoneLabel ? label : undefined} testID={testID} onPress={onPress}
      disabled={disabled} accessibilityState={{ disabled }}
      className={`directional-action ${BUTTON_HEIGHT} ${short ? 'px-[8px] gap-[4px]' : 'px-[12px] gap-[6px]'} ${surface}`}>
      {leadingIcon && <AppIcon name={leadingIcon} size={16} color={iconColor} />}
      <Text className={`${ACTION_CARD_LABEL_TYPE} ${ink}`}>{short ? phoneLabel : label}</Text>
      {!leadingIcon && <Text accessible={false} aria-hidden className={`directional-action-arrow font-pp-sans-medium text-[18px] leading-[20px] ${ink}`}>→</Text>}
    </Pressable>
  );
}
