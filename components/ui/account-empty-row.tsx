import { Text, View } from 'react-native';
import { AppIcon, type IconName as AppIconName } from './app-icon';
import { ArrowAction } from './card-action';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

export function LedgerMessage({ children }: { children: string }) {
  return <View className="min-h-[100px] items-center justify-center px-[16px] py-[20px]">
    <Text className="text-center font-pp-sans text-[13px] leading-[18px] text-text-secondary">{children}</Text>
  </View>;
}

export type AccountEmptyLayout = 'compact' | 'text';

export function AccountEmptyRow({ icon, title, description, action, onPress, testID, actionID, primary = false, personal = true, layout = 'compact' }: {
  icon: AppIconName; title: string; description: string; action: string; onPress: () => void;
  testID: string; actionID: string; primary?: boolean; personal?: boolean; layout?: AccountEmptyLayout;
}) {
  const { colorScheme } = useTheme();
  // nw-keep(data-color): AppIcon receives the secondary theme ink for this account prompt.
  const mark = <AppIcon name={icon} size={20} color={Colors[colorScheme].textSecondary} />;
  const button = <ArrowAction primary={primary} label={action} testID={actionID} onPress={onPress} />;
  const centerText = layout === 'text';
  const heading = <Text className={`font-pp-sans-semi-bold text-[14px] leading-[20px] text-text ${centerText ? 'text-center' : ''}`}>{title}</Text>;
  const detail = <Text className={`font-pp-sans text-[13px] leading-[18px] text-text-secondary ${centerText ? 'text-center' : ''}`}>{description}</Text>;
  if (layout === 'compact') return <View testID={testID} className={`w-full flex-row flex-wrap items-center gap-x-[14px] gap-y-[9px] pt-[16px] ${personal ? 'pb-[12px]' : 'pb-[16px]'}`}>
    <View className="min-w-0 grow basis-[240px] flex-row items-center gap-[10px]">
      {mark}<View className="min-w-0 flex-1 gap-[3px]">{heading}{detail}</View>
    </View>
    <View className="ml-auto">{button}</View>
  </View>;
  return <View testID={testID} className="w-full min-h-[164px] min-[640px]:min-h-[208px] items-center justify-center gap-[14px] py-[20px]">
    <View className="items-center gap-[3px]">{heading}{detail}</View>
    {button}
  </View>;
}
