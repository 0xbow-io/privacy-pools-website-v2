import { ActionNotice, ActionNoticeText } from '@/components/ui/dialog-notice';
import { View, Pressable } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { DialogText } from './dialog-typography';
import { AppIcon } from './app-icon';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';

/** Encoded receipts are ASCII; larger bundles remain shareable without a QR. */
export function ReceiptQr({ value }: { value: string }) {
  if (!value) return null;
  if (value.length > 1500) return <ActionNotice tone="neutral" testID="receipt-qr-fallback"><ActionNoticeText>Use the link below to share this receipt.</ActionNoticeText></ActionNotice>;
  return <View className="self-center rounded-control bg-white p-[12px]">
    {/* nw-keep(svg-or-canvas): fixed QR colors preserve scan contrast in either theme. */}
    <QRCode value={value} size={172} backgroundColor="#FFFFFF" color="#000000" />
  </View>;
}

/** Bounded preview; copying always uses the caller's complete encoded payload. */
export function ReceiptCopy({ label, value, copied, onCopy }: { label: string; value: string; copied: boolean; onCopy: () => void }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  return <View className="w-full min-w-0 gap-[8px]">
    <DialogText weight="medium" tone="default">{label}</DialogText>
    <Pressable accessibilityRole="button" accessibilityLabel={`Copy ${label.toLowerCase()}`} onPress={onCopy} className="interaction-surface min-h-[48px] gap-[12px] rounded-control border border-border p-[12px]">
      <DialogText numberOfLines={3}>{value}</DialogText>
      <View className="flex-row items-center justify-end gap-[6px]">
        {/* nw-keep(data-color): semantic copied state into the icon color sink. */}
        <AppIcon name={copied ? 'check' : 'copy'} size={16} color={copied ? colors.success : colors.textSecondary} />
        <DialogText tone={copied ? 'success' : 'default'} weight="medium">{copied ? 'Copied' : 'Copy'}</DialogText>
      </View>
    </Pressable>
  </View>;
}
