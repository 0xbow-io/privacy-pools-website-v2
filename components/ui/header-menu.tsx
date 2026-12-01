import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { Platform, Pressable, View, type ViewStyle } from 'react-native';

import { MenuSurface } from './menu-controls';
import { Modal } from './modal';

type Props = {
  kind: 'account' | 'chain';
  anchor: RefObject<View | null>;
  onClose: () => void;
  maxHeight: number;
  children: ReactNode;
};

const padding = { account: 'px-[12px] py-[6px]', chain: 'p-[12px]' };
const overlay = Platform.OS === 'web' ? { position: 'fixed' } as unknown as ViewStyle : undefined;

export function HeaderMenu(props: Props) {
  if (Platform.OS === 'android') return <AndroidHeaderMenu {...props} />;
  const { kind, children, maxHeight, onClose } = props;
  return <>
    <Pressable className="inset-0 z-[9998]" style={overlay} onPress={onClose} />
    <MenuSurface testID={`header-${kind}-menu`}
      className={`absolute top-full mt-[8px] z-[99999] ${kind === 'account' ? 'right-0 min-w-[280px]' : 'left-0 min-w-[230px]'} ${padding[kind]}`}
      // nw-keep(measured-or-inset): available height follows the viewport and navigation clearance.
      style={{ maxHeight }}>
      {children}
    </MenuSurface>
  </>;
}

// Android draws an overflowing child below the header but clips its touch and
// accessibility bounds. Put the menu in its own window and anchor it to the trigger.
function AndroidHeaderMenu({ anchor, kind, children, maxHeight, onClose }: Props) {
  const root = useRef<View>(null);
  const [position, setPosition] = useState<ViewStyle | null>(null);
  const place = () => {
    root.current?.measureInWindow((originX, originY, width, height) => {
      anchor.current?.measureInWindow((x, y, triggerWidth, triggerHeight) => {
        const menuWidth = Math.min(kind === 'account' ? 280 : 230, width - 16);
        const left = x - originX + (kind === 'account' ? triggerWidth - menuWidth : 0);
        const top = y - originY + triggerHeight + 8;
        setPosition({ width: menuWidth, left: Math.max(8, Math.min(left, width - menuWidth - 8)), top, maxHeight: Math.min(maxHeight, height - top - 8) });
      });
    });
  };
  return <Modal visible transparent animationType="none" onRequestClose={onClose}>
    <View ref={root} collapsable={false} onLayout={place} className="flex-1">
      <Pressable className="absolute inset-0" accessibilityRole="button" accessibilityLabel="Close menu" onPress={onClose} />
      {position && <MenuSurface testID={`header-${kind}-menu`} className={`absolute ${padding[kind]}`}
        // nw-keep(measured-or-inset): the menu is positioned in a separate native window.
        style={position}>{children}</MenuSurface>}
    </View>
  </Modal>;
}
