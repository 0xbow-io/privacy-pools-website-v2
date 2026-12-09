import { DialogText, DialogTextToneContext } from './dialog-typography';
import type { ReactNode } from 'react';
import { Text, View, type TextProps } from 'react-native';
import { AppIcon } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';

type Tone = 'neutral' | 'warning' | 'danger' | 'success';

function NoticeIcon({ tone, compact = false }: { tone: Tone; compact?: boolean }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const name = tone === 'neutral' ? 'info-circle' : tone === 'success' ? 'check' : 'alert-triangle';
  const color = tone === 'neutral' ? colors.textSecondary : compact && tone === 'danger' ? colors.actionDangerIcon : colors[tone];
  // nw-keep(data-color): the icon receives its semantic color from the current theme.
  return <AppIcon name={name} size={compact ? 16 : 18} strokeWidth={2.5} color={color} />;
}

const actionSurface = {
  neutral: 'bg-background-secondary',
  danger: 'bg-action-danger-bg',
  warning: 'bg-action-warning-bg',
  success: 'bg-action-success-bg',
};

export function ActionNotice({ tone = 'neutral', title, children, testID, className = '' }: {
  tone?: Tone; title?: string; children: ReactNode; testID?: string; className?: string;
}) {
  const icon = <NoticeIcon tone={tone} compact />;
  return <View testID={testID} accessibilityRole={tone === 'danger' ? 'alert' : undefined}
    className={`w-full rounded-inner px-[12px] py-[10px] ${actionSurface[tone]} ${title ? 'gap-[4px]' : 'flex-row items-start gap-[8px]'} ${className}`}>
    {title ? <View className="flex-row items-center gap-[6px]">
      {icon}
      <Text className="min-w-0 shrink font-pp-sans-semi-bold text-[14px] leading-[18px] text-text">{title}</Text>
    </View> : icon}
    <View className={`min-w-0 gap-[4px] ${title ? '' : 'flex-1'}`}>{children}</View>
  </View>;
}

export function ActionNoticeText({ className = '', ...props }: TextProps) {
  return <Text {...props} className={`font-pp-sans text-[13px] leading-[18px] text-text ${className}`} />;
}

/** One contextual notice per task, with a semantic surface and matching icon. */
export function DialogNotice({ tone = 'neutral', title, children, testID, className = '' }: {
  tone?: Tone; title?: string; testID?: string; children: ReactNode; className?: string;
}) {
  const surface = {
    neutral: 'bg-background-secondary',
    warning: 'bg-notice-warning-bg',
    danger: 'bg-notice-danger-bg',
    success: 'bg-notice-success-bg',
  }[tone];
  return <View testID={testID} accessibilityRole={tone === 'danger' ? 'alert' : undefined}
    className={`flex-row items-start gap-[12px] rounded-inner p-[14px] ${surface} ${className}`}>
    <View className="h-[20px] w-[20px] shrink-0 items-center justify-center">
      <NoticeIcon tone={tone} />
    </View>
    <View className="min-w-0 flex-1 gap-[4px]">
      {title && <DialogText tone="default" weight="semibold">{title}</DialogText>}
      <DialogTextToneContext.Provider value={title ? 'secondary' : 'default'}>{children}</DialogTextToneContext.Provider>
    </View>
  </View>;
}
