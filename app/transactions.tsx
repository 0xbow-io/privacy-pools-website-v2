import { PAGE_CONTENT_TOP_GAP } from '@/services/page-layout';
import { PageContent } from '@/components/ui/page-content';
import { useTabBarClearance } from '@/hooks/use-tab-bar-clearance';
import { ScrollView, View } from 'react-native';
import { Header } from '@/components/ui/header';
import { Footer } from '@/components/ui/footer';
import { Transactions } from '@/components/pools/transactions';

export default function TransactionsScreen() {
  const tabClearance = useTabBarClearance();
  return (
    <View className="flex-1 bg-background">
      <Header />
      <ScrollView className="flex-1" contentContainerClassName="grow px-[20px]"
        // nw-keep(measured-or-inset): clearance for the floating bottom bar
        contentContainerStyle={{ paddingTop: PAGE_CONTENT_TOP_GAP, paddingBottom: 20 + tabClearance }}
      >
        <PageContent className="min-h-screen gap-[20px]">
          <Transactions mode="full" />
        </PageContent>
        <Footer />
      </ScrollView>
    </View>
  );
}
