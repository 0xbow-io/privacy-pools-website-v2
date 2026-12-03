import { useTheme } from '@/components/theme-provider';
import { ChartPillInk, Colors, YieldColors } from '@/constants/theme-data';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';

/**
 * The one status pill: transaction status, ASP verdict, funds state, payment
 * request state, pending balance and yield rates all render through it, so
 * they share one size, shape and type. The tone carries the meaning; 'neutral'
 * sits on a card, 'neutral-inset' on a surface already tinted secondary (the
 * View Details hero).
 */
export type PillTone = 'chart-yield' | 'yield' | 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'neutral-inset';

const TONE: Record<PillTone, { bg: string; fg: string }> = {
  'chart-yield': { bg: '', fg: '' },
  yield: { bg: '', fg: '' },
  info: { bg: 'bg-accent-soft', fg: 'text-button-action-pressed dark:text-accent' },
  success: { bg: 'bg-success-bg', fg: 'text-success' },
  warning: { bg: 'bg-warning-bg', fg: 'text-warning' },
  danger: { bg: 'bg-danger-bg', fg: 'text-danger' },
  neutral: { bg: 'bg-background-secondary', fg: 'text-text-secondary' },
  'neutral-inset': { bg: 'bg-background', fg: 'text-text-muted' },
};

/** Size for an icon placed in a pill's `trailing` slot. */
export const PILL_ICON_SIZE = 12;

export function Pill({ tone, label, trailing, testID, compact = false }: { compact?: boolean; tone: PillTone; label: string; trailing?: ReactNode; testID?: string }) {
  const { bg, fg } = TONE[tone];
  const { colorScheme } = useTheme();
  const yieldColor = YieldColors[colorScheme];
  const chart = tone === 'chart-yield';
  const palette = Colors[colorScheme];
  const tint = chart ? palette.buttonAction : tone === 'yield' ? yieldColor : undefined;
  const tintAlpha = !chart ? '1A' : colorScheme === 'dark' ? '2E' : '33';
  const ink = chart ? ChartPillInk[colorScheme] : tone === 'yield' ? yieldColor : undefined;
  return (
    <View className={`flex-row items-center gap-[4px] rounded-control ${compact ? 'px-[8px] py-[2px]' : chart ? 'px-[12px] py-[5px] max-[540px]:py-[6px]' : 'px-[10px] py-[4px]'} ${bg}`} testID={testID} style={/* nw-keep(data-color): Shared yield palette resolves the current color scheme. */ tint ? { backgroundColor: `${tint}${tintAlpha}` } : undefined}>
      <Text numberOfLines={1} style={/* nw-keep(data-color): Shared yield palette resolves the current color scheme. */ ink ? { color: ink } : undefined} className={`${chart ? 'font-pp-sans-semi-bold' : 'font-pp-sans-medium'} ${chart && !compact ? 'text-[13px] leading-[18px]' : 'text-[12px] leading-[16px]'} ${fg}`}>
        {label}
      </Text>
      {trailing}
    </View>
  );
}
