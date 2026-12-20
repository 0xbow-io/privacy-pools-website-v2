import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';
import { usePoolSession } from '@/hooks/use-pool-session';
import { useMeasuredWidth } from '@/hooks/use-measured-width';
import { memo, useMemo } from 'react';
import { Text, View } from 'react-native';
import { CardHeading, Card, CARD_CONTENT_INSET, LedgerHeadingRow } from '@/components/ui/card';
import { Transactions } from '@/components/pools/transactions';
import { EmptyBalance } from '@/components/pools/empty-balance';
import { MyPrivacyPools } from '@/components/pools/my-privacy-pools';
import { EmptyTransactionHeader, myPoolsCardInset, myPoolsCardPadding } from '@/components/pools/my-pools-card-layout';
import { useLayoutWidth } from '@/components/home/explore-panel-context';
import { PaymentRequestsCard } from '@/components/payment-requests-card';
import { LedgerMessage } from '@/components/ui/account-empty-row';
import { EmptyTransactionRow } from '@/components/pools/my-pools-onboarding';

/** Which exploratory surface the user asked for. */
/**
 * The panel's surfaces. 'pools' is gone: the pool directory it showed
 * (Available assets + All pools) duplicated the /explore page, which carries
 * the same list plus the protocol figures — so /explore is the one "explore"
 * surface now and the panel keeps only the two personal ones.
 */
export type DrawerSection = 'activity' | 'mine';

/**
 * The ONLY accepted `?panel=` values. Home and the mobile bar must agree on
 * this: Home validated the value before rendering a drawer while the bar
 * treated any non-empty string as "a sheet is open", so `/?panel=bogus` showed
 * no drawer AND hid the bottom bar, leaving no navigation at all.
 */
export const PANEL_PARAMS: Record<string, DrawerSection> = {
  balances: 'mine',
  activity: 'activity',
};

/** Parse a raw `?panel=` value, returning null for anything unrecognised. */
export function parsePanelParam(raw: string | null | undefined): DrawerSection | null {
  if (!raw) return null;
  return PANEL_PARAMS[raw] ?? null;
}

export const PANEL_TITLES: Record<DrawerSection, string> = {
  activity: 'Activity',
  mine: 'My balances',
};

/**
 * The data itself, with no shell around it.
 *
 * Exactly one copy of this feeds all three presentations — the desktop split
 * column, the mobile bottom sheet, and (via the same children) any future
 * surface. The shell owns geometry and animation; this owns content. That
 * split is what keeps "data fetching decoupled from the layout shell": every
 * component below fetches through its own provider/hook, so moving between
 * split screen and sheet re-parents them without touching a request.
 */
export function PanelSections({ section, onClose }: { section: DrawerSection; onClose: () => void }) {
  return (
    <>
      {section === 'activity' && <Transactions />}
      {section === 'mine' && <View className="gap-[24px]">
        <MyPoolsSections />
        <PaymentRequestsCard surface="page" hideWhenEmpty onNavigateAway={onClose} />
      </View>}
    </>
  );
}

/** The account's permanent card stack, also reused by legacy balance routes. */
export const MyPoolsSections = memo(function MyPoolsSections({ disconnected = false }: { disconnected?: boolean }) {
  const { isConnected } = useMultiChainWallet();
  const { sessionAddress, identityMode, isInitializing, sessionResuming } = usePoolSession();
  const visitor = !isConnected && !sessionAddress && identityMode !== 'key' && !isInitializing && !sessionResuming;
  return (
    <View className="gap-[24px]">
      {disconnected ? <EmptyBalance state="visitor" /> : <MyPrivacyPools />}
      <MyTransactionsSection visitor={disconnected || visitor} />
    </View>
  );
});

/** Personal activity stays visible beside the balances it explains. */
export function MyTransactionsSection({ visitor = false, portfolio = false }: { visitor?: boolean; portfolio?: boolean } = {}) {
  const accountEmptyState = visitor ? (
    <LedgerMessage>Connect your wallet to see your transactions.</LedgerMessage>
  ) : null;
  const availableWidth = useLayoutWidth();
  const { width, ref, onLayout } = useMeasuredWidth(availableWidth);
  const inset = portfolio ? CARD_CONTENT_INSET : myPoolsCardInset(width);
  const { width: contentWidth, ref: contentRef, onLayout: measureContent } = useMeasuredWidth(width - 2 * myPoolsCardPadding(width).pixels);
  return (
    <Card noPadding testID="my-transactions-card" ref={ref} onLayout={onLayout} className="z-[101]" overflowVisible>
      <View className={`${inset} pb-[12px]`}>
        <View ref={contentRef} onLayout={measureContent}>
          {accountEmptyState ? <>
            <LedgerHeadingRow><CardHeading title="My transactions" /></LedgerHeadingRow>
            <EmptyTransactionHeader width={contentWidth} outset={portfolio} />
            {accountEmptyState}
          </> : <Transactions contentWidth={contentWidth} outsetEmptyHeader={portfolio} mode="full" embedded compactMyPools hideScopeToggle hideSignIn
            heading={<CardHeading title="My transactions" />}
            emptyState={<EmptyTransactionRow scope="mine" layout="text" />} />}
        </View>
      </View>
    </Card>
  );
}

/**
 * Empty-state copy for the split column while nothing is selected. Kept out of
 * PanelSections so the sheet never shows it (the sheet is always opened by an
 * explicit tap).
 */
export function PanelHeading({ section }: { section: DrawerSection }) {
  const subtitle = useMemo(() => {
    switch (section) {
      case 'activity':
        return 'Every deposit, transfer and withdrawal on this account.';
      case 'mine':
        return 'What you hold inside the pools right now.';
    }
  }, [section]);

  return (
    <View className="gap-[3px]">
      <Text className="font-pp-sans-semi-bold text-[19px] text-text">{PANEL_TITLES[section]}</Text>
      <Text className="font-pp-sans text-[12.5px] text-text-secondary">{subtitle}</Text>
    </View>
  );
}
