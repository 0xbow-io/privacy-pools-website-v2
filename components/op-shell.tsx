import { DialogTitle } from '@/components/ui/dialog-typography';
import { ModalCloseButton, SheetHandle } from '@/components/ui/modal-parts';
import { Modal } from '@/components/ui/modal';
import type { ReactNode } from 'react';
import { WEB_FIXED_POSITION } from '@/components/ui/web-style-shims';
import { Pressable, ScrollView, View, type ViewStyle } from 'react-native';
import { InlineOpPortal } from '@/components/inline-op-portal';
import { HubErrorBoundary } from '@/components/home/hub-error-boundary';
import { useBackHandler } from '@/hooks/use-back-handler';


/**
 * Presentation switch for the operation flows (withdraw / send / request):
 * the SAME step content renders either as the overlay modal (mobile,
 * deep links, pool pages) or re-parented into the desktop
 * action hub's inline host (modal-less widget UX). All state stays in the
 * provider; this only decides where the card draws.
 */
export function OpShell({
  inline,
  visible = true,
  isSheet,
  onClose,
  cardClassName,
  cardStyle,
  closeBlocked,
  showClose = true,
  title,
  onCrashClose,
  children,
}: {
  inline: boolean;
  visible?: boolean;
  isSheet: boolean;
  isDark: boolean;
  onClose: () => void;
  cardClassName: string;
  cardStyle?: ViewStyle | ViewStyle[];
  /** The provider's close is refused right now (swap executing, withdrawal loading). */
  closeBlocked?: boolean;
  showClose?: boolean;
  title?: string;
  /** What the crash fallback's button runs; the provider's real close, not a leave-confirm. */
  onCrashClose?: () => void;
  children: ReactNode;
}) {
  // Android back closes the sheet (the inline desktop host has no back).
  useBackHandler(!inline && visible, onClose);
  // The boundary lives HERE, around the children, so a crash is drawn where the
  // card was: inside the hub's inline host, or inside the sheet / modal overlay.
  // Outside the shell it would land in the page flow, with the overlay gone.
  children = (
    <HubErrorBoundary onRetry={onCrashClose ?? onClose} retryable={!closeBlocked} retryLabel="Close">
      {children}
    </HubErrorBoundary>
  );
  if (inline) {
    if (!visible) return null;
    return (
      <InlineOpPortal>
        {/* relative: the card children include absolutely-positioned bits
            (close button). gap matches the overlay card rhythm. */}
        <View className="relative w-full grow items-center gap-[16px] max-[540px]:gap-[12px]">{children}</View>
      </InlineOpPortal>
    );
  }
  const overlay = (
    <View
      className={`flex-1 inset-0 z-[999999] items-center ${isSheet ? 'justify-end' : 'justify-center'}`}
      // nw-keep(platform-css): web-only position:fixed backdrop anchor (empty on native)
      style={WEB_FIXED_POSITION}
    >
      <Pressable
        className="absolute inset-0 bg-overlay"
        onPress={onClose}
      />
      <View role="dialog" className={`${cardClassName} max-h-[94%]`} style={cardStyle}>
        {isSheet && <SheetHandle />}
        {title ? (
          <View className="w-full flex-row items-center justify-between">
            <DialogTitle className="flex-1">{title}</DialogTitle>
            {showClose && <ModalCloseButton disabled={closeBlocked} onPress={onClose} />}
          </View>
        ) : showClose && <ModalCloseButton floating disabled={closeBlocked} onPress={onClose} />}
        <ScrollView className="w-full grow-0 shrink" contentContainerClassName="items-center gap-[16px]" keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      </View>
    </View>
  );
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>{overlay}</Modal>;
}
