import { SHEET_MAX_WIDTH } from './dialog-actions';
import type { ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { AssetIdentity, AssetValue, MetricLabel } from './asset-ledger';
import { PENDING_BALANCE_HINT } from '@/services/funds-state';
import { cardAmount } from '@/services/my-pools-display';

type PendingHolding = {
  id: string; symbol: string; name: string; chain: string; chainId: number;
  quantity: string; usd: string; onPress: () => void;
};

function HoldingRow({ row, dense }: { row: PendingHolding; dense: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`View pending ${row.name} pool on ${row.chain}`}
      onPress={row.onPress} className="interaction-surface -mx-[12px] min-h-[44px] flex-row items-center justify-between gap-[8px] rounded-control px-[12px] py-[6px]">
      <AssetIdentity dense={dense} symbol={row.symbol} name={row.name} chainId={row.chainId} chain={row.chain} />
      <AssetValue dense={dense} quantity={cardAmount(row.quantity)} value={cardAmount(row.usd)} />
    </Pressable>;
}

export function PendingHoldings({ rows, registrationRows = [], headerAction, testID, dense = false, children }: {
  rows: PendingHolding[]; registrationRows?: PendingHolding[]; headerAction?: ReactNode;
  testID: string; dense?: boolean; children?: ReactNode;
}) {
  const phone = useWindowDimensions().width <= SHEET_MAX_WIDTH;
  if (!rows.length && !registrationRows.length && !headerAction && !children) return null;
  return <View testID={testID} className="mt-[8px] gap-[6px] border-t border-border pt-[12px]">
    {(!!headerAction || !!registrationRows.length || !!children) && <View className="flex-row items-center justify-between gap-[8px]">
      <MetricLabel sectionHeading={phone} dense={dense}>Registration required</MetricLabel>
      {!!headerAction && <View className="-mr-[9px]">{headerAction}</View>}
    </View>}
    {registrationRows.map(row => <HoldingRow key={row.id} row={row} dense={dense} />)}
    {children}
    {!!rows.length && <MetricLabel sectionHeading={phone} dense={dense} hint={PENDING_BALANCE_HINT}>{phone ? 'Pending' : 'Awaiting approval'}</MetricLabel>}
    {rows.map(row => <HoldingRow key={row.id} row={row} dense={dense} />)}
  </View>;
}
