import { useIsFocused, useRouter } from 'expo-router';
import { useWalletConnectModal } from '@/components/wallet-connect-modal-provider';
import { useSeedDerivationModal } from '@/components/seed-derivation-modal-provider';
import { useKeystoreRegistrationModal } from '@/components/keystore-registration-modal-provider';
import { useTransferModal } from '@/components/transfer-modal-provider';
import { useRagequitModal } from '@/components/ragequit-modal-provider';
import type { ComponentProps } from 'react';
import { UtilityDialog } from './utility-dialog';

/** Keep the fragment on its original route until the recipient dismisses it. */
export function ShareLinkDialog({ onClose, visible = true, ...props }: Omit<ComponentProps<typeof UtilityDialog>, 'visible' | 'onClose'> & {
  visible?: boolean;
  onClose?: () => void;
}) {
  const router = useRouter();
  const focused = useIsFocused();
  const wallet = useWalletConnectModal();
  const unlock = useSeedDerivationModal();
  const registration = useKeystoreRegistrationModal();
  const transfer = useTransferModal();
  const exit = useRagequitModal();
  const childOpen = wallet.isOpen || unlock.isOpen || registration.isOpen || (transfer.isOpen && !transfer.inlineActive) || exit.isOpen;
  // nw-keep(forwarded-style-contract): UtilityDialog owns layout and receives the route-specific dialog props.
  return <UtilityDialog {...props} nativeRoute visible={focused && visible && !childOpen} onClose={onClose ?? (() => router.replace('/'))} />;
}
