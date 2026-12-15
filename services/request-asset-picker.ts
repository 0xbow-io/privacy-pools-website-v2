import { getChainConfig } from '@/config/chains';
import { poolDisplayLabel } from '@/config/pool-paths';
import { listShieldPools } from './shield-pools';
import { stellarWidgetPools } from './stellar-widget-pool';
import type { TokenSheetRequest } from './token-sheet-host';

// The payer supplies the asset. Offer the same public pool catalog in both
// request forms without asking for the creator's wallet balances.
export function requestAssetPicker(
  selected: { address: string; chainId: number },
  onSelectToken: TokenSheetRequest['onSelectToken'],
  onClose: () => void,
): TokenSheetRequest {
  const pools = [...listShieldPools(), ...stellarWidgetPools()];
  return {
    title: 'Request',
    balanceMode: 'none',
    tokens: pools.map(({ symbol, address, decimals, chainId }) => ({
      symbol, address, decimals, chainId, name: `${poolDisplayLabel(symbol, chainId)} Pool`,
    })),
    networks: [...new Set(pools.map(p => p.chainId))].map(id => ({
      id, name: getChainConfig(id)?.displayName ?? `Chain ${id}`,
    })),
    // Native assets can share an address across chains.
    selectedAddress: selected.address,
    selectedChainId: selected.chainId,
    chainId: selected.chainId,
    isSui: false,
    multiNetworkFilter: true,
    activeNetworkId: null,
    onSelectNetwork: () => {}, // The multi-network filter is local to TokenSelectSheet.
    onSelectToken,
    onClose,
  };
}
