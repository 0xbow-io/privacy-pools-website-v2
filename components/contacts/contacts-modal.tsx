import { Modal } from '@/components/ui/modal';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogText } from '@/components/ui/dialog-typography';
import { DialogButton } from '@/components/ui/dialog-button';
import { SearchField, TextField } from '@/components/ui/form-controls';
import { AppIcon, type IconName } from '@/components/ui/app-icon';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { useToast } from '@/components/toast-provider';
import { useContacts } from '@/hooks/use-contacts';
import { ContactEditModal } from '@/components/contacts/contact-edit-modal';
import { CAN_PICK_FILE, pickContactsFile, saveContactsFile } from '@/components/contacts/contacts-file';
import { WEB_NO_OUTLINE } from '@/components/ui/web-style-shims';
import { applyContactsImport, buildContactsExport, CONTACTS_EXPORT_FILENAME, importSummary, parseContactsImport, planContactsImport, canonicalAddress, shortAddress, type ImportPlan } from '@/services/address-book-core';

type Pending = { plan: ImportPlan; invalid: number };

/**
 * Settings > Contacts: the saved names, with import and export. The file
 * holds address, name and the day each name was set. Nothing about notes,
 * payouts or the account.
 */
export function ContactsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { toast } = useToast();
  const { owner, contacts, replaceAll, recipients } = useContacts();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [replaceNames, setReplaceNames] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [query, setQuery] = useState('');

  // Callers mount this only while open, so every opening starts clean.

  const closeEditor = () => { setEditing(null); setAdding(false); };

  const readImport = useCallback((text: string) => {
    setResult(null);
    const parsed = parseContactsImport(text);
    if (!parsed.ok) { setError(parsed.error); setPending(null); return; }
    setError(null);
    setPasteOpen(false);
    setPasteText('');
    setReplaceNames(false);
    setPending({ plan: planContactsImport(contacts, parsed.contacts), invalid: parsed.invalid });
  }, [contacts]);

  const onImport = useCallback(async () => {
    if (!CAN_PICK_FILE) { setPasteOpen(true); setError(null); return; }
    const picked = await pickContactsFile();
    if (!picked) return;
    if ('error' in picked) { setError(picked.error); return; }
    readImport(picked.text);
  }, [readImport]);

  const confirmImport = useCallback(() => {
    if (!pending) return;
    const r = applyContactsImport(contacts, pending.plan, { replaceNames, invalid: pending.invalid, now: Date.now() });
    if (r.added + r.renamed > 0 && !replaceAll(r.list)) { setError('Could not save on this device.'); return; }
    const line = importSummary(r);
    setPending(null);
    setResult(line);
    toast({ title: 'Contacts imported', description: line, variant: 'success' });
  }, [pending, contacts, replaceNames, replaceAll, toast]);

  const onExport = useCallback(async () => {
    setResult(null);
    if (contacts.length === 0) return;
    const ok = await saveContactsFile(buildContactsExport(contacts), CONTACTS_EXPORT_FILENAME);
    if (ok) toast({ title: `${contacts.length} contact${contacts.length === 1 ? '' : 's'} exported` });
  }, [contacts, toast]);

  // Addresses you paid that have no name yet: one tap names them.
  const unnamed = useMemo(() => {
    const named = new Set(contacts.map((c) => canonicalAddress(c.address)?.key));
    const q = query.trim().toLowerCase();
    return recipients
      .filter((r) => !named.has(canonicalAddress(r.address)?.key))
      .filter((r) => !q || r.address.toLowerCase().includes(q))
      .slice(0, 30);
  }, [contacts, recipients, query]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? contacts.filter((c) => c.name.toLowerCase().includes(q) || c.address.toLowerCase().includes(q)) : contacts;
  }, [contacts, query]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={adding || editing ? closeEditor : onClose}>
      {adding || editing ? (
        <ContactEditModal key={editing ?? 'add'} address={editing} adding={adding} withinModal onClose={closeEditor} />
      ) : (
      <UtilityDialog withinModal visible={visible} onClose={onClose} title={contacts.length ? `Contacts (${contacts.length})` : 'Contacts'} size="compact" closeTestID="contacts-close" bodyTestID="contacts-modal"
        headerAction={contacts.length > 0 && <DialogButton accessibilityLabel="Export contacts" onPress={onExport} testID="contacts-export">Export</DialogButton>}
        footer={pending ? (<>
          <DialogButton onPress={() => setPending(null)} testID="contacts-review-cancel">Cancel</DialogButton>
          <DialogButton variant="primary" onPress={confirmImport} testID="contacts-review-confirm">Import</DialogButton>
        </>) : pasteOpen ? (<>
          <DialogButton onPress={() => setPasteOpen(false)}>Cancel</DialogButton>
          <DialogButton variant="primary" onPress={() => readImport(pasteText)} disabled={!pasteText.trim()} testID="contacts-paste-read">Continue</DialogButton>
        </>) : (<>
          <DialogButton onPress={onImport} disabled={!owner} testID="contacts-import">Import contacts</DialogButton>
          <DialogButton variant="primary" onPress={() => { setResult(null); setAdding(true); }} disabled={!owner} testID="contacts-add">Add contact</DialogButton>
        </>)}>
          {error ? (
            <DialogText tone="danger" className="shrink-0" testID="contacts-error">{error}</DialogText>
          ) : null}
          {result ? (
            <View className="shrink-0 flex-row items-center gap-[8px] rounded-inner bg-background-secondary px-[12px] py-[9px]" testID="contacts-result">
              {/* nw-keep(data-color): check glyph is the success token (vector-icon sink) */}
              <AppIcon name="circle-check-filled" size={16} color={colors.success} />
              <DialogText tone="default" weight="medium" className="flex-1">{result}</DialogText>
            </View>
          ) : null}

          {pasteOpen ? (
            <View className="shrink-0 gap-[8px]">
              <TextField comfortable
                value={pasteText}
                onChangeText={setPasteText}
                multiline
                placeholder="Paste a contacts file"
                // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                testID="contacts-paste"
                className="h-[110px]"
                // nw-keep(platform-css): web-only outline reset, the field draws its own border
                style={WEB_NO_OUTLINE}
              />

            </View>
          ) : null}

          {pending ? (
            <View className="shrink-0 gap-[10px] rounded-inner border border-border-light p-[14px]" testID="contacts-review">
              <DialogText tone="default" weight="semibold">
                {`${pending.plan.added.length} new${pending.plan.unchanged ? `, ${pending.plan.unchanged} already saved` : ''}${pending.invalid ? `, ${pending.invalid} unreadable` : ''}`}
              </DialogText>
              {pending.plan.conflicts.length > 0 ? (
                <Pressable
                  onPress={() => setReplaceNames((v) => !v)}
                  className="flex-row items-start gap-[8px]"
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: replaceNames }}
                  testID="contacts-review-replace"
                >
                  {/* nw-keep(data-color): checkbox glyph color is a theme token (vector-icon sink) */}
                  <AppIcon name={replaceNames ? "square-check-filled" : "square"} size={18} color={replaceNames ? colors.buttonPrimary : colors.textMuted} />
                  <DialogText tone="default" className="flex-1">
                    {`Use the file's name for ${pending.plan.conflicts.length} address${pending.plan.conflicts.length === 1 ? '' : 'es'} you named differently`}
                  </DialogText>
                </Pressable>
              ) : null}

            </View>
          ) : null}

          {contacts.length > 6 ? (
            <View className="shrink-0">
              <SearchField
                value={query}
                onChangeText={setQuery}
                placeholder="Search by name or address"
                // nw-keep(data-color): placeholder color is a TextInput sink (theme token, no className path)
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                testID="contacts-search"
                className="w-full"
                // nw-keep(platform-css): web-only outline reset, the field draws its own border
                style={WEB_NO_OUTLINE}
              />
            </View>
          ) : null}

          <View>
            {!owner ? (
              <EmptyState icon="lock" title="Sign in to see your contacts" colors={colors} />
            ) : query.trim() && shown.length === 0 && unnamed.length === 0 ? (
              <EmptyState icon="users" title="No contacts match your search." colors={colors} />
            ) : contacts.length === 0 && unnamed.length === 0 ? (
              <EmptyState icon="users" title="No contacts yet" hint="Save a name for an address you use." colors={colors} />
            ) : shown.map((c) => (
              <Pressable
                key={c.address}
                onPress={() => setEditing(c.address)}
                className="flex-row items-center gap-[12px] py-[10px] interaction-surface active:bg-control-pressed"
                accessibilityRole="button"
                accessibilityLabel={`${c.name}, ${c.address}. Edit`}
                testID={`contacts-row-${c.address}`}
              >
                <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-primary-soft">
                  <DialogText weight="semibold" className="text-primary">{Array.from(c.name)[0]!.toUpperCase()}</DialogText>
                </View>
                <View className="min-w-0 flex-1">
                  <Text numberOfLines={1} className="font-pp-sans-semi-bold text-[16px] leading-[22px] text-text">{c.name}</Text>
                  <Text numberOfLines={1} className="font-pp-mono text-[13px] text-text-muted">{shortAddress(c.address)}</Text>
                </View>
                {/* nw-keep(data-color): pencil glyph is the muted text token (vector-icon sink) */}
                <AppIcon name="pencil" size={15} color={colors.textMuted} />
              </Pressable>
            ))}
            {owner && unnamed.length > 0 ? (
              <>
                <DialogText tone="muted" weight="semibold" className="px-[8px] pb-[4px] pt-[12px] tracking-[1.5px]">RECENT RECIPIENTS</DialogText>
                {unnamed.map((r) => (
                  <Pressable
                    key={r.address}
                    onPress={() => setEditing(r.address)}
                    className="flex-row items-center gap-[12px] rounded-control px-[8px] py-[9px] interaction-surface active:bg-control-pressed"
                    accessibilityRole="button"
                    accessibilityLabel={`${r.address}. Add a name`}
                    testID={`contacts-recent-${r.address}`}
                  >
                    <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-background-secondary">
                      {/* nw-keep(data-color): glyph is the muted text token (vector-icon sink) */}
                      <AppIcon name="user" size={15} color={colors.textMuted} />
                    </View>
                    <Text numberOfLines={1} className="min-w-0 flex-1 font-pp-mono text-[14px] text-text">{shortAddress(r.address)}</Text>
                    <DialogText weight="medium" className="text-tint">Name</DialogText>
                  </Pressable>
                ))}
              </>
            ) : null}
          </View>
      </UtilityDialog>
      )}
    </Modal>
  );
}

function EmptyState({ icon, title, hint, colors }: { icon: IconName; title: string; hint?: string; colors: (typeof Colors)['dark'] }) {
  return (
    <View className="flex-row items-center gap-[12px] rounded-inner bg-background-secondary p-[14px]" testID="contacts-empty">
      <View className="h-[36px] w-[36px] items-center justify-center rounded-control bg-control-surface">
        {/* nw-keep(data-color): glyph is the muted text token (vector-icon sink) */}
        <AppIcon name={icon} size={20} color={colors.textMuted} />
      </View>
      <View className="min-w-0 flex-1 gap-[2px]">
        <Text className="font-pp-sans-semi-bold text-[16px] leading-[22px] text-text">{title}</Text>
        {hint ? <DialogText>{hint}</DialogText> : null}
      </View>
    </View>
  );
}
