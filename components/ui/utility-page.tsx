import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { Header } from './header';
import { BackNavigationButton } from './navigation-action';
import { DialogTitle } from './dialog-typography';
import { useRouter } from 'expo-router';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';

/** A navigable single-column workspace for account utilities. */
export function UtilityPage({ title, children }: { title: string; children: ReactNode }) {
  const router = useRouter();
  const clearance = useTabBarClearance();
  return <View className="flex-1 bg-background">
    <Header />
    <ScrollView className="flex-1 bg-background" keyboardShouldPersistTaps="handled"
      contentContainerClassName="items-center px-[24px] pt-[32px]"
      // nw-keep(measured-or-inset): reserve the live bottom navigation and device safe-area clearance.
      contentContainerStyle={{ paddingBottom: 32 + clearance }}>
      <View className="w-full max-w-[560px] gap-[16px]">
        <View className="flex-row items-center gap-[12px]">
          <BackNavigationButton accessibilityLabel="Back to Privacy Pools" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} />
          <DialogTitle>{title}</DialogTitle>
        </View>
        {children}
      </View>
    </ScrollView>
  </View>;
}
