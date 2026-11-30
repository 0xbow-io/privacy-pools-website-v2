import { ProgressIndicator } from '@/components/ui/progress-indicator';
import { DialogText } from '@/components/ui/dialog-typography';
import { DialogActions } from '@/components/ui/dialog-actions';
import { DialogButton } from '@/components/ui/dialog-button';
import { InlineAction } from '@/components/ui/inline-action';
import { AppIcon } from '@/components/ui/app-icon';
import { Pressable, View } from 'react-native';

import { Colors } from '@/constants/theme';
import { usePasskeyAccount } from '@/components/passkey-account-context';
import { truncateAddress } from '@/services/hex-format';

/**
 * Native passkey sign-in + account picker (privacypools.com passkey). Renders
 * nothing on the web or on a device without passkeys. Shows public data only.
 */
export function PasskeySignInPanel({ colors, onDone, secondarySignIn = false }: { colors: typeof Colors.light; onDone?: () => void; secondarySignIn?: boolean }) {
  const { available, passkeyAddress, accounts, activeId, busy, error, signIn, create, pick } = usePasskeyAccount();
  if (!available) return null;

  const signInInk = secondarySignIn ? colors.text : colors.buttonActionText;
  const thenDone = (ok: boolean) => {
    if (ok) onDone?.();
  };

  return (
    <View className="gap-[10px]">
      {!passkeyAddress ? (
        <DialogActions>
          <DialogButton onPress={() => { void create().then(thenDone); }} disabled={busy}>Create a passkey</DialogButton>
          <DialogButton variant={secondarySignIn ? 'secondary' : 'primary'} onPress={() => { void signIn().then(thenDone); }} disabled={busy}
            // nw-keep(data-color): the shared action passes theme colors to native spinner and icon props.
            leading={busy ? <ProgressIndicator color={signInInk} /> : <AppIcon name="fingerprint" size={20} color={signInInk} />}>Sign in with passkey</DialogButton>
        </DialogActions>
      ) : (
        <>
          <DialogText weight="medium">Choose an account</DialogText>
          {accounts.map((a) => {
            const active = a.id === activeId;
            return (
              <Pressable
                key={a.id}
                onPress={() => { void pick(a.id).then(thenDone); }}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled: busy }}
                className={`interaction-control min-h-[60px] flex-row items-center gap-[12px] rounded-control border bg-background px-[16px] py-[12px] ${active ? 'border-tint' : 'border-border-light'}`}
              >
                <AppIcon name={a.kind === 'passkey' ? "fingerprint" : "key"} size={18} color={colors.textSecondary} />
                <View className="flex-1">
                  <DialogText tone="default" weight="semibold">{a.label}</DialogText>
                  <DialogText >{truncateAddress(a.address)}</DialogText>
                </View>
                {active && <AppIcon name="check" size={18} color={colors.tint} />}
              </Pressable>
            );
          })}
          <InlineAction onPress={() => { void signIn({ anyPasskey: true }).then(thenDone); }} disabled={busy}>Use another passkey</InlineAction>
        </>
      )}
      {error && <DialogText tone="danger" className="text-center">{error}</DialogText>}
    </View>
  );
}
