import { useConnectWallet, useWallets } from '@mysten/dapp-kit';
import { Platform } from 'react-native';
import { useOpenWalletPicker } from '@/components/wallet-connect-modal-provider';
import { useChainRouter } from './use-chain-router';
import { useSupportedWalletConnection } from './use-supported-wallet-connection';

export function useConnectActiveWallet() {
  const { isStellar: activeIsStellar, isSui: activeIsSui } = useChainRouter();
  const openStellarWalletPicker = useOpenWalletPicker();
  const suiWallets = useWallets();
  const { mutate: suiConnect } = useConnectWallet();
  const { connectWallet } = useSupportedWalletConnection();
  return () => {
    if (activeIsStellar) {
      // Use the picker directly; an unrelated EVM connection must not switch chains.
      void openStellarWalletPicker();
    } else if (activeIsSui) {
      // Sui: connect via the Wallet Standard (Slush et al). Prefer Slush when
      // several wallets are installed; if none, send the user to get Slush.
      const wallet =
        suiWallets.find((w) => /slush/i.test(w.name)) ??
        suiWallets.find((w) => /sui/i.test(w.name)) ??
        suiWallets[0];
      if (wallet) {
        suiConnect({ wallet });
      } else if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open('https://slush.app', '_blank', 'noopener');
      }
    } else {
      connectWallet();
    }
  };
}
