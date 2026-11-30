import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { SHEET_MAX_WIDTH } from '@/components/ui/dialog-actions';
import { MenuOption, MenuSurface, optionLabelColor } from '@/components/ui/menu-controls';
import { ACTION_CARD_LABEL_TYPE } from '@/components/ui/action-card-styles';
import { SelectorTrigger } from '@/components/ui/selector-trigger';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { Modal } from '@/components/ui/modal';

type PositionAction = { label: string; disabled: boolean; onPress: () => void };

export function PositionActions({ asset, chain, getActions }: { asset: string; chain: string; getActions: () => PositionAction[] }) {
  const { width, height } = useWindowDimensions();
  const sheet = width <= SHEET_MAX_WIDTH || Platform.OS !== 'web';
  const trigger = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ right: 0, top: 0, bottom: 0 });
  const measure = (show = false) => trigger.current?.measureInWindow((x, y, w, h) => {
    setAnchor({ right: Math.max(8, width - x - w), top: y, bottom: y + h });
    if (show) setOpen(true);
  });
  const close = () => setOpen(false);
  const title = `${asset} · ${chain}`;
  const options = open && getActions().map(({ label, disabled, onPress }) =>
    <MenuOption key={label} disabled={disabled} accessibilityLabel={label} className={sheet ? 'min-h-[44px]' : 'min-h-[38px]'}
      onPress={() => { close(); onPress(); }}>
      <Text className={`font-pp-sans-medium text-[14px] leading-[20px] ${optionLabelColor(disabled)}`}>{label}</Text>
    </MenuOption>);
  const above = anchor.top > height - anchor.bottom && height - anchor.bottom < 216;
  return <>
    <SelectorTrigger ref={trigger} hitSlop={3} expanded={open} accessibilityLabel={`Actions for ${asset} on ${chain}`}
      onPress={() => sheet ? setOpen(true) : measure(true)}>
      <Text className={`${ACTION_CARD_LABEL_TYPE} text-text`}>Actions</Text>
    </SelectorTrigger>
    {sheet ? <UtilityDialog visible={open} onClose={close} title={title} size="compact" dismissOnBackdrop>
      <View>{options}</View>
    </UtilityDialog> : <Modal visible={open} transparent animationType="none" onRequestClose={close}>
      <View className="flex-1" onLayout={() => measure()}>
        <Pressable accessible={false} tabIndex={-1} className="absolute inset-0" onPress={close} />
        <MenuSurface accessibilityLabel={title} className="absolute w-[152px] p-[5px]"
          // nw-keep(measured-or-inset): anchor to the row and keep choices within the viewport.
          style={{ right: anchor.right, ...(above ? { bottom: height - anchor.top + 6 } : { top: anchor.bottom + 6 }),
            maxHeight: Math.max(48, (above ? anchor.top : height - anchor.bottom) - 14) }}>
          <ScrollView keyboardShouldPersistTaps="handled">{options}</ScrollView>
        </MenuSurface>
      </View>
    </Modal>}
  </>;
}
