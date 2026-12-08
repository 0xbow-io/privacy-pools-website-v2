import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { AppIcon } from './app-icon';

export function rowMenuTriggerClass(open: boolean) {
  return `interaction-control h-[32px] w-[32px] shrink-0 items-center justify-center rounded-control active:bg-control-pressed ${open ? 'bg-surface-raised' : 'bg-transparent'}`;
}

export function RowMenuIcon() {
  const { colorScheme } = useTheme();
  // nw-keep(data-color): the SVG dots take the current theme foreground.
  return <AppIcon name="dots" size={20} strokeWidth={2} color={Colors[colorScheme].textSecondary} />;
}
