import { SheetHandle, ModalCloseButton } from '@/components/ui/modal-parts';
import { ScrollView, View } from 'react-native';
import { Modal } from '@/components/ui/modal';
import { useTheme } from '@/components/theme-provider';
import { modalCardShadow } from '@/components/ui/web-style-shims';
import { HubErrorBoundary } from '@/components/home/hub-error-boundary';
import type { OpShell } from '@/components/op-shell';

/** Same utility-modal dimensions and presentation as Import Notes. */
export function ConsolidationShell({ children, visible = true, isSheet, onClose, closeBlocked, onCrashClose }: Pick<Parameters<typeof OpShell>[0], 'children' | 'visible' | 'isSheet' | 'onClose' | 'closeBlocked' | 'onCrashClose'>) {
  const { colorScheme } = useTheme();
  return (
    <Modal transparent visible={visible} animationType={isSheet ? 'slide' : 'fade'} onRequestClose={() => { if (!closeBlocked) onClose(); }}>
      <View className={`flex-1 items-center bg-overlay ${isSheet ? 'justify-end' : 'justify-center p-[20px]'}`}>
        <View testID="consolidation-dialog" role="dialog" accessibilityLabel="Consolidate notes" className={`relative w-full items-center gap-[16px] border border-border bg-card-background p-[24px] ${isSheet ? 'max-w-full max-h-[94%] rounded-t-card rounded-b-none border-b-0 pt-[28px]' : 'max-w-[560px] max-h-[88%] rounded-card'}`}
          // nw-keep(platform-css): modal-card drop shadow (shared, scheme-tinted), as on the Import Notes modal
          style={modalCardShadow(colorScheme)}>
          {isSheet && <SheetHandle  />}
          <View className="absolute top-[16px] right-[16px] z-[10]">
            <ModalCloseButton accessibilityLabel="Close consolidation" onPress={onClose} disabled={closeBlocked} />
          </View>
          <HubErrorBoundary onRetry={onCrashClose ?? onClose} retryable={!closeBlocked} retryLabel="Close">
            <ScrollView keyboardShouldPersistTaps="always" className="min-h-0 shrink w-full" contentContainerClassName="items-center gap-[16px]">{children}</ScrollView>
          </HubErrorBoundary>
        </View>
      </View>
    </Modal>
  );
}
