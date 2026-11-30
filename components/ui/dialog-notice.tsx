import { DialogText, DialogTextToneContext } from './dialog-typography';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { AppIcon } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';

/** One contextual notice per task, with a semantic surface and matching icon. */
export function DialogNotice({ tone = 'neutral', title, children, testID, className = '' }: {
  tone?: 'neutral' | 'warning' | 'danger' | 'success'; title?: string; testID?: string; children: ReactNode; className?: string;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const surface = {
    neutral: 'bg-background-secondary',
    warning: 'bg-notice-warning-bg',
    danger: 'bg-notice-danger-bg',
    success: 'bg-notice-success-bg',
  }[tone];
  return <View testID={testID} accessibilityRole={tone === 'danger' ? 'alert' : undefined}
    className={`flex-row items-start gap-[12px] rounded-inner p-[14px] ${surface} ${className}`}>
    {/* nw-keep(data-color): semantic status color belongs to the icon sink. */}
    <View className="h-[20px] w-[20px] shrink-0 items-center justify-center">
    <AppIcon name={tone === 'danger' || tone === 'warning' ? 'alert-triangle' : tone === 'success' ? 'check' : 'info-circle'} size={18} strokeWidth={2.5} color={tone === 'neutral' ? colors.textSecondary : colors[tone]} />
    </View>
    <View className="min-w-0 flex-1 gap-[4px]">
      {title && <DialogText tone="default" weight="semibold">{title}</DialogText>}
      <DialogTextToneContext.Provider value={title ? 'secondary' : 'default'}>{children}</DialogTextToneContext.Provider>
    </View>
  </View>;
}
