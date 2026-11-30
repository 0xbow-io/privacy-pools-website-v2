import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { Header } from '@/components/ui/header';
import { Footer } from '@/components/ui/footer';
import { PageContent } from '@/components/ui/page-content';
import { SupportingText } from '@/components/ui/typography';
import { ActionTabButton } from '@/components/ui/action-controls';

export type PayrollTab = 'dashboard' | 'employees' | 'run' | 'history' | 'settings';

const TABS: { key: PayrollTab; label: string; href: Href }[] = [
  { key: 'dashboard', label: 'Dashboard', href: '/payroll' as Href },
  { key: 'employees', label: 'Team', href: '/payroll/employees' as Href },
  { key: 'run', label: 'Run payroll', href: '/payroll/run' as Href },
  { key: 'history', label: 'History', href: '/payroll/history' as Href },
  { key: 'settings', label: 'Settings', href: '/payroll/settings' as Href },
];

export function PayrollShell({ active, title, subtitle, children }: {
  active: PayrollTab; title: string; subtitle?: string; children: React.ReactNode;
}) {
  const tabClearance = useTabBarClearance();
  const router = useRouter();
  return <View className="flex-1 bg-background">
    <Header />
    <ScrollView className="flex-1" contentContainerClassName="grow px-[20px] pt-[28px]"
      // nw-keep(measured-or-inset): leave room for the shared bottom navigation.
      contentContainerStyle={{ paddingBottom: 28 + tabClearance }}>
      <PageContent className="min-h-screen gap-[24px]">
        <View className="gap-[8px]">
          <Text accessibilityRole="header" className="font-pp-sans-semi-bold text-[28px] leading-[36px] text-text">{title}</Text>
          {subtitle && <SupportingText>{subtitle}</SupportingText>}
        </View>
        <View accessibilityRole="tablist" className="flex-row flex-wrap self-start rounded-inner bg-card-background p-[4px]">
          {TABS.map(tab => <ActionTabButton key={tab.key} selected={tab.key === active} compact={false} narrow={false} roomy staticThumb onPress={() => router.push(tab.href)}>{tab.label}</ActionTabButton>)}
        </View>
        <View className="gap-[24px]">{children}</View>
      </PageContent>
      <Footer />
    </ScrollView>
  </View>;
}
