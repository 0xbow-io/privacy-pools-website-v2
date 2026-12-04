import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { AppIcon } from './app-icon';
import { ChainLogo, chainLogoChainFor } from './chain-logo';
import { SearchField } from './form-controls';
import { MenuOption, MenuSurface } from './menu-controls';
import { SelectionMark } from './selection-mark';
import { FilterIndicator } from './selector-trigger';
import { UtilityDialog } from './utility-dialog';
import { WEB_FIXED_POSITION } from './web-style-shims';
import { useFilterPopoverFocus } from '@/hooks/use-filter-popover-focus';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { myPoolsMenuPlacement } from '@/services/my-pools-layout';

const ALL = 'All networks';
const MENU_WIDTH = 248;
const PREVIEW_ICONS = 3;

function NetworkMark<Key extends string | number>({ network, size = 18 }: { network: Key; size?: number }) {
  if (typeof network === 'number') return <ChainLogo chain={chainLogoChainFor(network)} size={size} />;
  return <View className="items-center justify-center rounded-full bg-surface-raised" style={/* nw-keep(measured-or-inset): mark size follows the caller. */ { width: size, height: size }}>
    <Text className="font-pp-sans-medium text-[10px] text-text-secondary">{String(network).slice(0, 1).toUpperCase()}</Text>
  </View>;
}

/** Overlapping marks so the trigger previews what is selected without growing per network. */
function MarkStack<Key extends string | number>({ networks }: { networks: readonly Key[] }) {
  const shown = networks.slice(0, PREVIEW_ICONS);
  return <View className="flex-row items-center">
    {shown.map((network, index) => <View key={String(network)} className={`rounded-full border-[1.5px] border-background ${index > 0 ? '-ml-[7px]' : ''}`}>
      <NetworkMark network={network} size={16} />
    </View>)}
  </View>;
}

/**
 * Network selector shared by the ledgers. Empty selection means every network.
 * Rows toggle; "Only" (on hover, always on touch) keeps one network and drops the rest.
 */
export function NetworkFilter<Key extends string | number>({ networks, selected, onChange, open, onOpen, width }: {
  networks: ReadonlyMap<Key, string>;
  selected: readonly Key[];
  onChange: (next: Key[]) => void;
  open: boolean;
  onOpen: (label: string | null) => void;
  width: number;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const viewport = useWindowDimensions();
  const bottomClearance = useTabBarClearance();
  const anchor = useRef<View>(null);
  const trigger = useRef<View>(null);
  const panel = useRef<View>(null);
  const panelId = useId();
  const [query, setQuery] = useState('');
  const [hovered, setHovered] = useState<Key | null>(null);
  const close = () => { onOpen(null); setQuery(''); };
  useFilterPopoverFocus(open, trigger, panel, close);
  const [placement, setPlacement] = useState({ width: MENU_WIDTH, left: 0, upwards: false, maxHeight: 360 });
  useLayoutEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const element = anchor.current as unknown as HTMLElement | null;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const next = myPoolsMenuPlacement({ x: rect.left, y: rect.top, anchorWidth: rect.width, anchorHeight: rect.height,
      viewportWidth: viewport.width, viewportHeight: viewport.height,
      menuWidth: Math.min(MENU_WIDTH, width - 32), bottomInset: Math.max(16, bottomClearance),
    }, true);
    setPlacement(next);
  }, [open, bottomClearance, viewport.width, viewport.height, width]);

  const all = [...networks.keys()];
  const isAll = selected.length === 0;
  const preview = isAll ? all : selected;
  const label = isAll ? ALL : selected.length === 1 ? networks.get(selected[0]) ?? String(selected[0]) : `${selected.length} networks`;
  const needle = query.trim().toLowerCase();
  const matches = all.filter(key => !needle || (networks.get(key) ?? String(key)).toLowerCase().includes(needle));
  const toggle = (key: Key) => {
    const next = isAll ? all.filter(item => item !== key) : selected.includes(key) ? selected.filter(item => item !== key) : [...selected, key];
    onChange(next.length === 0 || next.length === all.length ? [] : next);
  };
  const only = (key: Key) => onChange(all.length === 1 ? [] : [key]);
  const touch = Platform.OS !== 'web';

  const body = open && <>
    <SearchField compact accessibilityLabel="Search networks" placeholder="Search networks" placeholderTextColor={colors.textMuted}
      value={query} onChangeText={setQuery} />
    <ScrollView style={/* nw-keep(measured-or-inset): measured space below the search field. */ { maxHeight: Math.max(80, placement.maxHeight - 76) }} keyboardShouldPersistTaps="handled">
      <View className="gap-[2px]">
        {!needle && <MenuOption selected={isAll} accessibilityRole="checkbox" aria-checked={isAll} accessibilityState={{ checked: isAll }}
          testID="network-filter-all" onPress={() => onChange([])} className="min-h-[40px]">
          <AppIcon name="world" size={18} color={colors.textSecondary} />
          <Text className="min-w-0 shrink font-pp-sans-medium text-[14px] text-text">{ALL}</Text>
          <View className="ml-auto"><SelectionMark selected={isAll} /></View>
        </MenuOption>}
        {matches.map(key => {
          const name = networks.get(key) ?? String(key);
          const checked = isAll || selected.includes(key);
          const showOnly = touch || hovered === key;
          return <MenuOption key={String(key)} accessibilityRole="checkbox" aria-checked={checked} accessibilityState={{ checked }}
            accessibilityLabel={name} testID="network-filter-option" onPress={() => toggle(key)} className="min-h-[40px]"
            onHoverIn={() => setHovered(key)} onHoverOut={() => setHovered(current => current === key ? null : current)}
            onFocus={() => setHovered(key)}>
            <NetworkMark network={key} />
            <Text numberOfLines={1} className="min-w-0 shrink font-pp-sans text-[14px] text-text">{name}</Text>
            <View className="ml-auto flex-row items-center gap-[8px]">
              {showOnly && <Pressable accessibilityRole="button" accessibilityLabel={`Only ${name}`} testID="network-filter-only" hitSlop={4}
                onPress={event => { event.stopPropagation?.(); only(key); }}
                className="interaction-control rounded-control px-[6px] py-[2px] active:bg-control-pressed">
                <Text className="font-pp-sans-medium text-[12px] leading-[16px] text-text-secondary">Only</Text>
              </Pressable>}
              <SelectionMark selected={checked} />
            </View>
          </MenuOption>;
        })}
        {matches.length === 0 && <Text className="px-[10px] py-[8px] font-pp-sans text-[13px] text-text-secondary">No network matches</Text>}
      </View>
    </ScrollView>
  </>;

  return <View ref={anchor} collapsable={false} className="relative self-end">
    <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={`Filter networks, ${label}`} accessibilityState={{ expanded: open }}
      aria-expanded={open} aria-controls={open ? panelId : undefined} testID="network-filter-trigger"
      onPress={() => open ? close() : onOpen('Networks')}
      className={`interaction-control interaction-focus-border h-[34px] flex-row items-center gap-[8px] rounded-control border border-control-border px-[10px] active:bg-control-pressed ${isAll ? 'bg-transparent' : 'bg-surface-raised'} ${open ? 'z-[99999]' : ''}`}>
      <MarkStack networks={preview} />
      <Text numberOfLines={1} className="max-w-[160px] font-pp-sans-medium text-[14px] leading-[20px] text-text">{label}</Text>
      {preview.length > PREVIEW_ICONS && isAll && <Text className="font-pp-sans text-[13px] text-text-secondary">{all.length}</Text>}
      <FilterIndicator expanded={open} />
    </Pressable>
    {open && touch && <UtilityDialog visible onClose={close} title="Networks" size="compact" dismissOnBackdrop bodyTestID="network-filter-menu">
      {body}
    </UtilityDialog>}
    {open && !touch && <>
      <Pressable accessible={false} tabIndex={-1} className="absolute inset-0 z-[9998]" style={WEB_FIXED_POSITION} onPress={close} />
      <MenuSurface ref={panel} nativeID={panelId} testID="network-filter-menu" className="absolute z-[99999] p-[8px] gap-[8px]"
        // nw-keep(measured-or-inset): measured anchor and viewport edges place the menu.
        style={{ width: placement.width, right: 0, maxHeight: placement.maxHeight, ...(placement.upwards ? { bottom: 40 } : { top: 40 }) }}>
        {body}
      </MenuSurface>
    </>}
  </View>;
}
