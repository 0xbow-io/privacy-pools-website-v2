import { InlineAction } from './inline-action';

/** Secondary reset action: quiet at rest, clear pointer and touch feedback. */
export function ClearFiltersButton({ onPress, testID }: { onPress: () => void; testID?: string }) {
  return <InlineAction onPress={onPress} testID={testID} accessibilityLabel="Clear filters">Clear filters</InlineAction>;
}
