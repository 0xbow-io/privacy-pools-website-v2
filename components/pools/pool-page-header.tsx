import { useRef, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SelectorTrigger } from '@/components/ui/selector-trigger';
import { AssetIdentity } from '@/components/ui/asset-ledger';
import { BackNavigationButton } from '@/components/ui/navigation-action';
import { chainDisplayNameAnyEnvironment } from '@/config/chains';
import { getPoolPath, poolDisplayLabel } from '@/config/pool-paths';
import { openedFromHomePanel } from '@/components/ui-url-events';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { PoolSelectSheet } from './pool-select-sheet';
import type { PoolOption } from './pool-page-shared';

type Props = { activePool: PoolOption; poolOptions: PoolOption[]; selectedChain: string; action?: ReactNode };

export function PoolPageHeader({ activePool, poolOptions, selectedChain, action }: Props) {
  const router = useRouter();
  const navigateTo = useAppNavigation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const trigger = useRef<View>(null);
  const closePicker = () => {
    setPickerOpen(false);
    if (Platform.OS === 'web') requestAnimationFrame(() => (trigger.current as unknown as HTMLElement | null)?.focus());
  };
  const goBack = () => {
    if (openedFromHomePanel() || !router.canGoBack()) navigateTo('/');
    else router.back();
  };
  return <View className="relative flex-row flex-wrap items-start gap-[20px] max-[540px]:gap-[6px] overflow-visible px-[24px] max-[540px]:px-[16px] pt-[18px] pb-[16px] z-[99999]">
    <View testID="pool-header-title-group" className="min-w-0 max-w-full -ml-[12px] flex-row items-center gap-[2px] overflow-visible z-[99999]">
      <BackNavigationButton inline onPress={goBack} testID="pool-back" />
      <SelectorTrigger ref={trigger} inline expanded={pickerOpen} accessibilityLabel="Browse pools" onPress={() => setPickerOpen(true)}>
        <AssetIdentity inline symbol={activePool.name} chainId={activePool.chainId} name={poolDisplayLabel(activePool.name, activePool.chainId)} chain={chainDisplayNameAnyEnvironment(activePool.chainId) ?? selectedChain} />
      </SelectorTrigger>
    </View>
    {action && <View className="ml-auto self-center">{action}</View>}
    {pickerOpen && <PoolSelectSheet pools={poolOptions} selectedId={activePool.id} onClose={closePicker} onSelect={pool => {
      setPickerOpen(false);
      router.push(getPoolPath(pool.name, pool.chainId) as Parameters<typeof router.push>[0]);
    }} />}
  </View>;
}
