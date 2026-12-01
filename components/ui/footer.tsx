import { useState } from 'react';
import { Link, type Href } from 'expo-router';
import { Image } from 'expo-image';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { AttributionLink } from './attribution-link';
import { NewsletterModal } from '@/components/newsletter-modal';
import { footerLinks } from '@/config/footer-links';
import { SITE_BUILDER } from '@/config/site-urls';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
export { footerLinks, type FooterLink } from '@/config/footer-links';

const socialIcons = {
  GitHub: 'M12 .8a11.2 11.2 0 0 0-3.54 21.83c.56.1.76-.24.76-.54v-2.1c-3.12.68-3.78-1.33-3.78-1.33-.51-1.29-1.25-1.63-1.25-1.63-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.63 1.22 3.27.94.1-.73.4-1.22.71-1.5-2.49-.29-5.11-1.25-5.11-5.55 0-1.23.44-2.23 1.16-3.02-.12-.28-.5-1.43.11-2.98 0 0 .95-.31 3.08 1.15a10.7 10.7 0 0 1 5.6 0c2.14-1.46 3.08-1.15 3.08-1.15.61 1.55.23 2.7.12 2.98.72.79 1.15 1.79 1.15 3.02 0 4.31-2.62 5.26-5.13 5.54.41.35.77 1.03.77 2.08v3.08c0 .3.2.65.77.54A11.2 11.2 0 0 0 12 .8Z',
  X: 'M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-7.4L5.5 22H2.3l8.2-9.4L2 2h6.5l4.8 6.6L18.9 2ZM17.8 20h1.8L7.5 3.9H5.6z',
  Telegram: 'M21.7 3.1c.8-.3 1.4.2 1.1 1.5l-3.5 16.5c-.2 1.1-.9 1.3-1.8.8l-5.3-3.9-2.5 2.5c-.3.3-.5.5-1 .5l.4-5.4L19 6.7c.4-.4-.1-.6-.6-.3L6.3 14.1 1.1 12.5c-1.1-.3-1.1-1.1.3-1.6z',
} as const;

const utilityLabels = ['White Paper', 'Docs', 'Newsletter', 'Terms', 'Privacy'];
const utilityLinks = utilityLabels.flatMap(label => footerLinks.filter(link => link.label === label));

export function Footer() {
  const [newsletterOpen, setNewsletterOpen] = useState(false);
  const { colorScheme } = useTheme();
  const { width } = useWindowDimensions();
  const compact = width < 840;
  const dark = colorScheme === 'dark';
  const logo = Platform.OS === 'web'
    ? { uri: `/brand/0xbow-logo-${dark ? 'white' : 'black'}.svg` }
    : dark ? require('@/public/brand/0xbow-logo-white.svg') : require('@/public/brand/0xbow-logo-black.svg');
  const linkText = 'font-pp-sans text-[14px] leading-[20px] text-text-secondary hover:underline max-[359px]:text-[13px]';

  const attribution = (
    <View className="flex-row items-center gap-[10px]">
      {/* nw-keep(third-party-style-api): expo-image takes the brand mark's intrinsic aspect ratio through its style prop. */}
      <Image source={logo} accessibilityLabel="" accessible={false} contentFit="contain" style={{ width: 22, height: 23 }} />
      <Text className="font-pp-sans text-[14px] leading-[20px] text-text-secondary">
        {compact ? 'Built by ' : 'Privacy Pools is built by '}<AttributionLink href={SITE_BUILDER.url}>{SITE_BUILDER.name}</AttributionLink>
      </Text>
    </View>
  );
  const socials = (
    <View className="flex-row items-center gap-[2px]">
      {Object.entries(socialIcons).map(([label, path]) => {
        const link = footerLinks.find(item => item.label === (label === 'GitHub' ? 'Github' : label));
        if (!link) return null;
        return <Link key={label} href={link.href as Href} asChild>
          <Pressable accessibilityRole="link" accessibilityLabel={label} className="interaction-surface menu-option-focus h-[34px] w-[34px] items-center justify-center rounded-control max-[839px]:h-[44px] max-[839px]:w-[44px] native:h-[44px] native:w-[44px]">
            <Svg aria-hidden width={19} height={19} viewBox="0 0 24 24">
              <Path d={path} fill={Colors[colorScheme].textSecondary} />
            </Svg>
          </Pressable>
        </Link>;
      })}
    </View>
  );

  return (
    <View role="contentinfo" testID="site-footer" className="mx-auto mt-[32px] w-full gap-[4px] border-t border-border pb-[20px] pt-[16px] min-[840px]:flex-row min-[840px]:items-center min-[840px]:justify-between"
      // nw-keep(measured-or-inset): align the footer with the shared page and navigation band.
      style={{ maxWidth: PAGE_CONTENT_MAX_WIDTH }}>
      {compact ? (
        <View className="flex-row flex-wrap items-center justify-between">
          {attribution}
          {socials}
        </View>
      ) : attribution}
      <View accessibilityLabel="Footer links" className={compact ? 'flex-row flex-wrap items-center justify-between gap-x-[4px] min-[540px]:justify-start min-[540px]:gap-x-[20px]' : 'flex-row items-center gap-x-[16px]'}>
        {utilityLinks.map(link => link.action === 'newsletter' ? (
          <Pressable key={link.label} accessibilityRole="button" onPress={() => setNewsletterOpen(true)} className="interaction-focus min-h-[32px] justify-center max-[839px]:min-h-[44px] native:min-h-[44px]">
            <Text className={linkText}>{link.label}</Text>
          </Pressable>
        ) : (
          <Link key={link.label} href={link.href as Href} accessibilityLabel={link.label === 'Privacy' ? 'Privacy policy' : link.label} className={`interaction-focus py-[6px] max-[839px]:py-[12px] native:py-[12px] ${linkText}`}>
            {link.label === 'Privacy' && !compact ? 'Privacy policy' : link.label}
          </Link>
        ))}
      </View>
      {!compact && socials}
      <NewsletterModal visible={newsletterOpen} onClose={() => setNewsletterOpen(false)} />
    </View>
  );
}
