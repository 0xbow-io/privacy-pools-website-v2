import { useTheme } from '@/components/theme-provider';
import { WalletChoice } from '@/components/ui/wallet-choice';
/** Varial inside the existing wallet picker, with local branding. */
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform } from 'react-native';

import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { useDebug } from '@/components/debug-provider';
import { isChainSelectable, STELLAR_TESTNET_ID, supportedChainIds } from '@/config/chains';
import { useChainRouter } from '@/hooks/use-chain-router';

export function StellarWalletOption({ onConnected }: { onConnected?: () => void }) {
  const { colorScheme } = useTheme();
  const { isDebugEnabled } = useDebug();
  const enabled = supportedChainIds.includes(STELLAR_TESTNET_ID) && isChainSelectable(STELLAR_TESTNET_ID, isDebugEnabled);
  const wallet = useStellarWallet();
  const { selectChain } = useChainRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { cancelConnect, isDevBurner } = wallet;
  const available = isDevBurner ? true : Platform.OS !== 'web' ? false
    : wallet.availabilityChecked ? wallet.isAvailable : null;
  const attempt = useRef({ mounted: true, pending: false });
  useEffect(() => {
    const current = attempt.current;
    current.mounted = true;
    return () => {
      current.mounted = false;
      if (current.pending) cancelConnect();
    };
  }, [cancelConnect]);

  if (!enabled) return null;

  const onPress = async () => {
    if (attempt.current.pending) return;
    if (available === false) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.open('https://varialwallet.com', '_blank', 'noopener,noreferrer');
      else void Linking.openURL('https://varialwallet.com').catch(() => setError('Could not open the Varial website.'));
      return;
    }
    attempt.current.pending = true;
    setPending(true);
    setError(null);
    try {
      const outcome = await selectChain(STELLAR_TESTNET_ID);
      if (outcome !== 'committed' || !attempt.current.mounted) return;
      const { address, error } = await wallet.connectDetailed();
      if (attempt.current.mounted) setError(error);
      attempt.current.pending = false;
      if (address && attempt.current.mounted) onConnected?.();
    } catch (error) {
      if (attempt.current.mounted) setError(error instanceof Error ? error.message : 'Could not connect to Varial. Try again.');
    } finally {
      attempt.current.pending = false;
      if (attempt.current.mounted) setPending(false);
    }
  };

  return (
    <WalletChoice onPress={() => { void onPress(); }} busy={pending || wallet.status === 'connecting'} disabled={pending || wallet.status === 'connecting'}
      installed={available === true && !isDevBurner}
      localIcon={isDevBurner ? undefined : colorScheme === 'dark' ? require('@/assets/images/wallets/varial-dark.png') : require('@/assets/images/wallets/varial.png')}
      label={isDevBurner ? 'Stellar test key' : 'Varial'} error={error}
      detail={pending ? 'Connecting…' : isDevBurner ? 'Stellar Testnet' : available === false ? 'Get Varial for Stellar Testnet' : 'Browser extension · Stellar Testnet'} />
  );
}
