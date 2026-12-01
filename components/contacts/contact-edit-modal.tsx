import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { TextField } from '@/components/ui/form-controls';
import { AppIcon } from '@/components/ui/app-icon';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { useToast } from '@/components/toast-provider';
import { useBackHandler } from '@/hooks/use-back-handler';
import { useContacts } from '@/hooks/use-contacts';
import { canonicalAddress, MAX_CONTACT_NAME_LENGTH } from '@/services/address-book-core';
import { copyText } from '@/services/copy-text';

/**
 * Name, rename or clear the saved name of one address. Local only: the name
 * is written to this device's contact list for the signed-in account and
 * never leaves it.
 */
export function ContactEditModal({ address, adding = false, withinModal = false, onClose }: {
  address: string | null;
  /** "Add address": the address is typed here (validated per chain format, deduped). */
  adding?: boolean;
  withinModal?: boolean;
  onClose: () => void;
}) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { toast } = useToast();
  const { contacts, setName, addContact, owner } = useContacts();
  const [typedAddress, setTypedAddress] = useState('');
  const visible = adding || !!address;
  const canon = canonicalAddress(adding ? typedAddress : address);
  const existing = canon ? contacts.find((c) => canonicalAddress(c.address)?.key === canon.key) ?? null : null;
  // Mounted per address (callers key it), so the field seeds once from the saved name.
  const [name, setNameText] = useState(() => existing?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (withinModal || Platform.OS !== 'web' || !visible) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', h, true);
    return () => document.removeEventListener('keydown', h, true);
  }, [visible, onClose, withinModal]);
  useBackHandler(!withinModal && visible, onClose);

  const save = useCallback((value: string) => {
    if (adding) {
      const err = addContact(typedAddress, value);
      if (err) { setError(err); return; }
      toast({ title: 'Address saved' });
      onClose();
      return;
    }
    if (!canon) return;
    const err = setName(canon.display, value);
    if (err) { setError(err); return; }
    if (!value.trim() && existing) toast({ title: 'Name removed' });
    onClose();
  }, [adding, addContact, typedAddress, canon, setName, existing, onClose, toast]);

  const copy = useCallback(async () => {
    if (!canon) return;
    if (await copyText(canon.display)) {
      setCopied(true);
      toast({ title: 'Address copied' });
    }
  }, [canon, toast]);

  if (!canon && !adding) return null;
  const dirty = adding ? !!name.trim() && !!typedAddress.trim() : name.trim() !== (existing?.name ?? '');

  return (
    <UtilityDialog withinModal={withinModal} size="compact" footer={<>
            {existing && !adding ? (
              <DialogButton variant="danger" onPress={() => save('')}
                accessibilityRole="button"
                testID="contact-edit-remove">Remove</DialogButton>
            ) : null}
            <DialogButton variant="secondary" onPress={onClose}
              accessibilityRole="button"
              testID="contact-edit-cancel">Cancel</DialogButton>
            <DialogButton variant="primary" onPress={() => save(name)}
              disabled={!owner || !dirty}
              accessibilityRole="button"
              accessibilityState={{ disabled: !owner || !dirty }}
              testID="contact-edit-save">Save</DialogButton>
           </>} dismissOnBackdrop closeTestID="contact-edit-close" backdropTestID="contact-edit-backdrop" visible={visible} onClose={onClose} title={adding ? 'Add contact' : existing ? 'Edit name' : 'Name this address'}>
      <View testID="contact-edit-modal" className="gap-[8px]">
          <DialogText weight="medium">Address</DialogText>
          {adding ? (
            <TextField comfortable
              autoFocus
              value={typedAddress}
              onChangeText={(t) => { setTypedAddress(t.trim()); setError(null); }}
              placeholder="0x… or G… address"
              // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!!owner}
              accessibilityLabel="Address"
              testID="contact-add-address"
              className="font-pp-mono" invalid={!!typedAddress && !canon}
            />
          ) : canon ? (
          <Pressable
            onPress={copy}
            className="interaction-control flex-row items-center gap-[10px] rounded-inner bg-background-secondary px-[12px] py-[10px]"
            accessibilityRole="button"
            accessibilityLabel="Copy address"
            testID="contact-edit-copy"
          >
            <Text selectable className="flex-1 font-pp-mono text-[12px] leading-[17px] text-text-secondary" testID="contact-edit-address">
              {canon?.display}
            </Text>
            {/* nw-keep(data-color): copy glyph switches to the success token once copied (vector-icon sink) */}
            <AppIcon name={copied ? "check" : "copy"} size={16} color={copied ? colors.success : colors.textMuted} />
          </Pressable>
          ) : null}

          <DialogText weight="medium" className="mt-[8px]">Name</DialogText>
          <TextField comfortable
            autoFocus={!adding}
            value={name}
            onChangeText={(t) => { setNameText(t); setError(null); }}
            onSubmitEditing={() => { if (owner) save(name); }}
            placeholder="Name"
            // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
            placeholderTextColor={colors.textMuted}
            maxLength={MAX_CONTACT_NAME_LENGTH}
            autoCorrect={false}
            returnKeyType="done"
            editable={!!owner}
            accessibilityLabel="Contact name"
            testID="contact-edit-name"
            invalid={!!error}
          />
          {error ? (
            <DialogText tone="danger" className="mt-[6px]" testID="contact-edit-error">{error}</DialogText>
          ) : (
            <DialogText tone="muted" className="mt-[6px]">
              {owner ? 'Saved on this device only.' : 'Sign in to save names.'}
            </DialogText>
          )}


      </View>
    </UtilityDialog>
  );
}
