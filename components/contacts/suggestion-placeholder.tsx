import { View } from 'react-native';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';

/** The initial and two text lines occupy the same slots as a contact suggestion. */
export function SuggestionPlaceholder({ label }: { label: string }) {
  return <SkeletonGroup label={label} className="min-h-[32px] flex-row items-center gap-[10px]">
    <View aria-hidden className="h-[30px] w-[30px] shrink-0" />
    <View className="gap-[4px]"><Skeleton width={100} height={14} /><Skeleton width={80} height={10} /></View>
  </SkeletonGroup>;
}
