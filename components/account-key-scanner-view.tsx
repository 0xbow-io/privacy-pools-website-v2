import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { DialogActions } from '@/components/ui/dialog-actions';
import type { ReactNode } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogText } from '@/components/ui/dialog-typography';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { formatTransferCode } from '@/services/account-key-transfer';

/** Camera permissions and scanning stay with the native owner; this view never opens a camera. */
export function AccountKeyScannerView({ permission, state, code, camera, error, onRequestPermission, onOpenSettings, onRetry, onBack }: {
  permission: { granted: boolean; canAskAgain: boolean } | null;
  state: 'scan' | 'opening' | 'failed'; code: string; camera: ReactNode; error?: string | null;
  onRequestPermission: () => void; onOpenSettings: () => void; onRetry: () => void; onBack: () => void;
}) {
  const { colorScheme } = useTheme();
  const { width, height } = useWindowDimensions();
  const previewSize = Math.min(width - 40, 280, Math.max(96, height - 260));
  if (!permission) return <View className="items-center gap-[12px] py-[20px]">
    <ProgressIndicator color={Colors[colorScheme].textSecondary} />
    <DialogText>Checking camera permission…</DialogText>
  </View>;
  if (!permission.granted) return <View className="gap-[12px]">
    <DialogNotice tone="neutral">
      <DialogText>{permission.canAskAgain ? 'Allow the camera to scan the QR.' : 'Camera access is off. Enable it in Settings to scan the QR.'}</DialogText>
    </DialogNotice>
    <DialogActions>
      <DialogButton onPress={onBack}>Back to code</DialogButton>
      <DialogButton variant="primary" onPress={permission.canAskAgain ? onRequestPermission : onOpenSettings}>
      {permission.canAskAgain ? 'Allow camera' : 'Open Settings'}
    </DialogButton>
    </DialogActions>
  </View>;
  return <View className="gap-[12px]">
    {state === 'failed' ? <DialogNotice tone="danger">
      <DialogText>{error || 'The QR could not be opened. Check the code and try again.'}</DialogText>
    </DialogNotice> : <View className="self-center overflow-hidden rounded-card bg-[#000000]"
      // nw-keep(measured-or-inset): leave room for the scanner actions on short viewports.
      style={{ width: previewSize, height: previewSize }}>
      {state === 'scan' ? camera : <View className="flex-1 items-center justify-center gap-[10px]">
        <ProgressIndicator color="#FFFFFF" />
        <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-[#FFFFFF]">Decrypting…</Text>
      </View>}
    </View>}
    <Text className="text-center font-pp-mono text-[14px] tracking-[2px] text-text-secondary">{formatTransferCode(code)}</Text>
    {state !== 'opening' && <DialogActions>
      <DialogButton onPress={onBack}>Back to code</DialogButton>
      {state === 'failed' && <DialogButton onPress={onRetry} testID="ak-scan-retry" variant="primary">Try again</DialogButton>}
    </DialogActions>}
  </View>;
}
