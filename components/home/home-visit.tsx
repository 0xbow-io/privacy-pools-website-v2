import { createContext, useContext, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { useMultiChainWallet } from '@/hooks/use-multi-chain-wallet';
import { usePoolSession } from '@/hooks/use-pool-session';

type HomeView = 'landing' | 'restoring' | 'connected' | 'disconnected';
const HomeVisit = createContext<HomeView>('landing');

// Above the navigator so a connection on another route counts too. Remember
// only that this document had a confirmed identity, never the identity itself.
export function HomeVisitProvider({ children }: { children: ReactNode }) {
  const { isConnected, isReconnecting } = useMultiChainWallet();
  const { sessionAddress, identityMode, keysReady } = usePoolSession();
  const [entered, setEntered] = useState(false);
  const confirmed = (isConnected && !isReconnecting) || (identityMode === 'key' && !!sessionAddress);
  if (Platform.OS === 'web' && confirmed && !entered) setEntered(true);

  // A cached address reserves the layout but must not turn a failed restore
  // into a visit to My Pools. A live key session can outlast its payer wallet.
  let view: HomeView = entered ? 'disconnected' : 'landing';
  if (isConnected || sessionAddress) {
    view = Platform.OS === 'web' && isReconnecting && !confirmed && !keysReady ? 'restoring' : 'connected';
  }
  return <HomeVisit.Provider value={view}>{children}</HomeVisit.Provider>;
}

export function useHomeView() {
  return useContext(HomeVisit);
}
