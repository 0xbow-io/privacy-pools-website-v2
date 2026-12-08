import { CARD_SURFACE } from '@/components/ui/card';
import { DialogActions } from './utility-dialog';
import { DialogTitle, DialogText } from './dialog-typography';
import { DialogButton } from './dialog-button';
import { TooltipPortal as ViewportPortal } from './tooltip-portal';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, View, type ViewStyle } from 'react-native';

import { Modal } from '@/components/ui/modal';
import type { LinkLeaveCopy } from '@/services/link-leave-guard';

const OVERLAY_POSITION: ViewStyle = Platform.OS === 'web'
  ? ({ position: 'fixed' } as unknown as ViewStyle)
  : { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };

/**
 * "Did you copy the link?" before leaving a screen whose link is the
 * recipient's only way to the money (services/link-leave-guard.ts).
 *
 * Copy link and close copies first and closes only if the copy landed: the
 * caller's onCopy returns whether it did, and a failed copy keeps the dialog
 * up rather than dropping the link it exists to protect.
 */
export function LinkLeaveConfirm({
  visible,
  copy,
  onCopy,
  onLeave,
  onCancel,
  testID = 'link-leave-confirm',
}: {
  visible: boolean;
  copy: LinkLeaveCopy;
  onCopy: () => Promise<boolean>;
  onLeave: () => void;
  onCancel: () => void;
  testID?: string;
}) {
  const [copyFailed, setCopyFailed] = useState(false);
  const panelRef = useRef<View>(null);
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    const panel = panelRef.current as unknown as HTMLElement | null;
    const previous = document.activeElement as HTMLElement | null;
    if (!panel) return;
    const buttons = () => Array.from(panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    buttons()[0]?.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.type === 'keyup') {
          setCopyFailed(false);
          onCancel();
        }
      } else if (event.type === 'keydown' && event.key === 'Tab') {
        const items = buttons();
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        if (event.shiftKey ? index <= 0 : index === items.length - 1 || index < 0) {
          event.preventDefault();
          (event.shiftKey ? items.at(-1) : items[0])?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKey, true);
    document.addEventListener('keyup', handleKey, true);
    return () => {
      document.removeEventListener('keydown', handleKey, true);
      document.removeEventListener('keyup', handleKey, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [visible, onCancel]);
  if (!visible) return null;
  const card = (
      <View
        className="inset-0 z-[1000001] items-center justify-center bg-overlay p-[16px]"
        // nw-keep(platform-css): fixed on web so it sits over the flow sheets (z 999999), which RN-web's Modal (z 9999) would not
        style={OVERLAY_POSITION}
      >
        <View ref={panelRef} role="dialog" accessibilityViewIsModal aria-modal={true} aria-label={copy.title} testID={testID} className={`w-full max-w-[420px] max-h-full shrink gap-[16px] ${CARD_SURFACE} p-[20px]`}>
          <DialogTitle>{copy.title}</DialogTitle>
          <ScrollView className="min-h-0 shrink" contentContainerClassName="gap-[16px]" keyboardShouldPersistTaps="handled">
          <DialogText>{copy.body}</DialogText>
          {copyFailed ? (
            <DialogText tone="danger" accessibilityRole="alert">
              {copy.copyFailed ?? 'Could not copy. Copy the link from the screen, then close.'}
            </DialogText>
          ) : null}
          </ScrollView>
          <DialogActions>
            <DialogButton
              testID={`${testID}-cancel`}
              onPress={() => { setCopyFailed(false); onCancel(); }}
            >
              Cancel
            </DialogButton>
            <DialogButton
              testID={`${testID}-leave`}
              onPress={() => { setCopyFailed(false); onLeave(); }}
            >
              Leave anyway
            </DialogButton>
            <DialogButton variant="primary"
              testID={`${testID}-copy`}
              onPress={() => {
                void (async () => {
                  // A throwing copy is a failed copy: the dialog stays up and says so.
                  const ok = await onCopy().catch(() => false);
                  setCopyFailed(!ok);
                  if (ok) onLeave();
                })();
              }}
            >
              {copy.copyLabel ?? 'Copy link and close'}
            </DialogButton>
          </DialogActions>
        </View>
      </View>
  );
  if (Platform.OS === 'web') return <ViewportPortal>{card}</ViewportPortal>;
  return (
    <Modal animationType="fade" transparent visible onRequestClose={onCancel}>
      {card}
    </Modal>
  );
}
