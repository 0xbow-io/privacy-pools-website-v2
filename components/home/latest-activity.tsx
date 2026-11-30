import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { AppIcon } from '@/components/ui/app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { usePools } from '@/components/pools-provider';
import { CompactTransactionList } from '@/components/pools/compact-transaction-list';
import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';
import { useMyTransactionOwnership } from '@/hooks/use-my-transaction-ownership';
import { mergeMyTransactions } from '@/services/transfer-direction';
import { withPublicSwapRows } from '@/services/swap-route-evidence';

/**
 * One quiet line of life under the action card: the latest event in the pool,
 * with a door into the full activity drawer. Keeps the home action-first
 * while proving the pool is breathing.
 */
export function LatestActivity({ onViewAll }: { onViewAll: () => void }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { width } = useWindowDimensions();
  const { data } = usePools();
  const { isConnected } = useMultiChainWallet();
  const { filterMineEvents, ownAddress, notesByChain } = useMyTransactionOwnership();

  // Signed in, this is YOUR activity — showing a stranger's deposits to someone
  // who has their own is noise. Signed out it stays the pool's pulse, which is
  // the point of the line then. "Mine" is the SAME ownership and lineage merge
  // as My Transactions (hooks/use-my-transaction-ownership.ts): a row that
  // table shows never drops out of this line at the ASP handoff (codex,
  // 2026-09-04).
  // A walletless account-key session is signed in too (ownAddress).
  const mine = isConnected || !!ownAddress;
  const source = mine
    ? mergeMyTransactions(
      filterMineEvents(data.transactions, { internalTxHashes: data.internalTxHashes, spendClassificationPending: data.spendClassificationPending }),
      data.lineageRows,
      data.anchorTxHashes,
    )
    : withPublicSwapRows(data.recentPublicTransactions ?? data.transactions, data.swapRouteKinds);
  // Mobile keeps the single compact line; anything wider shows the last 3.
  const txs = source.slice(0, width >= 640 ? 3 : 1);
  const linkLabel = mine ? 'My activity' : 'All activity';

  if (txs.length === 0) return null;

  return (
    <View className="w-full rounded-inner border border-border-light bg-surface-raised px-[14px]">
      <CompactTransactionList notesByChain={notesByChain} rows={txs} />
      <Pressable
        onPress={onViewAll}
        className="flex-row items-center justify-end gap-[2px] border-t border-border-light py-[10px]"
        accessibilityRole="button"
      >
        <Text className="font-pp-sans-semi-bold text-[12.5px] text-primary">{linkLabel}</Text>
        {/* nw-keep(data-color): chevron color is the primary theme token into the vector-icon sink */}
        <AppIcon name="chevron-right" size={13} color={colors.primary} />
      </Pressable>
    </View>
  );
}
