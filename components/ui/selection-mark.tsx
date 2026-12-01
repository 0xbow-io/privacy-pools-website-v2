import { View } from 'react-native';
import { AppIcon } from './app-icon';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

/** Bold square selection mark. Its parent owns the checkbox role and hit target. */
export function SelectionMark({ selected }: { selected: boolean }) {
  const { colorScheme } = useTheme();
  return <View accessible={false} className={`h-[20px] w-[20px] shrink-0 items-center justify-center rounded-[4px] border-2 ${selected ? 'border-button-action bg-button-action' : 'border-control-border bg-control-surface'}`}>
    {/* nw-keep(data-color): check stroke uses the primary action foreground token. */}
    {selected && <AppIcon name="check" size={14} strokeWidth={3.5} color={Colors[colorScheme].buttonActionText} />}
  </View>;
}
