import { ACTION_CARD_LABEL_TYPE, BUTTON_HEIGHT, CONTROL_HEIGHT } from './action-card-styles';
import { controlAriaState } from './control-accessibility';
import type { ReactNode } from 'react';
import { Pressable, Text, type ViewStyle, type PressableProps } from 'react-native';
import { WEB_NO_OUTLINE } from './web-style-shims';

/** Quiet text action with the same breathing room at rest, on hover and on focus. */
export function InlineAction({ children, trailing, panelLabel = false, secondary = false, compact = false, toolbar = false, disabled = false, accessibilityState, style, ...props }: Omit<PressableProps, 'children' | 'className'> & {
  children: ReactNode; trailing?: ReactNode; panelLabel?: boolean; secondary?: boolean; compact?: boolean; toolbar?: boolean;
}) {
  return <Pressable accessibilityRole="button" hitSlop={8} {...controlAriaState({ ...accessibilityState, disabled: !!disabled })} {...props} disabled={disabled}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
    // nw-keep(forwarded-style-contract): retain native caller styles; the shared border supplies keyboard focus.
    style={state => [WEB_NO_OUTLINE as ViewStyle, typeof style === 'function' ? style(state) : style]}
    className={`interaction-feedback ${toolbar ? `${CONTROL_HEIGHT} shrink-0` : BUTTON_HEIGHT} flex-row items-center justify-center gap-[4px] border border-transparent interaction-focus-border rounded-control ${compact ? 'px-[9px]' : 'px-[12px]'}`}>
    <Text className={`${panelLabel ? ACTION_CARD_LABEL_TYPE : 'font-pp-sans-medium text-[13px] leading-[18px]'} ${disabled ? 'text-text-muted' : secondary ? 'text-text-secondary' : 'text-text'}`}>{children}</Text>
    {trailing}
  </Pressable>;
}
