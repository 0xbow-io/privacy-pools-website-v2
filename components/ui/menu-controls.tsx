import { HEADER_CONTROL_FACE } from './navbar-segment-styles';
import { controlAriaState } from './control-accessibility';
import { forwardRef, type KeyboardEvent, type ReactNode } from 'react';
import { Platform, Pressable, Text, View, type PressableProps, type ViewProps } from 'react-native';

import { AppIcon } from './app-icon';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { DROPDOWN_SHADOW } from './web-style-shims';

export const MENU_SURFACE_CLASS = 'rounded-inner border border-control-border bg-card-background dark:bg-background-secondary';

/** Shared menu material; placement, bounds and density belong to the caller. */
export const MenuSurface = forwardRef<View, ViewProps>(function MenuSurface({ className = '', style, ...props }, ref) {
  const { colorScheme } = useTheme();
  return <View {...props} ref={ref}
    className={`${MENU_SURFACE_CLASS} ${className}`}
    // nw-keep(forwarded-style-contract): shared web/native shadow, followed by caller placement and measured styles.
    style={[DROPDOWN_SHADOW[colorScheme], style]} />;
});

type ControlProps = PressableProps & { className?: string };

/** Shared option fill, press and inset keyboard focus for account and filter menus. */
export const SELECTED_OPTION_FILL = 'bg-background-secondary dark:bg-control-surface';

export function optionLabelColor(disabled: boolean) {
  return disabled ? 'text-text-muted' : 'text-text';
}

export function menuOptionClass(selected = false): string {
  return `menu-option-focus rounded-control px-[10px] py-[8px] interaction-surface active:bg-control-pressed ${selected ? SELECTED_OPTION_FILL : ''}`;
}

export function MenuDivider() {
  return <View className="menu-section-divider mx-[6px] my-[3px] border-t border-control-border" />;
}
// nw-keep(forwarded-style-contract): preserve trigger refs, focus handlers and native press props.
export const MenuOption = forwardRef<View, ControlProps & { selected?: boolean; showCheck?: boolean }>(function MenuOption({ selected, showCheck, children, className = '', disabled, accessibilityState, ...props }, ref) {
  const { colorScheme } = useTheme();
  return <Pressable accessibilityRole="button" {...controlAriaState({ ...accessibilityState, selected: selected ?? accessibilityState?.selected, disabled: !!disabled })} {...props} ref={ref} disabled={disabled}
    accessibilityState={{ ...accessibilityState, ...(selected === undefined ? {} : { selected }), disabled: !!disabled }}
    className={`flex-row items-center gap-[10px] ${menuOptionClass(selected)} ${className}`}>
    {showCheck && selected ? state => <>
      {typeof children === 'function' ? children(state) : children}
      <View accessible={false} pointerEvents="none" className="ml-auto">
        <AppIcon name="check" size={18} color={Colors[colorScheme].textSecondary} />
      </View>
    </> : children}
  </Pressable>;
});
export const UtilityIconButton = forwardRef<View, ControlProps>(function UtilityIconButton({ className = '', disabled, accessibilityState, ...props }, ref) {
  return <Pressable accessibilityRole="button" hitSlop={6} {...controlAriaState({ ...accessibilityState, disabled: !!disabled })} {...props} ref={ref} disabled={disabled}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
    className={`${HEADER_CONTROL_FACE} w-[32px] ${disabled ? 'opacity-60' : 'interaction-surface active:bg-control-pressed'} ${className}`} />;
});


/** A single focusable menu row; the switch graphic is decorative, never a nested button. */
export function MenuToggle({ label, checked, onValueChange, leading, disabled = false, testID }: {
  label: string; checked: boolean; onValueChange: (checked: boolean) => void;
  leading?: ReactNode; disabled?: boolean; testID?: string;
}) {
  return <MenuOption testID={testID} accessibilityRole="switch" accessibilityLabel={label}
    accessibilityState={{ checked, disabled }} aria-checked={checked} disabled={disabled}
    onPress={() => onValueChange(!checked)} className="min-h-[44px]"
    // RN-Web handles Enter for switches, but reserves Space activation for button roles.
    {...(Platform.OS === 'web' ? { onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== ' ' && event.key !== 'Spacebar') return;
      event.preventDefault();
      if (!disabled && !event.repeat) onValueChange(!checked);
    } } : {})}>
    {leading}
    <Text className={`flex-1 font-pp-sans text-[14px] ${optionLabelColor(!!disabled)}`}>{label}</Text>
    <View accessible={false} aria-hidden pointerEvents="none"
      className={`h-[22px] w-[40px] shrink-0 justify-center rounded-control border p-[2px] ${checked ? 'border-button-action bg-button-action' : 'border-control-border bg-selection-surface dark:bg-control-surface'}`}>
      <View className={`h-[16px] w-[16px] rounded-[5px] ${checked ? 'self-end bg-button-action-text' : 'self-start bg-text-secondary'}`} />
    </View>
  </MenuOption>;
}
