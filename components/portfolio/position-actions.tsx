import { useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { MenuOption, MenuSurface, optionLabelColor } from '@/components/ui/menu-controls';
import { ACTION_CARD_LABEL_TYPE } from '@/components/ui/action-card-styles';
import { SelectorTrigger } from '@/components/ui/selector-trigger';
import { Modal } from '@/components/ui/modal';

type PositionAction = { label: string; disabled: boolean; onPress: () => void };

export function PositionActions({ asset, chain, getActions }: { asset: string; chain: string; getActions: () => PositionAction[] }) {
  const { width, height } = useWindowDimensions();
  const trigger = useRef<View>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState({ right: 0, top: 0, bottom: 0 });
  const measure = (show = false) => trigger.current?.measureInWindow((x, y, w, h) => {
    setAnchor({ right: Math.max(8, width - x - w), top: y, bottom: y + h });
    if (show) setOpen(true);
  });
  const close = () => setOpen(false);
  const title = `Actions for ${asset} on ${chain}`;
  const options = open && getActions().map(({ label, disabled, onPress }) =>
    <MenuOption key={label} disabled={disabled} accessibilityLabel={label} className="min-h-[38px]"
      onPress={() => { close(); onPress(); }}>
      <Text className={`font-pp-sans-medium text-[14px] leading-[20px] ${optionLabelColor(disabled)}`}>{label}</Text>
    </MenuOption>);
  const above = anchor.top > height - anchor.bottom && height - anchor.bottom < 216;
  return <>
    <SelectorTrigger ref={trigger} hitSlop={3} expanded={open} accessibilityLabel={title}
      onPress={() => measure(true)}>
      <Text className={`${ACTION_CARD_LABEL_TYPE} text-text`}>Actions</Text>
    </SelectorTrigger>
    <Modal visible={open} transparent animationType="none" onRequestClose={close}>
      <View className="flex-1" onLayout={() => measure()}>
        <Pressable accessible={false} tabIndex={-1} className="absolute inset-0" onPress={close} />
        <MenuSurface accessibilityLabel={title} className="absolute w-[152px] p-[5px]"
          // nw-keep(measured-or-inset): anchor to the row and keep choices within the viewport.
          style={{ right: anchor.right, ...(above ? { bottom: height - anchor.top + 6 } : { top: anchor.bottom + 6 }),
            maxHeight: Math.max(48, (above ? anchor.top : height - anchor.bottom) - 14) }}>
          <ScrollView keyboardShouldPersistTaps="handled">{options}</ScrollView>
        </MenuSurface>
      </View>
    </Modal>
  </>;
}
