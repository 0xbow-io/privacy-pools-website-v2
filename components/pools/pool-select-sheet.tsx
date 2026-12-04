import { useMemo, useState } from 'react';
import { FlatList, Platform, Text, View } from 'react-native';
import { Modal } from '@/components/ui/modal';
import { PickerRow, PickerSheetFrame } from '@/components/ui/picker-sheet-frame';
import { FigureText } from '@/components/ui/share-figure';
import { SearchField } from '@/components/ui/form-controls';
import { AssetIdentity, MetricLabel } from '@/components/ui/asset-ledger';
import { NetworkFilter } from '@/components/ui/network-filter';
import { getChainConfig } from '@/config/chains';
import { poolDisplayLabel } from '@/config/pool-paths';
import type { PoolOption } from './pool-page-shared';

/** Public catalog only: no wallet discovery, price queries, or custom-token lookups. */
export function PoolSelectSheet({ pools, selectedId, onSelect, onClose }: { pools: PoolOption[]; selectedId: string; onSelect: (pool: PoolOption) => void; onClose: () => void }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [chainOpen, setChainOpen] = useState<string | null>(null);
  const catalog = useMemo(() => pools.map(pool => ({
    pool,
    name: poolDisplayLabel(pool.name, pool.chainId),
    chain: getChainConfig(pool.chainId)?.displayName ?? pool.chainKey,
  })), [pools]);
  const networks = useMemo(() => new Map(catalog.map(({ pool, chain }) => [pool.chainId, chain])), [catalog]);
  const query = search.trim().toLowerCase();
  const rows = useMemo(() => catalog.filter(({ pool, name, chain }) => (!selected.length || selected.includes(pool.chainId)) && (!query || `${name} ${chain}`.toLowerCase().includes(query))), [catalog, selected, query]);
  const dismiss = chainOpen ? () => setChainOpen(null) : onClose;
  return <Modal transparent visible animationType="none" onRequestClose={dismiss}>
    <PickerSheetFrame modalOwnsEscape title="Select a pool" closeLabel="Close pool selector" testID="pool-select-sheet" onClose={onClose} onEscape={dismiss}>
      <View className="z-[20] flex-row items-center gap-[8px] px-[16px] pb-[16px]">
        <SearchField picker className="min-w-0 flex-1" placeholder="Search pools" accessibilityLabel="Search pools" value={search} onChangeText={setSearch} onFocus={() => setChainOpen(null)} autoCapitalize="none" autoCorrect={false} autoFocus={Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches} />
        <NetworkFilter picker networks={networks} selected={selected} onChange={setSelected} open={!!chainOpen} onOpen={setChainOpen} />
      </View>
      <FlatList data={rows} keyExtractor={({ pool }) => pool.id} keyboardShouldPersistTaps="handled" className="flex-1" contentContainerClassName="px-[16px] pb-[16px]"
        ListHeaderComponent={<View className="flex-row items-center justify-between px-[12px] pb-[12px] pt-[4px]"><MetricLabel>Asset</MetricLabel><MetricLabel>Pool TVL</MetricLabel></View>}
        ListEmptyComponent={<Text className="px-[12px] py-[16px] font-pp-sans text-[14px] text-text-secondary">{query ? `No pool matches “${search.trim()}”.` : 'No pools on this chain.'}</Text>}
        renderItem={({ item: { pool, name, chain } }) => <PickerRow selected={pool.id === selectedId} accessibilityRole="button" accessibilityLabel={`Open ${name} pool on ${chain}`} accessibilityState={{ selected: pool.id === selectedId }} onPress={() => onSelect(pool)} testID={`pool-select-row-${pool.id}`}>
          <View pointerEvents="none" className="min-w-0 flex-1"><AssetIdentity symbol={pool.name} name={name} chainId={pool.chainId} chain={chain} /></View>
          <Text pointerEvents="none" className="font-pp-sans-medium text-[18px] leading-[24px] text-text text-right"><FigureText text={pool.tvl || '—'} /></Text>
        </PickerRow>} />
    </PickerSheetFrame>
  </Modal>;
}
