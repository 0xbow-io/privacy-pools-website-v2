import { DialogTitle } from './dialog-typography';
import { useKeyboardViewport } from '@/hooks/use-keyboard-viewport';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { DIALOG_HEADER_BOTTOM, DIALOG_HEADER_TOP, ModalCloseButton, SheetHandle } from '@/components/ui/modal-parts';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { useNativeBottomInset } from '@/hooks/use-native-bottom-inset';
import { SheetDragArea, useSheetDrag } from '@/hooks/use-sheet-drag';

/**
 * THE bottom sheet. Every sheet in the app is this component.
 *
 * It existed three times before — the data drawer, the More drawer and the
 * notification sheet each grew their own copy of the same scrim, slide, drag
 * handle and header. They drifted, and the notification one drifted in a way
 * that mattered: it rendered inside the header's stacking context, so its
 * z-index could not beat the root-level bottom bar and the bar painted over it.
 *
 * MOUNT THIS AT THE ROOT, never inside a header or another positioned
 * container. A `position: fixed` element is still confined by an ancestor that
 * creates a stacking context, so a high z-index here does not save you.
 */
export function BottomSheet(props: BottomSheetProps) {
  const content = props.visible ? <SheetBody {...props} /> : null;
  if (Platform.OS === 'web') return content;
  return <Modal visible={props.visible} transparent animationType="none" onRequestClose={props.onClose}>{content}</Modal>;
}

type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  heightRatio?: number;
  maxHeightRatio?: number;
  nativeModal?: boolean;
  testID?: string;
  dragTestID?: string;
  closeTestID?: string;
  bodyContentClassName?: string;
  scrollBody?: boolean;
  children: React.ReactNode;
};

function SheetBody({
  visible,
  onClose,
  title,
  headerLeft,
  headerRight,
  /** Fixed share of the window height. Mutually exclusive with maxHeightRatio. */
  heightRatio,
  /** Cap; the sheet is content-sized below it. */
  maxHeightRatio = 0.72,
  /** Kept for call-site compatibility: native always renders in an RN Modal now. */
  nativeModal: _nativeModal,
  testID,
  dragTestID,
  closeTestID,
  bodyContentClassName = 'px-[16px] pb-[28px] pt-[4px]',
  scrollBody = true,
  children,
}: BottomSheetProps) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { height: windowHeight } = useWindowDimensions();
  const keyboardViewport = useKeyboardViewport(Platform.OS === 'web' && visible);
  const height = keyboardViewport?.height ?? windowHeight;
  const bottomInset = useNativeBottomInset();
  const reducedMotion = useReducedMotion();
  const [slide] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const entered = useRef(false);
  const drag = useSheetDrag({ height, onClose, reducedMotion });
  const { dragY } = drag;

  useEffect(() => {
    if (!visible || Platform.OS === 'web') return;
    if (reducedMotion) {
      entered.current = true;
      slide.setValue(1);
      return;
    }
    if (entered.current) return;
    entered.current = true;
    const animation = Animated.timing(slide, {
      toValue: 1,
      duration: 300,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => { animation.stop(); entered.current = false; };
  }, [visible, slide, reducedMotion]);

  useEffect(() => {
    if (Platform.OS !== 'web' || !visible || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  // The drag offset rides ON TOP of the entrance translate, so the two never
  // fight: `slide` owns the entrance, `dragY` owns the finger.
  const isWeb = Platform.OS === 'web';
  const dragOpacity = dragY.interpolate({
    inputRange: [0, Math.max(1, height * 0.5)],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const entranceY = slide.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });

  const body = (
    <View
      className="flex-1 items-center justify-end"
      // nw-keep(platform-css): web-only fixed full-viewport overlay in the app's own stacking context, so the provider modals (z 999999) still stack above it
      style={isWeb ? [WEB_FIXED_OVERLAY, keyboardViewport && { top: keyboardViewport.top, height, bottom: 'auto' }] : undefined}
    >
      {/* nw-keep(animated): scrim opacity is Animated-driven */}
      {/* nw-keep(data-color): overlay color is the runtime theme token */}
      <Animated.View className={isWeb ? 'sheet-scrim-enter' : undefined}
        style={{ position: 'absolute', inset: 0, backgroundColor: colors.overlay, opacity: isWeb ? dragOpacity : Animated.multiply(slide, dragOpacity) }}>
        <Pressable className="absolute inset-0" onPress={onClose} accessibilityLabel="Close" />
      </Animated.View>

      {/* Keep animated nodes on unstyled native wrappers. The inner view owns
          the theme and geometry, and the drag never replaces the entrance. */}
      <Animated.View className={isWeb ? 'sheet-panel-enter' : undefined}
        // nw-keep(animated): the independent entrance and finger offsets compose on the native driver.
        style={{ alignSelf: 'stretch', transform: [{ translateY: isWeb ? dragY : Animated.add(entranceY, dragY) }] }}>
        <View className="w-full overflow-hidden rounded-t-card border border-b-0 border-border bg-background"
          // nw-keep(measured-or-inset): sheet height follows the window and the system bottom inset.
          style={{ ...(heightRatio ? { height: height * heightRatio } : { maxHeight: height * maxHeightRatio }), paddingBottom: bottomInset }}
          testID={testID}>
          <SheetDragArea drag={drag} testID={dragTestID}>
            <View className={`flex-row items-center justify-between px-[18px] ${DIALOG_HEADER_BOTTOM} ${DIALOG_HEADER_TOP}`}>
              {/* Grab handle — what reads as "sheet" rather than "dialog". */}
              <SheetHandle />
              {headerLeft ?? (
                <DialogTitle className="min-w-0 flex-1">{title}</DialogTitle>
              )}
              <View className="flex-row items-center gap-[8px]">
                {headerRight}
                <ModalCloseButton onPress={onClose} testID={closeTestID} />
              </View>
            </View>
          </SheetDragArea>

          {scrollBody ? (
            <ScrollView
              className={heightRatio ? 'flex-1' : 'grow-0'}
              contentContainerClassName={bodyContentClassName}
            >
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </View>
      </Animated.View>
    </View>
  );

  return body;
}

// react-native-web escape hatch: a fixed full-viewport overlay in the app's own
// stacking context (NOT an RN Modal portal), so the provider modals' zIndex
// 999999 overlays still stack above it.
const WEB_FIXED_OVERLAY = Platform.OS === 'web'
  ? ({ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000 } as unknown as import('react-native').ViewStyle)
  : null;
