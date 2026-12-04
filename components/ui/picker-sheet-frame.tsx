import { useLayoutEffect, type ReactNode } from 'react';
import { useKeyboardViewport } from '@/hooks/use-keyboard-viewport';
import { Platform, Pressable, View, useWindowDimensions, type PressableProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DialogTitle } from './dialog-typography';
import { SELECTED_OPTION_FILL } from './menu-controls';
import { DIALOG_HEADER_BOTTOM, DIALOG_HEADER_TOP, ModalCloseButton } from './modal-parts';

// nw-keep(platform-css): fixed web overlay, absolute full-screen native overlay.
const OVERLAY_POSITION = (Platform.OS === 'web' ? { position: 'fixed' } : { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }) as ViewStyle;
export const PICKER_ROW_INSET = 'px-[12px]';
const ROW_FEEDBACK = 'rounded-control interaction-feedback active:bg-control-pressed';
export function pickerRowClass(selected: boolean) {
  return `relative flex-row items-center gap-[12px] rounded-control ${PICKER_ROW_INSET} py-[12px] ${selected ? SELECTED_OPTION_FILL : ''}`;
}

/** Native hits the measured row itself. On web the separate button keeps the row text independently readable. */
export function PickerRow({ selected, children, ...props }: Omit<PressableProps, 'children'> & { selected: boolean; children: ReactNode }) {
  if (Platform.OS !== 'web') return <Pressable {...props} className={`${pickerRowClass(selected)} ${ROW_FEEDBACK}`}>{children}</Pressable>;
  return <View className={pickerRowClass(selected)}>
    <Pressable {...props} className={`absolute inset-0 ${ROW_FEEDBACK}`} />
    {children}
  </View>;
}

/** Presentation only: callers own data, search, chain selection and dismissal behavior. */
export function PickerSheetFrame({ title, closeLabel, testID, onClose, onEscape = onClose, modalOwnsEscape = false, children }: { title: string; closeLabel: string; testID: string; onClose: () => void; onEscape?: () => void; modalOwnsEscape?: boolean; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const narrow = width < 560;
  const insets = useSafeAreaInsets();
  const viewport = useKeyboardViewport(Platform.OS === 'web');
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.stopPropagation();
      // A wrapping Modal handles Escape on keyup; consume keydown so one press dismisses one layer.
      if (!modalOwnsEscape) onEscape();
    };
    window.addEventListener('keydown', dismiss, true);
    return () => window.removeEventListener('keydown', dismiss, true);
  }, [onEscape, modalOwnsEscape]);
  return <View accessibilityViewIsModal onAccessibilityEscape={onEscape} className={`inset-0 z-[1000000] items-center ${narrow ? 'justify-start p-0' : 'justify-center p-[20px]'}`}
    // nw-keep(measured-or-inset): the visible viewport shrinks above a mobile browser keyboard.
    style={[OVERLAY_POSITION, viewport && { top: viewport.top, height: viewport.height, bottom: 'auto' }]}>
    <Pressable className="absolute inset-0 bg-overlay" onPress={onClose} />
    <View className={`overflow-hidden border-border bg-card-background ${narrow ? 'h-full w-full max-w-full rounded-none border-0' : 'h-[620px] max-h-[86%] w-full max-w-[520px] rounded-card border'}`} testID={testID} role={Platform.OS === 'web' ? 'dialog' : undefined} aria-label={Platform.OS === 'web' ? title : undefined}
      // nw-keep(measured-or-inset): absolute native sheets cover their parent padding.
      style={Platform.OS !== 'web' && narrow ? { paddingTop: insets.top, paddingBottom: insets.bottom } : undefined}>
      <View className={`flex-row items-center justify-between gap-[8px] px-[16px] ${DIALOG_HEADER_BOTTOM} ${DIALOG_HEADER_TOP}`}>
        <View className="min-w-0 flex-1"><DialogTitle>{title}</DialogTitle></View>
        <ModalCloseButton onPress={onClose} accessibilityLabel={closeLabel} />
      </View>
      {children}
    </View>
  </View>;
}
