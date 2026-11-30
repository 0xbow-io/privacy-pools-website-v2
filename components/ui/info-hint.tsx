// nw-keep(data-color): shared secondary theme token is passed into the AppIcon SVG color sink.
import { AppIcon } from './app-icon';
import { HoverHint } from './hover-hint';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';

/** Shared information trigger; HoverHint owns positioning, keyboard and touch behavior. */
export function InfoHint({ hint, size = 16, testID, accessibilityLabel }: { hint: string; size?: number; testID?: string; accessibilityLabel?: string }) {
  const { colorScheme } = useTheme();
  return <HoverHint hint={hint} wrap testID={testID} accessibilityLabel={accessibilityLabel}>
    <AppIcon name="info-circle-filled" size={size} color={Colors[colorScheme].textSecondary} />
  </HoverHint>;
}
