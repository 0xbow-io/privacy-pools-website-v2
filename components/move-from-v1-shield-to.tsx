import { Pressable, Text, View } from 'react-native';
import type { Address } from 'viem';

import { useTheme } from '@/components/theme-provider';
import { AppIcon } from '@/components/ui/app-icon';
import { ActionNotice, ActionNoticeText } from '@/components/ui/dialog-notice';
import { RecipientField } from '@/components/ui/form-controls';
import { SupportingText, transactionValueType } from '@/components/ui/typography';
import { Colors } from '@/constants/theme';
import type { ShieldTo } from '@/services/v1-move/shield-to';

export type ShieldToKind = 'mine' | ShieldTo['kind'];

const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`;

/** Which account here the move ends in. */
export function ShieldToChoice({ kind, typed, mine, busy, onKind, onTyped }: {
  kind: ShieldToKind; typed: string; mine: Address | null; busy: boolean;
  onKind: (kind: ShieldToKind) => void; onTyped: (typed: string) => void;
}) {
  // nw-keep(data-color): AppIcon receives the theme ink for the chosen account.
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const rows: { kind: ShieldToKind; title: string; text: string }[] = [
    { kind: 'mine', title: 'My account here', text: mine ? shortAddress(mine) : 'Signs in with your wallet' },
    { kind: 'other', title: 'Another account', text: 'One that is already set up' },
    { kind: 'v1-key', title: 'My v1 key', text: 'A new account made from your v1 account' },
  ];
  return (
    <View className="gap-[8px]" accessibilityRole="radiogroup">
      <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">Shield to</Text>
      {rows.map((row) => {
        const checked = row.kind === kind;
        return (
          <Pressable key={row.kind} testID={`v1-to-${row.kind}`} disabled={busy} accessibilityRole="radio"
            accessibilityState={{ checked, disabled: busy }} aria-checked={checked} onPress={() => onKind(row.kind)}
            className={`interaction-control min-h-[56px] flex-row items-center gap-[12px] rounded-control border px-[14px] py-[10px] ${checked ? 'border-control-border bg-control-surface' : 'border-border-light bg-transparent'}`}>
            <View className="flex-1">
              <Text className={transactionValueType}>{row.title}</Text>
              <SupportingText size="small">{row.text}</SupportingText>
            </View>
            <AppIcon name={checked ? 'circle-check-filled' : 'circle'} size={20} color={checked ? colors.success : colors.textMuted} />
          </Pressable>
        );
      })}
      {kind === 'other' && (
        <>
          <RecipientField testID="v1-account" accessibilityLabel="Owner on v2" placeholder="0x…" value={typed}
            onChangeText={onTyped} editable={!busy} spellCheck={false} autoComplete="off" />
          <ActionNotice tone="warning"><ActionNoticeText testID="v1-other-note">This address will own the funds. Only it can spend them.</ActionNoticeText></ActionNotice>
        </>
      )}
      {kind === 'v1-key' && (
        <SupportingText testID="v1-key-note">
          You sign in to it with an account key, not with a wallet. This v1 account gives you the same key again anytime. The first time, your wallet pays the gas to set it up, and that is public.
        </SupportingText>
      )}
    </View>
  );
}
