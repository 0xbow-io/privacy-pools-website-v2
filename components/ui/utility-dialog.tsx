import { FullWindowOverlay } from 'react-native-screens';
import { useBackHandler } from '@/hooks/use-back-handler';
import { ModalKeyboardAvoidingView as KeyboardAvoidingView } from '@/components/ui/modal-keyboard-avoiding-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useEffect, useRef, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Modal } from './modal';
import { DIALOG_HEADER_BOTTOM, DIALOG_HEADER_TOP, ModalCloseButton, SheetHandle } from './modal-parts';
import { DialogTitle, DialogText } from './dialog-typography';

import { DialogActions, SHEET_MAX_WIDTH } from './dialog-actions';
export { DialogActions } from './dialog-actions';
export const DIALOG_WIDTHS = { compact: 440, standard: 520, wide: 640 } as const;

type DialogFrameProps = {
  visible: boolean; onClose: () => void; title: string; description?: ReactNode; headerAction?: ReactNode;
  size?: keyof typeof DIALOG_WIDTHS; maxWidth?: number; dismissOnBackdrop?: boolean;
  closeLabel?: string; closeTestID?: string; backdropTestID?: string; closeDisabled?: boolean; onDismiss?: () => void;
  nativeRoute?: boolean; withinModal?: boolean; children: ReactNode;
};

/** Owns the scrim, sheet, header and viewport bounds. Operation forms can supply their own scrolling body and footer. */
function DialogSurface({ nativeRoute, withinModal, title, description, headerAction, size = 'standard', maxWidth, dismissOnBackdrop = false, closeLabel = 'Close', closeTestID, backdropTestID, closeDisabled = false, onClose, children }: DialogFrameProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheet = width <= SHEET_MAX_WIDTH;
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className={`flex-1 items-center bg-overlay ${sheet ? 'justify-end' : 'justify-center p-[20px]'}`}>
      {dismissOnBackdrop && <Pressable focusable={false} tabIndex={-1} testID={backdropTestID} accessibilityLabel="Close dialog" onPress={onClose} disabled={closeDisabled} className="absolute inset-0" />}
      <View accessibilityViewIsModal role="dialog" accessibilityLabel={title} testID="utility-dialog" className={`w-full shrink border border-border-light bg-card-background ${sheet ? 'px-[16px]' : 'px-[24px]'} ${DIALOG_HEADER_TOP} ${sheet ? 'rounded-t-card' : 'rounded-card'}`}
        // nw-keep(measured-or-inset): reserve viewport clearance, including short landscape windows.
        style={{ maxWidth: sheet ? width : maxWidth ?? DIALOG_WIDTHS[size], maxHeight: Math.max(120, height - Math.max(48, insets.top)), paddingBottom: sheet ? Math.max(16, Platform.OS === 'web' || nativeRoute || withinModal ? insets.bottom : 0) : 24 }}>
        {sheet && <SheetHandle />}
        <View className={`gap-[6px] ${DIALOG_HEADER_BOTTOM}`}>
          <View className="flex-row items-center gap-[12px]">
            <View className="min-w-0 flex-1"><DialogTitle>{title}</DialogTitle></View>
            {headerAction}
            <ModalCloseButton accessibilityLabel={closeLabel} onPress={onClose} testID={closeTestID ?? 'utility-dialog-close'} disabled={closeDisabled} />
          </View>
          {description && <DialogText>{description}</DialogText>}
        </View>
        <View className={`min-h-0 shrink ${sheet ? 'gap-[16px]' : 'gap-[24px]'}`}>{children}</View>
      </View>
    </KeyboardAvoidingView>
  );
}

export function DialogFrame(props: DialogFrameProps) {
  const { visible, onClose, closeDisabled, onDismiss, nativeRoute, withinModal } = props;
  const hosted = !!nativeRoute && Platform.OS !== 'web';
  const requestClose = () => { if (!closeDisabled) onClose(); };
  useBackHandler(hosted && visible, requestClose);
  // The shared Modal retains the last visible surface through its exit animation.
  const frame = visible ? <DialogSurface {...props} /> : null;
  // iOS presents each transparent route in its own controller. When a second
  // link arrives, expose the focused dialog at window level for VoiceOver.
  if (hosted && Platform.OS === 'ios' && visible) return <FullWindowOverlay unstable_accessibilityContainerViewIsModal>{frame}</FullWindowOverlay>;
  if (hosted || withinModal) return frame;
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={requestClose} onDismiss={onDismiss}>{frame}</Modal>;
}

export function UtilityDialog({ footer, bodyTestID, resetScrollKey, children, ...frame }: DialogFrameProps & {
  footer?: ReactNode; bodyTestID?: string; resetScrollKey?: string | number | null;
}) {
  const bodyRef = useRef<ScrollView>(null);
  useEffect(() => {
    if (!frame.visible || resetScrollKey == null) return;
    const animationFrame = requestAnimationFrame(() => bodyRef.current?.scrollTo({ y: 0, animated: false }));
    return () => cancelAnimationFrame(animationFrame);
  }, [resetScrollKey, frame.visible]);
  return <DialogFrame {...frame}>
    <ScrollView ref={bodyRef} keyboardShouldPersistTaps="handled" testID={bodyTestID} className="min-h-0 shrink" contentContainerClassName="gap-[12px] min-[541px]:gap-[20px]">{children}</ScrollView>
    {footer && <DialogActions>{footer}</DialogActions>}
  </DialogFrame>;
}
