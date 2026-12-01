import type { ReactNode } from 'react';
import { ModalVisibilityContext } from './modal-visibility';
import { ModalContent } from './modal-content';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { Modal as RNModal, View, type ModalProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Native: React Native draws every Modal edge to edge on Android, so a bottom
 * sheet inside one ran under the system nav bar and its buttons sat behind the
 * back/home keys. Padding the content by both safe-area insets keeps sheets and dialogs clear.
 */
export function Modal({ children, animationType, ...props }: ModalProps) {
  const reduced = useReducedMotion();
  return (
    <RNModal {...props} animationType={reduced || animationType === 'none' ? 'none' : 'fade'}>
      <ModalInsets><ModalVisibilityContext.Provider value={props.visible !== false}><ModalContent visible={props.visible !== false}>{children}</ModalContent></ModalVisibilityContext.Provider></ModalInsets>
    </RNModal>
  );
}

function ModalInsets({ children }: { children: ReactNode }) {
  const { bottom, top } = useSafeAreaInsets();
  // nw-keep(measured-or-inset): the mounted modal content owns the safe-area subscription.
  return <View style={{ flex: 1, paddingBottom: bottom, paddingTop: top }}>{children}</View>;
}
