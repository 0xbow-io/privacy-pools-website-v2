import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { AccountKeyExportDialog, AccountKeyExportModal } from '@/components/account-key-export-modal';
import { useTheme } from '@/components/theme-provider';
import { AppIcon } from '@/components/ui/app-icon';
import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { Colors } from '@/constants/theme';
import { usePoolSession } from '@/hooks/use-pool-session';
import type { PoolKeyKind } from '@/services/view-only-key';

const POOL_KEYS: Record<PoolKeyKind, { title: string; name: string; summary: string; intro: string; warning: string }> = {
  'view-only': {
    title: 'View-only key',
    name: 'view-only key',
    summary: 'Sign in to see balances and history. Cannot spend.',
    intro: 'Paste this key under "Use an account key" to open the account without spending rights.',
    warning: 'Anyone with it can see your balance and all past and future activity. Sharing it cannot be undone.',
  },
  viewing: {
    title: 'Private viewing key',
    name: 'private viewing key',
    summary: 'Decrypts your notes. Cannot spend.',
    intro: 'This key decrypts the notes sent to your account.',
    warning: 'Anyone with it can read all past and future notes. Sharing it cannot be undone.',
  },
  nullifying: {
    title: 'Nullifying key',
    name: 'nullifying key',
    summary: 'Shows which notes are spent. Cannot spend alone.',
    intro: 'This key shows which of your notes are spent.',
    warning: 'Together with the private viewing key it shows your full history. Sharing it cannot be undone.',
  },
  revocable: {
    title: 'Revocable key',
    name: 'revocable key',
    summary: 'Authorizes spending.',
    intro: 'This key authorizes spending from your account.',
    warning: 'Together with your other keys it can spend your balance. Never share it.',
  },
};

type Choice = 'account' | PoolKeyKind;

/** Lists the keys the current session can hand out, then shows one at a time. */
export function ExportKeysModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { passkeyActive, viewOnly } = usePoolSession();
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const [choice, setChoice] = useState<Choice | null>(null);
  if (!visible && choice) setChoice(null);

  const back = useCallback(() => setChoice(null), []);
  // A passkey session has no wallet signature, so no account key to export.
  const choices: { key: Choice; title: string; summary: string }[] = [
    ...(passkeyActive || viewOnly ? [] : [{ key: 'account' as const, title: 'Account key', summary: 'Full access, including spending.' }]),
    ...(Object.keys(POOL_KEYS) as PoolKeyKind[])
      .filter((kind) => !viewOnly || kind !== 'revocable')
      .map((kind) => ({ key: kind, title: POOL_KEYS[kind].title, summary: POOL_KEYS[kind].summary })),
  ];

  return (
    <>
      <UtilityDialog visible={visible && !choice} onClose={onClose} title="Export keys">
        <View className="gap-[8px]">
          {choices.map(({ key, title, summary }) => (
            <Pressable
              key={key}
              onPress={() => setChoice(key)}
              accessibilityRole="button"
              accessibilityLabel={title}
              testID={`export-key-${key}`}
              className="interaction-control min-h-[44px] flex-row items-center gap-[12px] rounded-control border border-border-light px-[14px] py-[10px]"
            >
              <View className="min-w-0 flex-1">
                <DialogText tone="default" weight="medium">{title}</DialogText>
                <DialogText>{summary}</DialogText>
              </View>
              {/* nw-keep(data-color): glyph color is a theme token into the vector-icon sink */}
              <AppIcon name="chevron-right" size={16} color={colors.textSecondary} />
            </Pressable>
          ))}
        </View>
      </UtilityDialog>
      <AccountKeyExportModal visible={visible && choice === 'account'} onClose={onClose} onBack={back} />
      {visible && choice && choice !== 'account' ? <PoolKeyDialog key={choice} kind={choice} onClose={onClose} onBack={back} /> : null}
    </>
  );
}

/** Mounted per key and only while open, so closing drops the key from memory. */
function PoolKeyDialog({ kind, onClose, onBack }: { kind: PoolKeyKind; onClose: () => void; onBack: () => void }) {
  const { exportPoolKey } = usePoolSession();
  // Reveal and copy belong to this export, including a clipboard write that
  // finishes after the user has switched accounts.
  const [result, setResult] = useState<{
    source: typeof exportPoolKey;
    key?: string;
    error?: string;
    revealed?: boolean;
    copied?: boolean;
  } | null>(null);
  const current = result?.source === exportPoolKey ? result : null;
  const key = current?.key ?? null;
  const setCopied = (copied: boolean) => {
    setResult((prev) => prev?.source === exportPoolKey ? { ...prev, copied } : prev);
  };

  useEffect(() => {
    let cancelled = false;
    exportPoolKey(kind)
      .then((text) => { if (!cancelled) setResult({ source: exportPoolKey, key: text }); })
      .catch((err) => { if (!cancelled) setResult({ source: exportPoolKey, error: err instanceof Error ? err.message : String(err) }); });
    return () => { cancelled = true; };
  }, [kind, exportPoolKey]);

  const copy = async () => {
    if (!key) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) await navigator.clipboard.writeText(key);
      else await (await import('expo-clipboard')).setStringAsync(key);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Copy failure isn't worth surfacing; the key is selectable on screen.
    }
  };

  const { title, name, intro, warning } = POOL_KEYS[kind];
  return (
    <AccountKeyExportDialog visible onClose={onClose} onBack={onBack} title={title} name={name} intro={intro} warning={warning}
      accountKey={key} error={current?.error ?? null} copied={!!current?.copied} revealed={!!current?.revealed && !!key}
      onReveal={() => setResult((prev) => prev ? { ...prev, revealed: !prev.revealed } : prev)} onCopy={() => { void copy(); }} />
  );
}
