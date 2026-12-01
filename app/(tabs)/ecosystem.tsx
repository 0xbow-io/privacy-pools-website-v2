import { RouteScrollView } from '@/components/ui/route-scroll-view';
import { MenuOption } from '@/components/ui/menu-controls';
import { SelectorTrigger } from '@/components/ui/selector-trigger';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { BUTTON_HEIGHT, BUTTON_LABEL, STANDARD_BUTTON_FACE, buttonInk, buttonSurface } from '@/components/ui/action-card-styles';
import { PAGE_CONTENT_MAX_WIDTH } from '@/services/page-layout';
import { PageContent } from '@/components/ui/page-content';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { Platform, Pressable, Text, View, useWindowDimensions } from 'react-native';
import { openBrowserAsync, WebBrowserPresentationStyle } from 'expo-web-browser';

import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { Card, CARD_CONTENT_PADDING } from '@/components/ui/card';
import { Footer } from '@/components/ui/footer';
import { Header } from '@/components/ui/header';
import { DOCS_URL, SUPPORT_TELEGRAM_URL } from '@/config/support';
import { ECOSYSTEM_PARTNERS, PARTNER_CATEGORIES, type EcosystemPartner, type PartnerCategory } from '@/config/ecosystem';

const developerLinks = [
  { label: 'Read the SDK docs', href: DOCS_URL, tone: 'primary' },
  { label: 'View on GitHub', tone: 'secondary', href: 'https://github.com/0xbow-io/privacy-pools-v2-monorepo' },
  { label: 'Join Telegram', href: SUPPORT_TELEGRAM_URL, tone: 'secondary' },
] as const;

const PARTNER_LOGOS: Record<string, number> = {
  'kohaku-sdk': require('@/assets/images/ecosystem/kohaku-sdk.png'),
  // Official site favicon (https://casberi.app), rasterized locally for native Image.
  casberi: require('@/assets/images/ecosystem/casberi.png'),
  // Official touch icon: https://nymis.io/apple-touch-icon.png
  nymis: require('@/assets/images/ecosystem/nymis.png'),
  brevis: require('@/assets/images/ecosystem/brevis.png'),
  ambire: require('@/assets/images/ecosystem/ambire.png'),
  cloaked: require('@/assets/images/ecosystem/cloaked.png'),
  'veil-cash': require('@/assets/images/ecosystem/veil-cash.png'),
  zfi: require('@/assets/images/ecosystem/zfi.png'),
  'shielded-eth': require('@/assets/images/ecosystem/shielded-eth.png'),
  wenwithdraw: require('@/assets/images/ecosystem/wenwithdraw.png'),
  'defillama-privacy': require('@/assets/images/ecosystem/defillama-privacy.png'),
};

// Keep real anchors on web: open-in-new-tab, copy-link and keyboard navigation
// should work just as they do elsewhere on the site.
function ExternalLink({ href, children, className, ...props }: Omit<ComponentProps<typeof Pressable>, 'children'> & { href: string; children: ReactNode }) {
  const linkProps = Platform.OS === 'web'
    ? { href, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } }
    : { onPress: () => { void openBrowserAsync(href, { presentationStyle: WebBrowserPresentationStyle.AUTOMATIC }); } };
  return <Pressable accessibilityRole="link" className={`external-action ${className ?? ''}`} {...linkProps} {...props}>{children}</Pressable>;
}

function ExternalArrow({ ink = 'text-text' }: { ink?: string }) {
  return (
    <Text aria-hidden={true} accessible={false} className={`directional-action-arrow w-[20px] shrink-0 text-center font-pp-sans-medium text-[18px] leading-[24px] ${ink}`}>
      ↗
    </Text>
  );
}

export default function EcosystemScreen() {
  const tabClearance = useTabBarClearance();

  return (
    <View className="flex-1 bg-background">
      <Header />
      <RouteScrollView className="flex-1" contentContainerClassName="grow px-[20px]"
        // nw-keep(measured-or-inset): clearance for the shared floating bottom bar.
        contentContainerStyle={{ paddingBottom: 20 + tabClearance }}
      >
        <PageContent testID="ecosystem-page" className="min-h-screen">
          <View className="gap-[12px] pb-[24px] pt-[24px]">
            <View className="gap-[6px]">
              <Text role="heading" aria-level={1} className="font-pp-sans-medium text-[22px] leading-[28px] min-[700px]:text-[26px] min-[700px]:leading-[34px] tracking-[-0.5px] text-text">Build with Privacy Pools</Text>
              <Text className="font-pp-sans text-[15px] leading-[22px] text-text-secondary">See how wallets and apps use Privacy Pools, then integrate the SDK into your own project.</Text>
            </View>
            <View role="group" accessibilityLabel="Developer resources" className="flex-row flex-wrap items-center gap-[8px]">
              {developerLinks.map(({ label, href, tone }) => (
                <ExternalLink key={href} href={href} hitSlop={6} className={`interaction-focus ${STANDARD_BUTTON_FACE} ${tone === 'secondary' ? 'interaction-surface bg-control-surface' : buttonSurface(tone, false)} flex-row items-center justify-center gap-[6px] rounded-control max-[539px]:px-[8px] ${tone === 'primary' ? 'max-[539px]:w-full' : 'max-[539px]:grow'}`}>
                  <Text className={`${BUTTON_LABEL} ${buttonInk(tone, false)}`}>{label}</Text>
                  <ExternalArrow ink={buttonInk(tone, false)} />
                </ExternalLink>
              ))}
            </View>
          </View>
          <PartnersSection />
        </PageContent>
        <Footer />
      </RouteScrollView>
    </View>
  );
}

type Category = PartnerCategory | 'all';

function CategoryOptions({ active, onSelect }: { active: Category; onSelect: (category: Category) => void }) {
  return PARTNER_CATEGORIES.map(({ value, label }) => (
    <MenuOption key={value} selected={active === value} aria-pressed={active === value} onPress={() => onSelect(value)} className={`${BUTTON_HEIGHT} max-[767px]:min-h-[44px]`}>
      <Text className="font-pp-sans-medium text-[14px] text-text">{label}</Text>
    </MenuOption>
  ));
}

function MobileCategoryFilter({ active, onSelect }: { active: Category; onSelect: (category: Category) => void }) {
  const [open, setOpen] = useState(false);
  const label = active === 'all' ? 'All categories' : PARTNER_CATEGORIES.find(category => category.value === active)?.label;
  return <>
    <SelectorTrigger className="self-start" filter expanded={open} onPress={() => setOpen(true)}>
      <Text className="font-pp-sans-medium text-[14px] text-text">{label}</Text>
    </SelectorTrigger>
    <UtilityDialog visible={open} title="Categories" dismissOnBackdrop onClose={() => setOpen(false)}>
      <View>
        <CategoryOptions active={active} onSelect={value => { onSelect(value); setOpen(false); }} />
      </View>
    </UtilityDialog>
  </>;
}

function PartnersSection() {
  const [activeCategory, setActiveCategory] = useState<Category>('all');
  const { width } = useWindowDimensions();
  const sidebar = width >= 768;
  // The scroll view has two 20px gutters. A 186px sidebar and 24px gap
  // occupy part of PageContent on wider screens, including the first frame.
  const containerWidth = Math.min(width - 40, PAGE_CONTENT_MAX_WIDTH) - (sidebar ? 186 + 24 : 0);
  const twoColumns = containerWidth >= 660;
  const partners = ECOSYSTEM_PARTNERS.filter((partner) => activeCategory === 'all' || partner.categories.includes(activeCategory));

  return (
    <View className={sidebar ? 'flex-row items-start gap-[24px]' : 'gap-[16px]'}>
      {sidebar ? (
        <View role="group" accessibilityLabel="Filter projects by category" className="w-[186px] rounded-card border border-border-light bg-card-background p-[12px]">
          <CategoryOptions active={activeCategory} onSelect={setActiveCategory} />
        </View>
      ) : <MobileCategoryFilter active={activeCategory} onSelect={setActiveCategory} />}
      {/* Row-major source order stays the keyboard and screen-reader order.
          Cards stretch to their row, but never clamp their descriptions. */}
      <View className={`flex-row flex-wrap items-stretch gap-[16px] ${sidebar ? 'min-w-0 flex-1' : 'w-full'}`} testID="ecosystem-grid">
        {partners.map((partner) => {
          const featured = activeCategory === 'all' && !!partner.featured;
          return (
            <View key={partner.slug} className={twoColumns && !featured ? 'min-w-0 web:w-[calc(50%_-_8px)]' : 'w-full min-w-0'}
              // nw-keep(measured-or-inset): Yoga needs a numeric half width after the 16px gutter.
              style={Platform.OS !== 'web' && twoColumns && !featured ? { width: (containerWidth - 16) / 2 } : undefined}
            >
              <PartnerCard partner={partner} featured={featured} wide={containerWidth >= 860 && featured} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

function PartnerLogo({ partner, size }: { partner: EcosystemPartner; size: number }) {
  const logo = PARTNER_LOGOS[partner.slug];
  return (
    <View className="shrink-0 items-center justify-center overflow-hidden rounded-control border border-border-light bg-background-secondary"
      testID={`ecosystem-logo-${partner.slug}`}
      // nw-keep(measured-or-inset): featured logos grow only in the unfiltered directory.
      style={{ width: size, height: size }}
    >
      {logo ? (
        // nw-keep(measured-or-inset): Reserve the logo slot before its bundled image loads.
        <Image source={logo} style={{ width: size, height: size }} contentFit="contain" loading="lazy" accessible={false} />
      ) : (
        <Text className="font-pp-sans-medium text-[22px] text-text">{partner.logoText}</Text>
      )}
    </View>
  );
}

function PartnerCard({ partner, featured, wide }: { partner: EcosystemPartner; featured: boolean; wide: boolean }) {
  const categories = partner.categories.map((value) => PARTNER_CATEGORIES.find((category) => category.value === value)?.label).filter(Boolean);
  const identity = (
    <Text role="heading" aria-level={2} className={`min-w-0 flex-1 font-pp-sans-medium text-text ${featured ? 'text-[20px] leading-[28px]' : 'text-[18px] leading-[24px]'}`}>{partner.name}</Text>
  );
  return (
    <Card noPadding className="flex-1">
      <ExternalLink href={partner.url} accessibilityLabel={`Visit ${partner.name}${Platform.OS === 'web' ? ' (opens in a new tab)' : ''}`}
        testID={`ecosystem-project-${partner.slug}`}
        className={`interaction-surface menu-option-focus flex-1 rounded-card ${CARD_CONTENT_PADDING}`}
      >
        <View className={wide ? 'flex-row items-start gap-[24px]' : 'gap-[20px] flex-1'}>
          {wide ? <PartnerLogo partner={partner} size={80} /> : (
            <View className="flex-row items-center gap-[16px]">
              <PartnerLogo partner={partner} size={featured ? 80 : 56} />
              {identity}
              <ExternalArrow />
            </View>
          )}
          <View className={`min-w-0 flex-1 ${wide ? 'gap-[12px]' : 'gap-[20px]'}`}>
            {wide && identity}
            <Text className="font-pp-sans text-[15px] leading-[24px] text-text-secondary">{partner.description}</Text>
            <View className="mt-auto flex-row flex-wrap gap-[6px]">
                {categories.map((category) => (
                  <View key={category} className="rounded-control bg-background-secondary px-[10px] py-[4px]">
                    <Text className="font-pp-sans-medium text-[12px] leading-[18px] text-text-secondary">{category}</Text>
                  </View>
                ))}
            </View>
          </View>
          {wide && <ExternalArrow />}
        </View>
      </ExternalLink>
    </Card>
  );
}
