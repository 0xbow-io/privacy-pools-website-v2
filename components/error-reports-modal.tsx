import { DialogText } from '@/components/ui/dialog-typography';
import { MenuToggle } from '@/components/ui/menu-controls';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { onErrorReportsEnabledChange, readErrorReportsEnabled, writeErrorReportsEnabled } from '@/services/error-reports-setting';

/** The switch's current value, kept in step with every writer. */
export function useErrorReportsEnabled(): boolean {
  const [enabled, setEnabled] = useState(() => readErrorReportsEnabled());
  useEffect(() => onErrorReportsEnabledChange(setEnabled), []);
  return enabled;
}

/** "Anonymous error reports": what is sent, and the per-device switch. */
export function ErrorReportsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const enabled = useErrorReportsEnabled();

  return (
    <UtilityDialog footer={<DialogButton variant="primary" onPress={onClose} testID="error-reports-done">Done</DialogButton>}
        visible={visible} onClose={onClose} title="Anonymous error reports">
          <View className="gap-[4px]">
            <DialogText >Sent only when something fails:</DialogText>
            <DialogText >• which step failed and why</DialogText>
            <DialogText >• the network and token</DialogText>
          </View>
          <DialogText >
            Never sent: your address, amounts, notes, transactions or IP.
          </DialogText>
          <MenuToggle label="Send anonymous error reports" checked={enabled} onValueChange={writeErrorReportsEnabled} testID="error-reports-switch" />

    </UtilityDialog>
  );
}
