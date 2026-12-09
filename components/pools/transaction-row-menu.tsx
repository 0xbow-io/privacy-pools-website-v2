import { MenuOption, MenuSurface } from '@/components/ui/menu-controls';
import { useState } from 'react';
import { View, Pressable, Text } from 'react-native';

import { Modal } from '@/components/ui/modal';
import { RowMenuIcon, rowMenuTriggerClass } from '@/components/ui/row-menu-icon';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { WarningTriangleHint } from '@/components/ui/explorer-privacy-hint';

export type TransactionRowMenuItem = {
  key: string;
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
  color?: string;
  /** DEV-573: a privacy note shown under the label (red), e.g. on explorer links. */
  warning?: string;
};

export type TransactionRowMenuProps = {
  getItems: () => TransactionRowMenuItem[];
};

// Native uses a full-screen Modal so the menu renders above anything else
// without worrying about parent stacking contexts.
export function TransactionRowMenu({ getItems }: TransactionRowMenuProps) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Transaction actions"
        accessibilityState={{ expanded: open }} hitSlop={6} className={rowMenuTriggerClass(open)} onPress={() => setOpen(true)}>
        <RowMenuIcon />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable className="absolute inset-0 bg-overlay" onPress={() => setOpen(false)} />
        <MenuSurface
          className="absolute bottom-[40px] left-[20px] right-[20px]  p-[6px]"
          // nw-keep(platform-css): the shared dropdown shadow, as on the web row menu

        >
          {open && getItems().map((item) => (
            // The hint and the row action are sibling controls, so a screen
            // reader reaches each one on its own (never a button in a button).
            <View key={item.key} className="relative">
              <MenuOption accessibilityRole="menuitem" accessibilityLabel={item.label} className="min-h-[44px]"
                onPress={() => { setOpen(false); item.onPress(); }}>
                {item.warning ? <View className="w-[16px]" /> : item.icon}
                {/* nw-keep(data-color): item actions may carry a semantic foreground. */}
                <Text className="shrink font-pp-regular text-[14px]" style={{ color: item.color ?? colors.text }}>{item.label}</Text>
              </MenuOption>
              {item.warning && <View className="absolute left-[10px] inset-y-0 justify-center">
                <WarningTriangleHint text={item.warning} size={16} />
              </View>}
            </View>
          ))}
        </MenuSurface>
      </Modal>
    </>
  );
}
