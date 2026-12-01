import type { ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions, type ViewProps, type TextProps, type PressableProps } from 'react-native';

import { SHEET_MAX_WIDTH } from './dialog-actions';
import { DialogTitle } from './dialog-typography';
import { AppIcon } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';

// A 26px title centered beside the 44px close target adds 9px of its own.
// Start the header row at 11px to put the title line at the standard 20px inset.
export const DIALOG_HEADER_TOP = 'pt-[11px]';
// The title already has 9px below it inside the close button row.
export const DIALOG_HEADER_BOTTOM = 'pb-[6px]';

/** Decorative handle for bottom-aligned sheets. The shell owns top clearance. */
export function SheetHandle() {
  return <View accessible={false} aria-hidden pointerEvents="none" className="absolute inset-x-0 top-[10px] z-[10] items-center">
    <View testID="sheet-handle" className="h-[4px] w-[44px] rounded-[2px] bg-border" />
  </View>;
}

/** Utility-dialog close control. Disabled/dismissal policy remains with the caller. */
export function ModalCloseButton({ floating = false, disabled, accessibilityState, ...props }: Omit<PressableProps, 'children' | 'className'> & { floating?: boolean }) {
  const { colorScheme } = useTheme();
  const { width } = useWindowDimensions();
  const floatingPosition = width <= SHEET_MAX_WIDTH ? 'top-[18px]' : 'top-[26px]';
  return <Pressable accessibilityRole="button" accessibilityLabel="Close" {...props} disabled={disabled}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
    className={`modal-close-feedback menu-option-focus h-[44px] w-[44px] shrink-0 items-center justify-center rounded-control bg-transparent ${floating ? `absolute right-[8px] z-[10] ${floatingPosition}` : '-mr-[14px]'}`}>
    <AppIcon name="x" size={16} strokeWidth={3} color={Colors[colorScheme].text} />
  </Pressable>;
}

export function ModalEyebrow(props: TextProps) {
  return <Text {...props} className="font-pp-medium text-[11px] tracking-[2px] text-text-muted" />;
}

// nw-keep(forwarded-style-contract): modal titles preserve test IDs and text accessibility props.
export function ModalTitle(props: TextProps) {
  return <DialogTitle {...props} className="w-full pr-[36px]" />;
}
/** Formatting and fee/quote semantics belong to the caller, including unknown values. */
export function SummaryRow({ label, children, ...props }: ViewProps & { label: ReactNode; children: ReactNode }) {
  return <View {...props} className="w-full flex-row flex-wrap items-center justify-between gap-[8px]">
    <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">{label}</Text>
    {children}
  </View>;
}
