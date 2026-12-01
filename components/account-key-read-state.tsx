import { DialogActions } from '@/components/ui/dialog-actions';
import { View } from 'react-native';
import { InlineFigureSkeleton } from '@/components/ui/share-figure';
import { DialogText } from '@/components/ui/dialog-typography';
import { DialogButton } from '@/components/ui/dialog-button';

/** An unread store is neither an empty account nor a successful read. */
export function AccountKeyReadState({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  return failed ? <View className="gap-[12px]">
    <DialogText tone="danger">Saved account keys could not be read on this device.</DialogText>
    <DialogActions><DialogButton onPress={onRetry}>Retry</DialogButton></DialogActions>
  </View> : <DialogText accessibilityLabel="Loading saved account keys"><InlineFigureSkeleton width={144} label="Loading saved account keys" /></DialogText>;
}
