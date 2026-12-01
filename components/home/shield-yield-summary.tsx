import { Skeleton } from '@/components/ui/skeleton';
import { Text, View } from 'react-native';
import { formatApyPercent } from '@/services/share-yield';

export function ShieldYieldSummary({
  netApyPercent, loading, compact = false,
}: {
  netApyPercent: number | undefined;
  loading: boolean;
  /** Phone web: one short row; the rate's hint already says it is variable. */
  compact?: boolean;
}) {
  const unavailable = !loading && netApyPercent === undefined;
  return (
    <View className={`gap-[8px] pl-[2px] ${compact ? 'py-[2px]' : 'py-[6px]'}`} testID="shield-live-apy">
      <View className="flex-row flex-wrap items-center justify-between gap-[8px]">
        <Text className="font-pp-sans text-[14px] text-text-secondary">Yield while shielded</Text>
        <View className="flex-row items-center gap-[6px]">
          <View className="min-w-[112px] h-[28px] flex-row items-center justify-end gap-[5px]">
            <View className="relative min-w-[64px] h-[28px] items-end justify-center">
              {loading ? <Skeleton width={48} height={10} radius={5} accessibilityLabel="Loading live yield rate" /> : (
                <Text testID="shield-apy-value" accessibilityLabel={unavailable ? 'Yield rate unavailable' : undefined}
                  className={`font-pp-sans-medium text-[16px] leading-[28px] ${unavailable ? 'text-text-muted' : 'text-text'}`}>
                  {netApyPercent === undefined ? 'Unavailable' : `${formatApyPercent(netApyPercent)}%`}
                </Text>
              )}
            </View>
            <Text className="font-pp-sans text-[13px] leading-[20px] text-text-secondary">net APY</Text>
          </View>

        </View>
      </View>
    </View>
  );
}
