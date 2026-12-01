import { useRef } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { MenuSurface, MenuOption } from '@/components/ui/menu-controls';
import { SelectorTrigger } from '@/components/ui/selector-trigger';
import { useBackHandler } from '@/hooks/use-back-handler';
import { useFilterPopoverFocus } from '@/hooks/use-filter-popover-focus';
import { ChainLogo, chainLogoChainFor } from '@/components/ui/chain-logo';

// nw-keep(platform-css): fixed web backdrop does not have a native class equivalent.
const WEB_OVERLAY_POSITION = Platform.select({ web: { position: 'fixed' }, default: { position: 'absolute' } }) as Record<string, string>;
export type ChainFilterOption = { id: number; label: string; chainType: string };
type BlockchainFilterProps = {
  open: boolean; onToggle: () => void; onClose: () => void;
  options: ChainFilterOption[]; selected: Set<number>; onChange: (next: Set<number>) => void;
  align?: 'start' | 'end';
  closeOnSelect?: boolean;
};

export function BlockchainFilter({ open, onToggle, onClose, options, selected, onChange, align = 'start', closeOnSelect = false }: BlockchainFilterProps) {
  const trigger = useRef<View | null>(null);
  const panel = useRef<View | null>(null);
  useBackHandler(open, onClose);
  useFilterPopoverFocus(open, trigger, panel, onClose);
  const isAll = selected.size === 0;
  const label = isAll ? 'All chains' : selected.size === 1 ? options.find(o => selected.has(o.id))?.label ?? '1 chain' : `${selected.size} chains`;
  const toggleChain = (id: number | 'all') => {
    const next = new Set(selected);
    if (id === 'all') next.clear();
    else if (next.has(id)) next.delete(id); else next.add(id);
    onChange(next);
    if (closeOnSelect) onClose();
  };
  return <View className={`relative overflow-visible ${open ? 'z-[99999]' : 'z-[1]'}`}>
    <SelectorTrigger filter ref={trigger} onPress={onToggle} expanded={open} accessibilityLabel="Filter by chain">
      <Text numberOfLines={1} className="max-w-[120px] shrink font-pp-sans-medium text-[15px] text-text">{label}</Text>
    </SelectorTrigger>
    {open && <>
      {/* nw-keep(platform-css): fixed-on-web outside-dismiss overlay. */}
      <Pressable className="inset-0 z-[9998]" style={WEB_OVERLAY_POSITION} onPress={onClose} accessible={false} />
      <MenuSurface ref={panel} className={`absolute top-full mt-[8px] z-[99999] w-[220px] p-[6px] ${align === 'end' ? 'right-0' : 'left-0'}`}>
        {[{ id: 'all' as const, label: 'All chains', chainType: '' }, ...options].map(chain => <MenuOption showCheck key={chain.id}
          selected={chain.id === 'all' ? isAll : selected.has(chain.id)} onPress={() => toggleChain(chain.id)} accessibilityLabel={chain.label}>
          {chain.id !== 'all' && <ChainLogo chain={chainLogoChainFor(chain.id)} size={18} />}
          <Text className="font-pp-sans text-[14px] text-text">{chain.label}</Text>
        </MenuOption>)}
      </MenuSurface>
    </>}
  </View>;
}
