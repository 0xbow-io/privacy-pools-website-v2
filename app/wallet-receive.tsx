import { ShareLinkDialog } from '@/components/ui/share-link-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogText } from '@/components/ui/dialog-typography';
import { useRouter } from 'expo-router';
import { ReceiptQr } from '@/components/ui/receipt-share';
import { useCallback, useState } from 'react';
import { Platform, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useAccount } from 'wagmi';

import { useWalletConnectModal } from '@/components/wallet-connect-modal-provider';

export default function WalletReceiveScreen() {
  const router = useRouter();
  const { address, isConnected } = useAccount();
  const { open: openWalletPicker } = useWalletConnectModal();
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async () => {
    if (!address) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(address);
      } else {
        await Clipboard.setStringAsync(address);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable — address is selectable below
    }
  }, [address]);

  const walletAddress = isConnected ? address : undefined;
  return (
    <ShareLinkDialog title="Receive into wallet"
      footer={<>
        <DialogButton onPress={() => router.replace('/')}>Back to Privacy Pools</DialogButton>
        {walletAddress
          ? <DialogButton variant="primary" onPress={copy}>{copied ? 'Copied' : 'Copy address'}</DialogButton>
          : <DialogButton variant="primary" onPress={() => openWalletPicker()}>Create or connect a wallet</DialogButton>}
      </>}>
      {walletAddress ? (
        <>
          <ReceiptQr value={walletAddress} />
          <View className="gap-[8px]">
            <DialogText weight="semibold">Wallet address</DialogText>
            <DialogText selectable>{walletAddress}</DialogText>
          </View>
          <DialogText>Send ETH or supported tokens to this address to fund your wallet. Keep enough native gas for your first deposit.</DialogText>
        </>
      ) : <DialogText>Connect a wallet to see its receiving address and QR code.</DialogText>}
    </ShareLinkDialog>
  );
}
