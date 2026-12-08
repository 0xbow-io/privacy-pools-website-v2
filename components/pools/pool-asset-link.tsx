import type { ReactNode } from 'react';
import { useRouter, type Href } from 'expo-router';
import { Pressable } from 'react-native';
import { useDrawerHost } from '@/components/home/drawer-host';
import { TokenNetworkIcon } from '@/components/ui/token-network-icon';
import { displayTokenSymbol } from '@/services/share-display';
import { getPoolPath } from '@/config/pool-paths';
import { getKnownTokenMetadata } from '@/config/tokens';

type PoolAssetLinkProps = {
  asset: string;
  chainId: number;
  children?: ReactNode;
  walletTokenAddress?: string;
  beforeNavigate?: () => void;
};

export function PoolAssetLink({ asset, chainId, children, walletTokenAddress, beforeNavigate }: PoolAssetLinkProps) {
  const router = useRouter();
  const drawer = useDrawerHost();
  const mark = children ?? <TokenNetworkIcon symbol={asset} chainId={chainId} />;
  // An externally traded wallet asset can have no pool, or share a pool asset’s ticker.
  const symbol = walletTokenAddress === undefined ? asset : getKnownTokenMetadata(walletTokenAddress, chainId)?.symbol;
  if (!symbol) return <>{mark}</>;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`View ${displayTokenSymbol(symbol)} pool`}
      className="interaction-surface items-center justify-center rounded-inner -m-[4px] p-[6px]"
      onPress={event => {
        event.stopPropagation();
        beforeNavigate?.();
        const navigate = () => router.navigate(getPoolPath(symbol, chainId) as Href);
        if (drawer) drawer.runAndClose(navigate);
        else navigate();
      }}
    >
      {mark}
    </Pressable>
  );
}
