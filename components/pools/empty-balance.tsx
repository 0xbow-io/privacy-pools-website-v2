import { View } from 'react-native';
import { useLayoutWidth } from '@/components/home/explore-panel-context';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { CardHeading, Card, LedgerHeadingRow } from '@/components/ui/card';
import { BALANCE_LEDGER_MIN_WIDTH, MyPoolsBalanceColumns, PrivateBalanceTotal, myPoolsCardInset } from './my-pools-card-layout';
import { ArrowAction } from '@/components/ui/card-action';
import { MoveFromV1Action } from './move-from-v1-action';
import { DisconnectedAccountRow, PrivacyPoolsSteps, useStartShielding } from './my-pools-onboarding';

export function EmptyBalance({ state }: { state: 'visitor' | 'onboarding' }) {
  const startShielding = useStartShielding();
  const { width, ref, onLayout } = useMeasuredWidth(useLayoutWidth());
  const visitor = state === 'visitor';
  if (!visitor) {
    const inset = myPoolsCardInset(width);
    return <View ref={ref} onLayout={onLayout} className="gap-[16px]">
      <Card noPadding testID="private-balance-card" className={`${inset} pb-[16px]`}>
        <LedgerHeadingRow keepActionsInline><CardHeading title="My private balance" /><MoveFromV1Action /></LedgerHeadingRow>
        <View className="items-start gap-[12px] pb-[20px]">
          <PrivateBalanceTotal>$0.00</PrivateBalanceTotal>
          <ArrowAction primary label="Shield your first asset" testID="shield-first" onPress={startShielding} />
        </View>
        <PrivacyPoolsSteps compact={width < 640} />
      </Card>
    </View>;
  }
  return <Card noPadding ref={ref} onLayout={onLayout} testID="private-balance-card" className={`${myPoolsCardInset(width)} pb-[12px]`}>
    <LedgerHeadingRow keepActionsInline><CardHeading title="My private balance" /><MoveFromV1Action /></LedgerHeadingRow>
    {width >= BALANCE_LEDGER_MIN_WIDTH && <MyPoolsBalanceColumns />}
    <DisconnectedAccountRow description="Connect your wallet to see your shielded assets."
      testID="empty-balance-row" actionID="balance-connect" />
  </Card>;
}
