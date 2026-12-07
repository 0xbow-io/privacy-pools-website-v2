import { buttonSurface, buttonInk, BUTTON_LABEL, BUTTON_HEIGHT, STANDARD_BUTTON_FACE } from './action-card-styles';
import type { ReactNode } from 'react';
import { Pressable, Text, type PressableProps } from 'react-native';

/** Dialog primary, secondary and destructive controls share typography, hit area and disabled feedback. */
// nw-keep(forwarded-style-contract): preserve native props and caller handlers; one disabled state owns interaction and appearance.
export function DialogButton({ variant = 'secondary', inset = false, compact = false, leading, children, disabled = false, accessibilityState, className = '', ...props }: Omit<PressableProps, 'children'> & {
  variant?: 'primary' | 'secondary' | 'danger'; inset?: boolean; compact?: boolean; leading?: ReactNode; children: ReactNode; className?: string;
}) {
  return <Pressable accessibilityRole="button" hitSlop={6} {...props} disabled={disabled}
    accessibilityState={{ ...accessibilityState, disabled: !!disabled }}
    className={`${compact ? `${BUTTON_HEIGHT} px-[12px]` : STANDARD_BUTTON_FACE} min-w-0 flex-row items-center justify-center gap-[8px] rounded-control ${buttonSurface(variant, !!disabled, inset)} ${className}`}>
    {leading}
    <Text className={`shrink text-center ${compact ? 'font-pp-sans-semi-bold text-[14px] leading-[20px]' : BUTTON_LABEL} ${buttonInk(variant, !!disabled)}`}>{children}</Text>
  </Pressable>;
}
