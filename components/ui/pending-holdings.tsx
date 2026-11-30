import { Pressable, View } from 'react-native';
import { AssetIdentity, AssetValue, MetricLabel } from './asset-ledger';
import { PENDING_BALANCE_HINT } from '@/services/funds-state';
import { cardAmount } from '@/services/my-pools-display';

type PendingHolding = {
  id: string; symbol: string; name: string; chain: string; chainId: number;
  quantity: string; usd: string; onPress: () => void;
};

export function PendingHoldings({ rows, testID, dense = false }: { rows: PendingHolding[]; testID: string; dense?: boolean }) {
  if (!rows.length) return null;
  return <View testID={testID} className="mt-[8px] gap-[6px] border-t border-border pt-[12px]">
    <MetricLabel dense={dense} hint={PENDING_BALANCE_HINT} hintLabel="About pending funds">Pending</MetricLabel>
    {rows.map(row => <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`View pending ${row.name} pool on ${row.chain}`}
      onPress={row.onPress} className="interaction-surface -mx-[12px] min-h-[44px] flex-row items-center justify-between gap-[8px] rounded-control px-[12px] py-[6px]">
      <AssetIdentity dense={dense} symbol={row.symbol} name={row.name} chainId={row.chainId} chain={row.chain} />
      <AssetValue dense={dense} quantity={cardAmount(row.quantity)} value={cardAmount(row.usd)} />
    </Pressable>)}
  </View>;
}
