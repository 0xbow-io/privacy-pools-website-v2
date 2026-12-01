import { useContext, useEffect, useState, type ComponentProps } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ModalVisibilityContext } from './modal-visibility';

/** Keep the keyboard inset fixed during dismissal so a fading form cannot jump. */
export function ModalKeyboardAvoidingView({ behavior, keyboardVerticalOffset = 0, enabled = true, style, ...props }: ComponentProps<typeof KeyboardAvoidingView>) {
  const visible = useContext(ModalVisibilityContext);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [bottom, setBottom] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios' || !visible || !enabled) return;
    const subscription = Keyboard.addListener('keyboardWillChangeFrame', event => {
      Keyboard.scheduleLayoutAnimation(event);
      setBottom(Math.max(0, height - insets.bottom - event.endCoordinates.screenY + keyboardVerticalOffset));
    });
    return () => subscription.remove();
  }, [enabled, height, insets.bottom, keyboardVerticalOffset, visible]);
  if (Platform.OS !== 'ios') return <KeyboardAvoidingView {...props} behavior={behavior} keyboardVerticalOffset={keyboardVerticalOffset} enabled={enabled} style={style} />;
  return <View {...props}
    // nw-keep(measured-or-inset): keyboard overlap is measured from the native frame and retained during exit.
    style={[style, { paddingBottom: bottom }]} />;
}
