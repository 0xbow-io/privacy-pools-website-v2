import { OperationActions } from '@/components/ui/dialog-actions';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogText } from '@/components/ui/dialog-typography';
import { TextField, FieldSurface } from '@/components/ui/form-controls';
import { AppIcon } from '@/components/ui/app-icon';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { usePoolSession } from '@/hooks/use-pool-session';

/**
 * Paste-an-account-key sign-in form, shared by the connect-wallet modal and
 * the home card's wallet flip. Builds a wallet-less session: enough to see
 * balances and withdraw/transfer through the relayer — for users who don't
 * want to reveal the note-owner wallet to this browser at all.
 *
 * The pasted key is a secret, so the field is BLURRED until the eye in its
 * corner reveals it (Pat, 2026-09-03). `secureTextEntry` is single-line only
 * and would turn a multi-line key into one row of dots, so a CSS blur on the
 * text is the multi-line equivalent; on native the blur filter is not
 * available and the field simply shows the key.
 */
export function AccountKeySignIn({
  colors,
  onDone,
  onBack,
}: {
  colors: typeof Colors.light;
  onDone: () => void;
  onBack?: () => void;
}) {
  const { signInWithAccountKey } = usePoolSession();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);

  const submit = async () => {
    if (busy || !value.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await signInWithAccountKey(value.trim());
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const masked = Platform.OS === 'web' && !revealed && value.length > 0;

  return (
    <View className="gap-[10px]">
      <DialogText >
        Paste a key you exported earlier to sign in without a wallet. An
        account key can withdraw and transfer. A view-only key only shows
        balances and history.
      </DialogText>
      {/* The border sits on the wrapper so the blur only touches the text,
          and the eye can be pinned to the field's corner. */}
      <FieldSurface className="relative">
        <TextField comfortable embedded
          value={value}
          onChangeText={(text) => { setValue(text); setError(null); }}
          placeholder="Paste account key or view-only key…"
          // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
          placeholderTextColor={colors.textMuted}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          testID="account-key-input"
          className="min-h-[96px] pr-[52px] font-pp-mono"
          // nw-keep(platform-css): textAlignVertical is not a css-interop-compatible property (the
          // [textAlignVertical:top] arbitrary class compiles to nothing on native); filter is a
          // web-only CSS property with no className path in react-native-web.
          style={{ textAlignVertical: 'top', ...(masked ? { filter: 'blur(4px)' } : null) } as never}
        />
        {value.length > 0 && Platform.OS === 'web' ? (
          <Pressable
            onPress={() => setRevealed((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide account key' : 'Show account key'}
            testID="account-key-reveal"
            className="interaction-surface rounded-control absolute bottom-[4px] right-[4px] h-[44px] w-[44px] items-center justify-center"
          >
            {/* nw-keep(data-color): icon color is a theme token into the vector-icon sink */}
            <AppIcon name={revealed ? "eye-off" : "eye"} size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </FieldSurface>
      {error ? (
        <DialogText tone="danger">{error}</DialogText>
      ) : null}
      <OperationActions inline={!onBack}>
        {onBack && <DialogButton onPress={onBack}>Back to wallets</DialogButton>}
        <DialogButton onPress={submit} disabled={busy || !value.trim()} variant="primary">
          {busy ? 'Unlocking…' : 'Sign in'}
        </DialogButton>
      </OperationActions>
    </View>
  );
}
