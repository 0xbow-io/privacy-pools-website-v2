import { FilterIndicator } from '@/components/ui/selector-trigger';
import { forwardRef } from 'react';
import { Pressable, Text, View, type PressableProps } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';

type Props = Omit<PressableProps, 'children' | 'className'> & {
  label: string;
  expanded: boolean;
  active?: boolean;
  alignEnd?: boolean;
};

export const DisclosureButton = forwardRef<View, Props>(function DisclosureButton({
  label, expanded, active, alignEnd, ...props
}, ref) {
  const { colorScheme } = useTheme();
  return <Pressable {...props} ref={ref} accessibilityRole="button" accessibilityLabel={props.accessibilityLabel ?? label}
    className={`interaction-control interaction-focus-border h-[34px] flex-row items-center justify-center gap-[6px] rounded-control border border-transparent px-[8px] active:bg-control-pressed ${active ? 'bg-surface-raised' : 'bg-transparent'} ${alignEnd ? '-mr-[9px]' : ''}`}>
    <Text className="font-pp-sans-medium text-[15px] leading-[20px] text-text-secondary">{label}</Text>
    <FilterIndicator expanded={expanded} size={16} color={Colors[colorScheme].textSecondary} />
  </Pressable>;
});
