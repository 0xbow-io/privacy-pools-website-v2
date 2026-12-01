import { NOTIFICATIONS_SHEET_MAX_WIDTH } from '@/services/notifications-param';
import { CompactTransactionList } from '@/components/pools/compact-transaction-list';
import { EMPTY_STATE_COPY } from '@/constants/empty-state-copy';
import { useActivityPending } from '@/hooks/use-activity-pending';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { InlineAction } from './inline-action';
import { UtilityIconButton, MenuSurface } from '@/components/ui/menu-controls';
import { AppIcon } from '@/components/ui/app-icon';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';

import { useRouter } from 'expo-router';
import { useTheme } from '@/components/theme-provider';
import { usePools } from '@/components/pools-provider';
import { useMyTransactionOwnership } from '@/hooks/use-my-transaction-ownership';
import { mergeMyTransactions } from '@/services/transfer-direction';
import { Colors } from '@/constants/theme';
import { BottomSheet } from '@/components/ui/bottom-sheet';
import { getUiParam, subscribeUiUrl, notifyUiUrl, retireUiParamEntry, setUiParamEntry } from '@/components/ui-url-events';


// 'fixed' is a web-only CSS position (needed to cover the viewport from inside
// the header); native falls back to absolute fill.
const OVERLAY_POSITION: ViewStyle = Platform.OS === 'web'
  ? ({ position: 'fixed' } as unknown as ViewStyle)
  : { position: 'absolute' };

function NotificationListStatus() {
  const pending = useActivityPending();
  const { colorScheme } = useTheme();
  if (pending) return <SkeletonGroup label="Loading notifications" className="items-center gap-[8px] py-[28px]">
    <View aria-hidden className="h-[20px] w-[20px] shrink-0" />
    <View className="min-h-[18px] justify-center"><Skeleton width={144} height={10} /></View>
  </SkeletonGroup>;
  return (
    <View className="items-center gap-[8px] py-[28px]">
      <AppIcon name="leaf" size={20} color={Colors[colorScheme].textMuted} />
      <Text className="min-h-[18px] px-[20px] text-center font-pp-regular text-[12.5px] leading-[18px] text-text-muted">{EMPTY_STATE_COPY.notifications}</Text>
    </View>
  );
}

function ActivityLink({ onPress }: { onPress: () => void }) {
  return <InlineAction onPress={onPress} accessibilityLabel="View full activity" testID="notifications-view-activity" secondary
    trailing={<Text accessible={false} className="hidden min-[360px]:flex font-pp-sans text-[16px] leading-[18px] text-text-secondary">→</Text>}>
    View activity
  </InlineAction>;
}

function useNotifications() {
  const { data } = usePools();
  const { filterMineEvents, notesByChain } = useMyTransactionOwnership();
  // "Mine" is the SAME ownership and lineage merge as My Transactions
  // (hooks/use-my-transaction-ownership.ts): notes on every chain claim rows,
  // a key session without a wallet address is not empty, and a fresh own
  // deposit the feed has not indexed yet stays listed (codex, 2026-09-04).
  const mine = useMemo(
    () => mergeMyTransactions(
      filterMineEvents(data.transactions, { internalTxHashes: data.internalTxHashes, spendClassificationPending: data.spendClassificationPending }),
      data.lineageRows,
      data.anchorTxHashes,
    ),
    [filterMineEvents, data.transactions, data.lineageRows, data.anchorTxHashes, data.internalTxHashes, data.spendClassificationPending],
  );

  return { notesByChain, rows: mine.slice(0, 8), hasPending: mine.some(tx => tx.status === 'pending') };
}

type NotificationListProps = Pick<ReturnType<typeof useNotifications>, 'rows' | 'notesByChain'>;

function NotificationList({ rows, notesByChain, beforeNavigate }: NotificationListProps & { beforeNavigate: () => void }) {
  return rows.length
    ? <CompactTransactionList rows={rows} notesByChain={notesByChain} beforeNavigate={beforeNavigate} />
    : <NotificationListStatus />;
}

/**
 * Personal transaction updates only, using the same ownership rules as
 * My transactions. Protocol-wide activity belongs on Explore.
 * Pending items wear the amber dot on the bell so "is my deposit in yet?"
 * never needs a page hunt.
 */
export function NotificationCenter() {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { rows, notesByChain, hasPending } = useNotifications();
  const [localOpen, setOpen] = useState(false);

  // New designs on a phone present the bell as a bottom sheet rather than a
  // dropdown pinned under a 28px icon: at 390px the dropdown had to be dragged
  // 60px off-anchor to fit, and a sheet is the idiom the rest of this app's
  // mobile surfaces already use.
  const asSheet = width <= NOTIFICATIONS_SHEET_MAX_WIDTH;
  const sheetOpen = useSyncExternalStore(subscribeUiUrl, () => getUiParam('notifications') === '1', () => false);
  const open = Platform.OS === 'web' && asSheet ? sheetOpen : localOpen;

  return (
    <View className="relative z-[99999]">
      <UtilityIconButton
        onPress={() => {
          if (Platform.OS !== 'web') { setOpen(v => !v); return; }
          if (asSheet) {
            // Root-mounted (GlobalSheets) so it escapes the header's stacking
            // context — the bottom bar used to paint over it. State travels via
            // the URL, the same channel every other managed overlay uses.
            if (open) { retireUiParamEntry('notifications'); } else { setUiParamEntry('notifications', '1'); }
            notifyUiUrl();
            return;
          }
          setOpen((v) => !v);
        }}
        accessibilityRole="button"
        accessibilityLabel="Notifications"
        testID="notification-bell"
        hitSlop={6}

      >
        {/* nw-keep(data-color): bell glyph color (theme token) into the vector-icon sink */}
        <AppIcon name={open ? "bell-filled" : "bell"} size={20} color={colors.text} />
        {hasPending && <View className="absolute right-[3px] top-[2px] h-[9px] w-[9px] rounded-[5px] border-[1.5px] border-background bg-warning" />}
      </UtilityIconButton>

      {open && Platform.OS !== 'web' && <NotificationSheetView rows={rows} notesByChain={notesByChain} onClose={() => setOpen(false)} />}
      {open && Platform.OS === 'web' && !asSheet && (
        <>
          {/* nw-keep(platform-css): fixed on web / absolute on native to cover the viewport */}
          <Pressable className="inset-0 z-[99998]" style={OVERLAY_POSITION} onPress={() => setOpen(false)} />
          <MenuSurface className="absolute right-0 top-full z-[99999] mt-[8px] max-h-[460px] w-[360px] overflow-hidden">
            <View className="flex-row items-center justify-between px-[16px] pb-[8px] pt-[14px]">
              <Text className="font-pp-semi-bold text-[15px] text-text">Notifications</Text>
              <ActivityLink onPress={() => { setOpen(false); router.push('/transactions'); }} />
            </View>
            <ScrollView className="grow-0" contentContainerClassName="px-[14px] pt-[2px] pb-[8px]">
              <NotificationList rows={rows} notesByChain={notesByChain} beforeNavigate={() => setOpen(false)} />
            </ScrollView>
          </MenuSurface>
        </>
      )}
    </View>
  );
}

/**
 * The notification list as a bottom sheet, for mobile in the new designs.
 *
 * Rendered by GlobalSheets at the app ROOT, never from the header: a sheet
 * nested in the header is confined to that stacking context, which is exactly
 * how the bottom bar ended up painting over it. Chrome comes from the shared
 * <BottomSheet>, so it drags, scrims and closes like every other sheet.
 */
export function NotificationsSheet({ onClose }: { onClose: () => void }) {
  const { rows, notesByChain } = useNotifications();
  return <NotificationSheetView rows={rows} notesByChain={notesByChain} onClose={onClose} />;
}

function NotificationSheetView({ onClose, rows, notesByChain }: NotificationListProps & { onClose: () => void }) {
  const router = useRouter();
  const closeForNavigation = () => {
    retireUiParamEntry('notifications', { followedByAction: true });
    onClose();
  };

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title="Notifications"
      headerRight={<ActivityLink onPress={() => { closeForNavigation(); router.replace('/transactions'); }} />}
      testID="notification-sheet"
      dragTestID="notification-drag-area"
      closeTestID="notification-sheet-close"
      bodyContentClassName="px-[14px] pb-[24px] pt-[4px]"
    >
      <NotificationList rows={rows} notesByChain={notesByChain} beforeNavigate={closeForNavigation} />
    </BottomSheet>
  );
}
