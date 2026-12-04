import { FilterIndicator } from '@/components/ui/selector-trigger';
import { forwardRef } from 'react';
import { Pressable, Text, View, type PressableProps } from 'react-native';

type Props = Omit<PressableProps, 'children' | 'className'> & {
  className?: string;
  label: string;
  expanded: boolean;
  active?: boolean;
  alignEnd?: boolean;
};

export const DisclosureButton = forwardRef<View, Props>(function DisclosureButton({
  label, expanded, active, alignEnd, className = '', ...props
}, ref) {
  // nw-keep(forwarded-style-contract): preserve native Pressable props and caller styles.
  return <Pressable {...props} ref={ref} accessibilityRole="button" accessibilityLabel={props.accessibilityLabel ?? label}
    className={`interaction-control interaction-focus-border h-[34px] flex-row items-center justify-center gap-[6px] rounded-control border border-transparent px-[8px] active:bg-control-pressed ${active ? 'bg-surface-raised' : 'bg-transparent'} ${alignEnd ? '-mr-[9px]' : ''} ${className}`}>
    <Text className="font-pp-sans-medium text-[15px] leading-[20px] text-text-secondary">{label}</Text>
    <FilterIndicator expanded={expanded} />
  </Pressable>;
});
