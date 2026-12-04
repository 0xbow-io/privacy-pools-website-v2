import { DisclosureButton } from './disclosure-button';
import { FilterIndicator } from './selector-trigger';
import { useCallback, useLayoutEffect, useId, useRef, useState } from 'react';
import { View, Text, Pressable, ScrollView, Platform, useWindowDimensions } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { AppIcon } from './app-icon';
import { UtilityDialog } from './utility-dialog';
import { SearchField } from './form-controls';
import { InfoHint } from './info-hint';
import { MenuOption, MenuSurface } from './menu-controls';
import { WEB_FIXED_POSITION } from './web-style-shims';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { useFilterPopoverFocus } from '@/hooks/use-filter-popover-focus';
import { myPoolsMenuPlacement } from '@/services/my-pools-layout';

type FilterGroup = { label: string; value: string; options: readonly string[]; selected?: readonly string[]; onChange: (value: string) => void };
export type FilterColumn = { label: string; hint?: string; active: boolean; groups: FilterGroup[] };
export function LedgerColumnLabel({ label, iconOnly = false }: { label: string; iconOnly?: boolean }) {
  const { colorScheme } = useTheme();
  if (iconOnly) return <View accessible accessibilityRole="image" accessibilityLabel={label}>
    <AppIcon name="check" size={18} strokeWidth={2.5} color={Colors[colorScheme].textSecondary} />
  </View>;
  return <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">{label}</Text>;
}

export function LedgerColumnFilter({ column, open, onOpen, alignEnd, width, search = '', onSearch = () => {}, alignLabelEnd = false, iconOnly = false, toolbar = false }: {
  column: FilterColumn; open: boolean; onOpen: (value: string | null) => void;
  alignEnd: boolean; width: number; search?: string; onSearch?: (value: string) => void; alignLabelEnd?: boolean; iconOnly?: boolean; toolbar?: boolean;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const viewport = useWindowDimensions();
  const bottomClearance = useTabBarClearance();
  const anchor = useRef<View>(null);
  const trigger = useRef<View>(null);
  const panel = useRef<View>(null);
  const panelId = useId();
  const close = useCallback(() => onOpen(null), [onOpen]);
  useFilterPopoverFocus(open, trigger, panel, close);
  const [placement, setPlacement] = useState({ width: 220, left: 8, upwards: false, maxHeight: 320 });
  // Measure once before paint on open, and again if the viewport or card changes.
  useLayoutEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const element = anchor.current as unknown as HTMLElement | null;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const next = myPoolsMenuPlacement({ x: rect.left + 8, y: rect.top, anchorWidth: rect.width - 16, anchorHeight: rect.height,
      viewportWidth: viewport.width, viewportHeight: viewport.height,
      menuWidth: Math.min(220, width - 32), bottomInset: Math.max(16, bottomClearance),
    }, alignEnd);
    setPlacement({ ...next, left: next.left + 8 });
  }, [open, alignEnd, bottomClearance, viewport.width, viewport.height, width]);
  const toggle = () => onOpen(open ? null : column.label);
  const hasSearch = column.label === 'Details';
  const inputs = open && <>
    {column.hint && <View className="flex-row items-center justify-between px-[10px]"><Text className="font-pp-sans-medium text-[13px] text-text-secondary">{column.label}</Text><InfoHint hint={column.hint} accessibilityLabel={`${column.label} explained`} /></View>}
    {hasSearch && <SearchField compact accessibilityLabel="Search address" placeholder="Search address" placeholderTextColor={colors.textMuted} value={search} onChangeText={onSearch} />}
  </>;
  const options = open && column.groups.map((group, index) => <View key={group.label} accessibilityRole={group.selected ? undefined : "radiogroup"} accessibilityLabel={group.label} className={`gap-[3px] ${index > 0 ? 'my-pools-filter-divider mt-[8px] border-t border-control-border pt-[12px]' : ''}`}>
    {(column.groups.length > 1 || group.label !== column.label) && <Text accessibilityRole="header" className="font-pp-sans-medium text-[13px] leading-[18px] text-text-secondary px-[10px] pt-[2px] pb-[6px]">{group.label}</Text>}
    {group.options.map(option => {
      const selected = group.selected ? group.selected.includes(option) : option === group.value;
      return <MenuOption key={option} selected={selected} showCheck className="my-pools-filter-option"
        tabIndex={Platform.OS === 'web' && !group.selected ? (selected ? 0 : -1) : undefined}
        accessibilityRole={group.selected ? 'checkbox' : 'radio'} aria-checked={selected} accessibilityState={{ checked: selected }}
        onPress={() => { group.onChange(option); if (!group.selected) onOpen(null); }}>
        <Text className="min-w-0 shrink font-pp-sans text-[13px] text-text">{option}</Text>
      </MenuOption>;
    })}
  </View>);
  // Keep the ink aligned to the data while leaving a gap between adjacent hover surfaces.
  return <View ref={anchor} collapsable={false} className={`relative ${toolbar ? '' : '-mx-[4px]'} ${alignLabelEnd ? 'self-end' : 'self-start'}`}>
    {toolbar ? <DisclosureButton ref={trigger} label={column.label} expanded={open} active={column.active} alignEnd
      style={open ? { zIndex: 99999 } : undefined}
      accessibilityLabel={`Filter ${column.label.toLowerCase()}`} accessibilityState={{ expanded: open }}
      aria-expanded={open} aria-controls={open ? panelId : undefined} onPress={toggle} /> :
    <Pressable ref={trigger} aria-expanded={open} aria-controls={open ? panelId : undefined} accessibilityRole="button" accessibilityLabel={`Filter ${column.label.toLowerCase()}`} accessibilityState={{ expanded: open }}
      onPress={toggle}
      className={`my-pools-filter-control interaction-control active:bg-control-pressed relative z-[99999] min-h-[28px] flex-row items-center rounded-control py-[3px] gap-[5px] px-[4px] ${column.active ? 'bg-surface-raised ' : 'bg-transparent'}`}>
      <LedgerColumnLabel label={column.label} iconOnly={iconOnly} />
      <FilterIndicator expanded={open} />
    </Pressable>}
    {open && Platform.OS !== 'web' && (
      <UtilityDialog visible onClose={close} title={`Filter ${column.label.toLowerCase()}`} size="compact"
        dismissOnBackdrop bodyTestID="my-pools-filter-menu">
        {inputs}
        {options}
      </UtilityDialog>
    )}
    {open && Platform.OS === 'web' && <>
      <Pressable accessible={false} tabIndex={-1} className="absolute inset-0 z-[9998]" style={WEB_FIXED_POSITION} onPress={() => onOpen(null)} />
      <MenuSurface ref={panel} nativeID={panelId} testID="my-pools-filter-menu" className="absolute z-[99999]  p-[12px] gap-[12px]"
        // nw-keep(measured-or-inset): measured anchor, viewport edges and navigation clearance constrain the menu.
        style={[{ width: placement.width, left: placement.left, maxHeight: placement.maxHeight,
          ...(placement.upwards ? { bottom: 40 } : { top: 40 }) }]}>
        {inputs}
        <ScrollView style={/* nw-keep(measured-or-inset): Shared card grid or measured available space determines this layout. */ { maxHeight: Math.max(40, placement.maxHeight - 26 - (hasSearch ? 48 : 0)) }} keyboardShouldPersistTaps="handled">
          {options}
        </ScrollView>
      </MenuSurface>
    </>}
  </View>;
}
