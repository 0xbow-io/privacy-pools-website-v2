import { InlineAction } from '@/components/ui/inline-action';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogText } from '@/components/ui/dialog-typography';
import { AppIcon } from '@/components/ui/app-icon';
import { useCallback, useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { usePoolSession } from '@/hooks/use-pool-session';

// A fixed grouped-dots mask: constant length so it never leaks the real key's
// size, and spaced so it wraps cleanly instead of clipping to one line.
const MASKED_KEY = Array.from({ length: 44 }, () => '••••').join(' ');

/**
 * Shows the portable account key (the deterministic derivation signature) so
 * the user can sign in elsewhere without a wallet. Spend-grade secret — the
 * copy is deliberately scary, and the key is masked behind a Reveal toggle
 * (shoulder-surfing, screen shares, screenshots). Copy still writes the real
 * key while masked, so hiding it costs no usability.
 */
export function AccountKeyExportModal({
  visible,
  onClose,
  onBack,
}: {
  visible: boolean;
  onClose: () => void;
  onBack?: () => void;
}) {
  const { exportAccountKey } = usePoolSession();
  const [result, setResult] = useState<{ source: typeof exportAccountKey; key: string } | null>(null);
  const accountKey = visible && result?.source === exportAccountKey ? result.key : null;
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Masked by default (spend-grade secret); the user taps Reveal to see it.
  // Re-masks when the modal closes so the next open starts hidden.
  const [revealed, setRevealed] = useState(false);

  const [scope, setScope] = useState({ visible, source: exportAccountKey });
  if (scope.visible !== visible || scope.source !== exportAccountKey) {
    setScope({ visible, source: exportAccountKey });
    setResult(null);
    setError(null);
    setCopied(false);
    setRevealed(false);
  }

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    exportAccountKey()
      .then((key) => { if (!cancelled) setResult({ source: exportAccountKey, key }); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : String(err)); });
    return () => { cancelled = true; };
  }, [visible, exportAccountKey]);

  const copy = useCallback(async () => {
    if (!accountKey) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(accountKey);
      } else {
        const Clipboard = await import('expo-clipboard');
        await Clipboard.setStringAsync(accountKey);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Copy failure isn't worth surfacing; the key is selectable on screen.
    }
  }, [accountKey]);

  return <AccountKeyExportDialog visible={visible} onClose={onClose} onBack={onBack} accountKey={accountKey} error={error} copied={copied} revealed={revealed} onReveal={() => setRevealed(v => !v)} onCopy={copy} />;
}

/** Keeps masking and display separate from key derivation and source ownership. */
export function AccountKeyExportDialog({
  visible, onClose, accountKey, error, copied, revealed, onReveal, onCopy, onBack,
  title = 'Export account key',
  name = 'account key',
  intro = 'Use this key to sign in on another device without a wallet.',
  warning = 'Anyone with it can spend your balance and read all past and future notes.',
}: {
  visible: boolean; onClose: () => void; accountKey: string | null; error: string | null; copied: boolean; revealed: boolean; onReveal: () => void; onCopy: () => void;
  onBack?: () => void; title?: string; name?: string; intro?: string; warning?: string;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  return (
    <UtilityDialog footer={<>
            <DialogButton onPress={onBack ?? onClose}>{onBack ? 'Back' : 'Cancel'}</DialogButton>
            <DialogButton variant="primary" onPress={onCopy}
              disabled={!accountKey}>{copied ? 'Copied' : 'Copy key'}</DialogButton>
           </>} visible={visible} onClose={onClose} title={title}>
          <DialogText >
            {intro}
          </DialogText>
          <DialogNotice tone="danger" title="Keep this key private">
            <DialogText>
              {warning}
            </DialogText>
          </DialogNotice>
          {error ? (
            <DialogText tone="danger">{error}</DialogText>
          ) : (
            <View className="gap-[6px]">
              {accountKey ? (
                <View className="self-end"><InlineAction onPress={onReveal} accessibilityLabel={`${revealed ? 'Hide' : 'Reveal'} ${name}`} trailing={
                  /* nw-keep(data-color): reveal icon uses the secondary theme token. */
                  <AppIcon name={revealed ? 'eye-off' : 'eye'} size={16} color={colors.textSecondary} />
                }>{revealed ? 'Hide' : 'Reveal'}</InlineAction></View>
              ) : null}
              <DialogText
                selectable={revealed}
                numberOfLines={4}
                tone={revealed ? 'default' : 'muted'}
                className="rounded-control border border-border-light px-[12px] py-[12px] font-pp-mono"
              >
                {accountKey ? (revealed ? accountKey : MASKED_KEY) : 'Unlocking…'}
              </DialogText>
            </View>
          )}

    </UtilityDialog>
  );
}
