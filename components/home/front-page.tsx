import { PageContent } from '@/components/ui/page-content';
import { STANDARD_BUTTON_FACE } from '@/components/ui/action-card-styles';
import { AppIcon } from '@/components/ui/app-icon';
// nw-keep(data-color): vector icons receive the active theme color or inherit currentColor.
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { useTheme } from '@/components/theme-provider';
import { Colors } from '@/constants/theme';
import { DOCS_URL, SUPPORT_TELEGRAM_URL } from '@/config/support';
import { Footer } from '@/components/ui/footer';
import { STEPS, QUESTIONS, LANDING } from '@/config/landing-content';
import { LandingReveal, LandingMotionStyles } from './landing-motion';
import {
  PaymentIllustration,
  CustodyIllustration,
  SdkIllustration,
  DisclosureIllustration,
  StepIllustration,
} from './landing-illustrations';

type Action = 'shield' | 'send' | 'swap' | 'request' | 'withdraw';

function Heading({ children, small = false }: { children: ReactNode; small?: boolean }) {
  const { width } = useWindowDimensions();
  return (
    <Text
      role="heading"
      aria-level={2}
      className={`font-pp-sans-medium text-text tracking-[-1.5px] ${small || width < 768 ? 'text-[34px] leading-[40px]' : 'text-[48px] leading-[54px]'}`}
    >
      {children}
    </Text>
  );
}

function Body({ children }: { children: ReactNode }) {
  return (
    <Text className="font-pp-sans text-[16px] leading-[24px] min-[541px]:text-[17px] min-[541px]:leading-[28px] text-text-secondary">{children}</Text>
  );
}

function ActionLink({
  label,
  onPress,
  testID,
}: {
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      className={`interaction-ink interaction-focus landing-cta directional-action self-start ${STANDARD_BUTTON_FACE} flex-row items-center gap-[12px] rounded-control`}
    >
      <Text className="font-pp-sans-medium text-[15px] text-button-primary-text">{label}</Text>
      <span className="landing-cta-arrow directional-action-arrow" aria-hidden="true">
        <AppIcon name="arrow-right" size={18} color="currentColor" />
      </span>
    </Pressable>
  );
}

function Faq({ wide }: { wide: boolean }) {
  const [open, setOpen] = useState<number | null>(0);
  const { colorScheme } = useTheme();
  return (
    <View className={wide ? 'flex-1 min-w-0' : 'w-full'}>
      {QUESTIONS.map((item, i) => (
        <View key={item.question} className="border-b border-border-light">
          <Pressable
            onPress={() => setOpen(open === i ? null : i)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open === i }}
            aria-expanded={open === i}
            aria-controls={`landing-answer-${i}`}
            className="flex-row items-center gap-[20px] py-[24px]"
            testID={`landing-faq-${i}`}
          >
            <Text className="flex-1 font-pp-sans-medium text-[18px] leading-[26px] text-text">
              {item.question}
            </Text>
            <AppIcon
              name={open === i ? "minus" : "plus"}
              size={22}
              color={Colors[colorScheme].text}
            />
          </Pressable>
          {open === i && (
            <View nativeID={`landing-answer-${i}`} className="pb-[24px] pr-[16px]">
              <Body>{item.answer}</Body>
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

export function FrontPage({
  onAction,
  onExplorePools,
  onReady,
}: {
  onAction: (tab: Action) => void;
  onExplorePools: () => void;
  onReady: () => void;
}) {
  useLayoutEffect(onReady, [onReady]);
  const { width } = useWindowDimensions();
  const wide = width >= 920;
  const section = wide ? 'py-[112px]' : 'py-[32px] min-[541px]:py-[72px]';
  const columns = wide ? 'flex-row items-center gap-[80px]' : 'gap-[20px] min-[541px]:gap-[32px]';

  return (
    <PageContent testID="front-page">
      <LandingMotionStyles />
      <LandingReveal>
        <View className={section} testID="front-act-1">
          <View className={wide ? 'flex-row items-center gap-[80px] mb-[88px]' : 'gap-[12px] mb-[24px] min-[541px]:gap-[32px] min-[541px]:mb-[56px]'}>
            <View className={`${wide ? 'flex-1' : 'w-full'} gap-[20px]`}>
              <Heading>{LANDING.balance.title}</Heading>
            </View>
            <View className={`${wide ? 'flex-1' : 'w-full'} gap-[20px]`}>
              <Body>
                {LANDING.balance.body}
              </Body>
            </View>
          </View>
          <View className={wide ? 'flex-row gap-[24px]' : 'gap-[24px] min-[541px]:gap-[36px]'}>
            {STEPS.map((step) => (
              <View
                key={step.number}
                className={`${wide ? 'flex-1' : 'w-full'} min-w-0 gap-[10px] min-[541px]:gap-[16px]`}
              >
                <LandingReveal>
                  <StepIllustration step={step.number} />
                </LandingReveal>

                <Text
                  role="heading"
                  aria-level={3}
                  className="font-pp-sans-medium text-[22px] leading-[28px] text-text"
                >
                  {step.title}
                </Text>
                <Body>{step.copy}</Body>
              </View>
            ))}
          </View>
        </View>
      </LandingReveal>

      <LandingReveal>
        <View className={`${section} ${columns}`} testID="landing-payments">
          <View className={`${wide ? 'flex-1' : 'w-full'} min-w-0`}>
            <PaymentIllustration />
          </View>
          <View className={`${wide ? 'flex-1' : 'w-full'} gap-[14px] min-[541px]:gap-[24px]`}>
            <Heading>{LANDING.payments.title}</Heading>
            <Body>
              {LANDING.payments.body}
            </Body>

            <ActionLink
              label="Create a request"
              onPress={() => onAction('request')}
              testID="landing-request"
            />
          </View>
        </View>
      </LandingReveal>

      <LandingReveal>
        <View className={`${section} ${columns}`} testID="landing-proof">
          <View className={`${wide ? 'flex-1' : 'w-full'} gap-[14px] min-[541px]:gap-[24px]`}>
            <Heading>{LANDING.custody.title}</Heading>
            <Body>
              {LANDING.custody.body}
            </Body>
            <ActionLink
              label="Explore pools"
              onPress={onExplorePools}
              testID="landing-explore"
            />
          </View>
          <View className={`${wide ? 'flex-1' : 'w-full'} min-w-0`}>
            <CustodyIllustration />
          </View>
        </View>
      </LandingReveal>

      <LandingReveal>
        <View className={`${section} ${columns}`} testID="landing-sdk">
          <View className={`${wide ? 'flex-1' : 'w-full'} min-w-0`}>
            <SdkIllustration />
          </View>
          <View className={`${wide ? 'flex-1' : 'w-full'} gap-[14px] min-[541px]:gap-[24px]`}>
            <Heading>{LANDING.sdk.title}</Heading>
            <Body>
              {LANDING.sdk.body}
            </Body>
            <Body>
              {LANDING.sdk.detail}
            </Body>
            <View className="flex-row flex-wrap items-center gap-[24px]">
              <a
                href={LANDING.sdk.href}
                data-testid="landing-sdk-docs"
                className="interaction-ink interaction-focus landing-cta font-pp-sans-medium"
              >
                <span>Explore the SDK</span>
                <span className="landing-cta-arrow landing-cta-arrow-external" aria-hidden="true">
                  ↗
                </span>
              </a>
              <a href={SUPPORT_TELEGRAM_URL} className="interaction-ink interaction-focus landing-cta font-pp-sans-medium">
                <span>Talk to the team</span>
                <span className="landing-cta-arrow landing-cta-arrow-external" aria-hidden="true">
                  ↗
                </span>
              </a>
            </View>
          </View>
        </View>
      </LandingReveal>

      <LandingReveal>
        <View className={`${section} ${columns}`} testID="landing-disclosure">
          <View className={`${wide ? 'flex-1' : 'w-full'} gap-[14px] min-[541px]:gap-[24px]`}>
            <Heading>{LANDING.disclosure.title}</Heading>
            <Body>{LANDING.disclosure.body}</Body>
            <Body>{LANDING.disclosure.detail}</Body>
            <a href={LANDING.disclosure.href} className="interaction-ink interaction-focus landing-cta font-pp-sans-medium self-start">
              <span>{LANDING.disclosure.linkLabel}</span>
              <span className="landing-cta-arrow landing-cta-arrow-external" aria-hidden="true">↗</span>
            </a>
          </View>
          <View className={`${wide ? 'flex-1' : 'w-full'} min-w-0`}>
            <DisclosureIllustration />
          </View>
        </View>
      </LandingReveal>

      <LandingReveal>
        <View
          className={`${section} ${wide ? 'flex-row items-start gap-[80px]' : 'gap-[28px]'}`}
          testID="landing-faq"
        >
          <View className={`${wide ? 'flex-1' : 'w-full'} gap-[20px]`}>
            <Heading>{LANDING.faqTitle}</Heading>
            <a href={DOCS_URL} className="interaction-ink interaction-focus landing-cta font-pp-sans-medium self-start">
              <span>Read the docs</span>
              <span className="landing-cta-arrow landing-cta-arrow-external" aria-hidden="true">
                ↗
              </span>
            </a>
          </View>
          <Faq wide={wide} />
        </View>
      </LandingReveal>

      <LandingReveal>
        <View
          className={`rounded-card bg-background-secondary ${wide ? 'p-[56px] flex-row items-center gap-[48px]' : 'p-[28px] gap-[28px]'}`}
        >
          <View className={`${wide ? 'flex-1' : 'w-full'} gap-[14px]`}>
            <Heading small>{LANDING.cta.title}</Heading>
            <Body>{LANDING.cta.body}</Body>
          </View>
          <ActionLink
            label="Start shielding"
            onPress={() => onAction('shield')}
            testID="front-cta-shield"
          />
        </View>
      </LandingReveal>

      <LandingReveal>
        <Footer />
      </LandingReveal>
    </PageContent>
  );
}
