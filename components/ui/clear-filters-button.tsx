import { InlineAction } from './inline-action';

/** Secondary reset action: quiet at rest, clear pointer and touch feedback. */
export function ClearFiltersButton({ onPress, testID, toolbar, short }: { onPress: () => void; testID?: string; toolbar?: boolean; short?: boolean }) {
  return <InlineAction toolbar={toolbar} compact={toolbar} secondary={toolbar} onPress={onPress} testID={testID} accessibilityLabel="Clear filters">{short ? 'Clear' : 'Clear filters'}</InlineAction>;
}
