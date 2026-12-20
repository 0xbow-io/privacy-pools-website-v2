import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';
import { usePoolSession } from '@/hooks/use-pool-session';

type HomeView = 'landing' | 'restoring' | 'connected' | 'disconnected';
export type HomeTarget = 'logo' | 'pools';
type HomeRequest = { target: HomeTarget };
const HomeVisit = createContext<{ view: HomeView; request: HomeRequest | null }>({ view: 'landing', request: null });
const SelectHome = createContext<(request: HomeRequest) => void>(() => {});

// Both destinations share /. Keep the choice above the navigator, only for
// this document. A new request also lets the active page scroll back to top.
export function HomeVisitProvider({ children }: { children: ReactNode }) {
  const { isConnected, isReconnecting } = useMultiChainWallet();
  const { sessionAddress, identityMode, keysReady } = usePoolSession();
  const [request, selectHome] = useState<HomeRequest | null>(null);
  const confirmed = (isConnected && !isReconnecting) || (identityMode === 'key' && !!sessionAddress);
  if (Platform.OS === 'web' && confirmed && request?.target !== 'pools') selectHome({ target: 'pools' });

  // A cached address reserves the layout but must not turn a failed restore
  // into a visit to My Pools. A live key session can outlast its payer wallet.
  let view: HomeView = request?.target === 'pools' ? 'disconnected' : 'landing';
  if (isConnected || sessionAddress) {
    view = Platform.OS === 'web' && isReconnecting && !confirmed && !keysReady ? 'restoring' : 'connected';
  }
  const value = useMemo(() => ({ view, request }), [view, request]);
  return (
    <SelectHome.Provider value={selectHome}>
      <HomeVisit.Provider value={value}>{children}</HomeVisit.Provider>
    </SelectHome.Provider>
  );
}

export function useHomeView() {
  return useContext(HomeVisit);
}

export function useSelectHome() {
  return useContext(SelectHome);
}
