import { useCompactPhoneLayout } from '@/hooks/use-window-layout';
import { Card, CardTitle, CARD_SURFACE } from '@/components/ui/card';
import { UtilityPage } from '@/components/ui/utility-page';
import { DialogButton } from '@/components/ui/dialog-button';
import { useSessionChainId } from '@/hooks/use-session-chain-id';
import { getChainConfig } from '@/config/chains';
import { AppIcon, type IconName } from '@/components/ui/app-icon';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAccount, useDisconnect } from 'wagmi';

import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { useEmbeddedWallet } from '@/components/embedded-wallet-provider';
import { useWalletConnectModal } from '@/components/wallet-connect-modal-provider';
import { footerLinks, type FooterLink } from '@/components/ui/footer';
import { NewsletterModal } from '@/components/newsletter-modal';
import { isInternalHref } from '@/config/legal/routes';
import { ContactsModal } from '@/components/contacts/contacts-modal';

// Minimal settings for the embedded smart-wallet experience (ppv2 redesign).
function truncate(addr?: string) {
  return addr ? `${addr.slice(0, 8)}…${addr.slice(-6)}` : 'Not connected';
}

export default function WalletSettingsScreen() {
  const { colorScheme, toggleColorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const { address, isConnected, connector } = useAccount();
  const chainId = useSessionChainId();
  const { meta } = useEmbeddedWallet();
  const { disconnect } = useDisconnect();
  const { open: openWalletPicker } = useWalletConnectModal();
  const [contactsOpen, setContactsOpen] = useState(false);

  const isEmbedded = connector?.id === 'pools-embedded';
  const securedBy =
    isEmbedded && meta?.protection === 'passkey'
      ? 'Passkey (biometric)'
      : isEmbedded
        ? 'Device keystore'
        : connector?.name ?? 'External wallet';

  return (
    <UtilityPage title="Wallet settings">
      <Group label="ACCOUNT">
        <Row icon="id-badge" label="Address" value={truncate(address)} colors={colors} />
        <Row icon="key-filled" label="Secured by" value={securedBy} tint={colors.tint} colors={colors} />
        {!isConnected && (
          <RowButton icon="login" label="Create or connect a wallet" onPress={() => openWalletPicker()} tint={colors.tint} colors={colors} />
        )}
      </Group>

      <Group label="APPEARANCE">
        <RowButton
          icon={colorScheme === 'dark' ? "moon" : "sun"}
          label={`Theme: ${colorScheme === 'dark' ? 'Dark' : 'Light'}`}
          hint="tap to switch"
          onPress={toggleColorScheme}
          colors={colors}
        />
      </Group>

      <Group label="CONTACTS">
        <RowButton icon="users" label="Contacts" hint="import, export" onPress={() => setContactsOpen(true)} colors={colors} />
      </Group>

      <Group label="NETWORK">
        <Row icon="sitemap" label="Chain" value={getChainConfig(chainId)?.displayName ?? `Chain ${chainId}`} tint={colors.tint} colors={colors} />
        <Row icon="shield-check" label="Compliance" value="0xbow ASP" colors={colors} />
      </Group>

      {isConnected && (
        <DialogButton variant="danger" onPress={() => disconnect()}>Sign out</DialogButton>
      )}

      <AboutSection colors={colors} />
      {contactsOpen ? <ContactsModal visible onClose={() => setContactsOpen(false)} /> : null}
    </UtilityPage>
  );
}

type C = (typeof Colors)['dark'];

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  const phone = useCompactPhoneLayout();
  if (phone) return <Card noPadding className="py-[6px]">
    <View className="px-[14px] pt-[10px] pb-[4px]"><CardTitle>{label[0] + label.slice(1).toLowerCase()}</CardTitle></View>
    {children}
  </Card>;
  return (
    <View className="gap-[7px]">
      <Text className="px-[2px] font-pp-sans-semi-bold text-[13px] leading-[19px] tracking-[2px] text-text-muted">{label}</Text>
      <View className={`overflow-hidden ${CARD_SURFACE}`}>{children}</View>
    </View>
  );
}

function Row({ icon, label, value, tint, colors }: { icon: IconName; label: string; value: string; tint?: string; colors: C }) {
  return (
    <View className="flex-row items-center gap-[10px] border-t-border px-[14px] py-[13px]">
      {/* nw-keep(data-color): muted row-icon token (vector-icon color prop) */}
      <AppIcon name={icon} size={16} color={colors.textMuted} />
      <Text className="flex-1 font-pp-sans text-[14px] leading-[20px] text-text-secondary">{label}</Text>
      {/* nw-keep(data-color): value color is the optional tint token or the text token (runtime prop, no className path) */}
      <Text className="shrink text-right font-pp-sans-medium text-[14px] leading-[20px]" style={{ color: tint ?? colors.text }}>{value}</Text>
    </View>
  );
}

function RowButton({ icon, label, hint, tint, onPress, colors }: { icon: IconName; label: string; hint?: string; tint?: string; onPress: () => void; colors: C }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="interaction-surface">
      <View className="flex-row items-center gap-[10px] border-t-border px-[14px] py-[13px]">
        {/* nw-keep(data-color): row-icon color is the optional tint token or muted token (vector-icon color prop) */}
        <AppIcon name={icon} size={16} color={tint ?? colors.textMuted} />
        {/* nw-keep(data-color): label color is the optional tint token or text token (runtime prop, no className path) */}
        <Text className="flex-1 font-pp-sans-medium text-[14px] leading-[20px]" style={{ color: tint ?? colors.text }}>{label}</Text>
        {hint ? <Text className="font-pp-sans text-[13px] leading-[19px] text-text-muted">{hint}</Text> : null}
        {/* nw-keep(data-color): chevron muted token (vector-icon color prop) */}
        <AppIcon name="chevron-right" size={16} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

function AboutSection({ colors }: { colors: C }) {
  const phone = useCompactPhoneLayout();
  const router = useRouter();
  const [newsletterOpen, setNewsletterOpen] = useState(false);

  const onPress = (link: FooterLink) => {
    if (link.action === 'newsletter') {
      setNewsletterOpen(true);
      return;
    }
    if (isInternalHref(link.href)) {
      router.push(link.href as never);
      return;
    }
    if (link.href) Linking.openURL(link.href);
  };

  const links = <View className={phone ? 'flex-row flex-wrap gap-[4px] px-[10px] py-[4px]' : `flex-row flex-wrap gap-[8px] ${CARD_SURFACE} p-[12px]`}>
        {footerLinks.map((link) => (
          <Pressable
            key={link.label}
            onPress={() => onPress(link)}
            className="interaction-control flex-row items-center gap-[6px] rounded-control border border-border bg-background-secondary px-[12px] py-[8px] max-[540px]:bg-transparent max-[540px]:border-transparent max-[540px]:px-[6px]"
            accessibilityRole={link.action === 'newsletter' ? 'button' : 'link'}
          >
            <Text className="font-pp-sans-medium text-[14px] leading-[20px] text-text-secondary">
              {link.label}
            </Text>
            {/* nw-keep(data-color): muted trailing glyph token (vector-icon color prop) */}
            <AppIcon
              name={link.action === 'newsletter' ? "mail" : isInternalHref(link.href) ? 'chevron-right' : 'external-link'}
              size={12}
              color={colors.textMuted}
            />
          </Pressable>
        ))}
    </View>;
  return <>
    {phone ? <Group label="ABOUT">{links}</Group> : <View className="gap-[7px]">
      <Text className="px-[2px] font-pp-sans-semi-bold text-[13px] leading-[19px] tracking-[2px] text-text-muted">ABOUT</Text>
      {links}
    </View>}
    <NewsletterModal visible={newsletterOpen} onClose={() => setNewsletterOpen(false)} />
  </>;
}
