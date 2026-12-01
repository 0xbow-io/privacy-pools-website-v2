import React from 'react';
import { View, Text, ScrollView, useWindowDimensions } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { SHEET_MAX_WIDTH } from '@/components/ui/dialog-actions';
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

export function PayrollShell({ active, title, subtitle, actions, children }: {
  active: PayrollTab; title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode;
}) {
  const tabClearance = useTabBarClearance();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const phone = width <= SHEET_MAX_WIDTH;
  const inlineActions = !!actions && width >= 768;
  const tabs = (
    <View accessibilityRole="tablist" className="flex-row self-stretch min-[541px]:self-start rounded-inner border border-border bg-card-background p-[4px]">
      {TABS.map(tab => <ActionTabButton key={tab.key} accessibilityLabel={tab.label} selected={tab.key === active} compact={phone} fill={phone} dense narrow={phone && width < 400} roomy={!phone} staticThumb onPress={() => router.push(tab.href)}>{width < 385 && tab.key === 'run' ? 'Run' : width < 360 && tab.key === 'dashboard' ? 'Home' : tab.label}</ActionTabButton>)}
    </View>
  );
  return <View className="flex-1 bg-background">
    <Header />
    <ScrollView className="flex-1" contentContainerClassName="grow px-[20px] pt-[16px] min-[541px]:pt-[28px]"
      // nw-keep(measured-or-inset): leave room for the shared bottom navigation.
      contentContainerStyle={{ paddingBottom: 28 + tabClearance }}>
      <PageContent className="min-h-screen gap-[14px] min-[541px]:gap-[24px]">
        <View className="gap-[4px] min-[541px]:gap-[8px]">
          <View className="flex-row items-center justify-between gap-[8px]">
            <Text accessibilityRole="header" className="font-pp-sans-semi-bold text-[28px] leading-[36px] text-text">{title}</Text>
          </View>
          {subtitle && <SupportingText>{subtitle}</SupportingText>}
        </View>
        {inlineActions ? <View className="flex-row items-center justify-between gap-[16px]">{tabs}{actions}</View> : tabs}
        <View className="gap-[24px]">{children}</View>
        {!inlineActions && actions}
      </PageContent>
      <Footer />
    </ScrollView>
  </View>;
}
