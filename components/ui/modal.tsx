import { ModalVisibilityContext } from './modal-visibility';
import { useLayoutEffect, useRef, useState } from 'react';
import { Modal as RNModal, View, type ModalProps } from 'react-native';
import { ModalContent } from './modal-content';
import { useKeyboardViewport } from '@/hooks/use-keyboard-viewport';
import { useReducedMotion } from '@/hooks/use-reduced-motion';

/** Shared motion policy. Keep web dialogs inside the visible area above an iOS keyboard. */
function PresentedModal({ animationType, children, ...props }: ModalProps) {
  const reduced = useReducedMotion();
  const { onRequestClose, visible } = props;
  const surface = useRef<View>(null);
  useLayoutEffect(() => {
    if (visible === false || !onRequestClose) return;
    // RN Web marks the surface active and installs its key listener in
    // separate commits. Keep one owner through that transition.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const node = surface.current as unknown as HTMLElement | null;
      const host = node?.closest('[aria-modal="true"]');
      if (!host) return;
      const dialogs = document.querySelectorAll('[aria-modal="true"]');
      if (host !== dialogs[dialogs.length - 1]) return;
      event.stopImmediatePropagation();
      onRequestClose(event as unknown as Parameters<NonNullable<ModalProps['onRequestClose']>>[0]);
    };
    document.addEventListener('keyup', onKeyUp, true);
    return () => document.removeEventListener('keyup', onKeyUp, true);
  }, [visible, onRequestClose]);
  const keyboardViewport = useKeyboardViewport(visible);
  useLayoutEffect(() => {
    if (!keyboardViewport) return;
    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement) || !focused.closest('[aria-modal="true"]') || !focused.matches('input, textarea, [contenteditable="true"]')) return;
    // Safari scrolls the page before our keyboard resize lands. Restore visibility
    // in the dialog's own scroll region without panning the document again.
    for (let parent = focused.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(parent).overflowY) || parent.scrollHeight <= parent.clientHeight) continue;
      const field = focused.getBoundingClientRect();
      const bounds = parent.getBoundingClientRect();
      if (field.bottom > bounds.bottom - 12) parent.scrollTop += field.bottom - bounds.bottom + 12;
      else if (field.top < bounds.top + 12) parent.scrollTop -= bounds.top - field.top + 12;
      break;
    }
  }, [keyboardViewport]);
  return <RNModal {...props} animationType={reduced || animationType === 'none' ? 'none' : 'fade'}>
    <View ref={surface} className="app-modal-surface flex-1"
      // nw-keep(measured-or-inset): Safari's visual viewport moves and shrinks above the software keyboard.
      style={keyboardViewport ? { position: 'absolute', left: 0, right: 0, top: keyboardViewport.top, height: keyboardViewport.height } : undefined}>
      <ModalVisibilityContext.Provider value={props.visible !== false}><ModalContent visible={props.visible !== false}>{children}</ModalContent></ModalVisibilityContext.Provider>
    </View>
  </RNModal>;
}


/** RN Web allocates a body portal even for a hidden Modal. Mount on open and
 * release it only after its exit animation and focus restoration complete. */
export function Modal(props: ModalProps) {
  const [presented, setPresented] = useState(false);
  if (props.visible !== false && !presented) setPresented(true);
  if (props.visible === false && !presented) return null;
  return <PresentedModal {...props} onDismiss={() => {
    setPresented(false);
    props.onDismiss?.();
  }} />;
}
