import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatUnits } from 'viem';
import type { Transaction } from '@/components/pools-provider';
import { CompactLedgerQuantity, CompactSwapAmounts } from '@/components/ui/asset-ledger';
import { getTokenMetadata } from '@/config/tokens';
import { useBalanceDisplay } from '@/hooks/use-balance-display';
import { myPoolsTransactionTitle, transactionLedgerStatus } from '@/services/my-pools-display';
import { rowTypeLabel } from '@/services/row-type-label';
import { consolidationHeadline } from '@/services/self-transfer-row';
import { isSwapRow, swapLegTexts, swapOutputDepositView } from '@/services/swap-rows';
import { claimedNetAmount } from '@/services/transfer-direction';
import { PoolAssetLink } from './pool-asset-link';
import { TransactionStatusMark } from './transaction-status-mark';
import { computeFullySpentDepositTxs, isDepositFullySpentByTxHash, TransactionDetailModal } from './transactions';

function relativeAge(timestamp: number, now: number) {
  // Provider timestamps are milliseconds. Older entries may still use seconds.
  const ms = timestamp > 1_000_000_000_000 ? timestamp : timestamp * 1000;
  const elapsed = Math.max(0, now - ms);
  const [unit, suffix] = elapsed < 60_000 ? [1000, 's'] as const
    : elapsed < 3_600_000 ? [60_000, 'm'] as const
    : elapsed < 86_400_000 ? [3_600_000, 'h'] as const : [86_400_000, 'd'] as const;
  const value = Math.max(1, Math.floor(elapsed / unit));
  return { label: `${value}${suffix} ago`, nextChange: ms + (value + 1) * unit };
}

type CompactRowProps = {
  tx: Transaction; age: string; fullySpent: boolean;
  onOpen: (tx: Transaction) => void; beforeNavigate?: () => void;
};

const CompactRow = memo(function CompactRow({ tx, age, fullySpent, onOpen, beforeNavigate }: CompactRowProps) {
  const balanceDisplay = useBalanceDisplay(tx.chainId);
  // A claimed payment shows what reached the balance, as My transactions does (DEV-621).
  const claimNet = (() => {
    if (!tx.claimTxHash) return null;
    try { return claimedNetAmount(tx, BigInt(tx.rawAmount)); } catch { return null; }
  })();
  const shownAmount = claimNet != null ? formatUnits(claimNet, getTokenMetadata(tx.tokenAddress, tx.chainId).decimals ?? 18) : tx.tokenAmount;
  const amountView = balanceDisplay(shownAmount, tx.asset, tx.chainId, tx.tokenAddress);
  const legs = swapLegTexts(tx, leg => balanceDisplay(leg.tokenAmount, leg.asset, leg.chainId, leg.tokenAddress).text);
  const title = myPoolsTransactionTitle(rowTypeLabel(tx));
  return <View testID="compact-transaction-row" className="transaction-ledger-row relative -mx-[8px] flex-row items-center gap-[4px] min-[360px]:gap-[8px] rounded-control px-[10px] py-[8px]">
    <Pressable accessibilityRole="button" accessibilityLabel={`View details for ${title} on ${tx.chain}, ${age}`}
      onPress={() => onOpen(tx)} className="interaction-surface absolute inset-0 rounded-control" />
    <PoolAssetLink asset={tx.asset} chainId={tx.chainId} beforeNavigate={beforeNavigate} />
    <View pointerEvents="none" className="min-w-0 flex-1 gap-[2px]">
      <Text numberOfLines={2} className="font-pp-sans-medium text-[14px] leading-[18px] text-text">{title}</Text>
      <Text numberOfLines={1} className="font-pp-sans text-[12px] leading-[16px] text-text-secondary">{age} · {tx.chain}</Text>
    </View>
    <View pointerEvents="box-none" className="w-[96px] min-w-0 min-[360px]:w-[120px]">
      {legs ? <CompactSwapAmounts from={legs.from} to={legs.to} />
        : <View className="flex-row flex-wrap items-center gap-[2px] pl-[22px]">
          <CompactLedgerQuantity amount={consolidationHeadline(tx) ?? amountView.text} />

        </View>}
    </View>
    <TransactionStatusMark status={transactionLedgerStatus(tx, fullySpent)} />
  </View>;
});

export function CompactTransactionList({ rows, notesByChain, beforeNavigate }: { rows: Transaction[]; notesByChain: ReadonlyMap<number, readonly unknown[]>; beforeNavigate?: () => void }) {
  const [now, setNow] = useState(Date.now);
  const ages = rows.map(tx => relativeAge(tx.timestamp, now));
  const nextChange = Math.min(...ages.map(age => age.nextChange));
  useEffect(() => {
    if (!Number.isFinite(nextChange)) return;
    // Most entries are days old. Wake when a visible label changes.
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(nextChange - Date.now(), 86_400_000)));
    return () => clearTimeout(timer);
  }, [nextChange, now]);
  const [selected, setSelected] = useState<Transaction | null>(null);
  const spent = useMemo(() => computeFullySpentDepositTxs(notesByChain), [notesByChain]);
  return <>
    {rows.map((tx, index) => <CompactRow key={`${tx.chainId}:${tx.type}:${tx.txHash}:${tx.id}`}
      tx={tx} age={ages[index].label} fullySpent={isDepositFullySpentByTxHash(isSwapRow(tx) ? swapOutputDepositView(tx) : tx, spent)}
      onOpen={setSelected} beforeNavigate={beforeNavigate} />)}
    {selected && <TransactionDetailModal tx={selected} onClose={() => setSelected(null)}
      onCloseForAction={() => { setSelected(null); beforeNavigate?.(); }} />}
  </>;
}
