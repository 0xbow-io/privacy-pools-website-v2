import { DialogText } from '@/components/ui/dialog-typography';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogNotice } from '@/components/ui/dialog-notice';
import React, { useLayoutEffect, useState } from 'react';
import { RegistrationModalFrame, REGISTRATION_TITLE, REGISTRATION_BODY, REGISTRATION_PRIMARY } from '@/components/ui/registration-modal-frame';
import { useStellarWallet } from '@/components/stellar-wallet-provider';
import { useChainRouter } from '@/hooks/use-chain-router';
import { FINISH_SETUP_TITLE, FINISH_SETUP_BODY, FINISH_SETUP_PRIMARY } from '@/services/receive-setup';
import { describeStellarStage, stellarErrorMessage } from '@/services/stellar/stellar-copy';
import { stellarRegistrationPrompts, type StellarRegistrationPrompt } from '@/services/stellar/stellar-registration-prompt';

export function StellarRegistrationModal() {
  const wallet = useStellarWallet();
  const { isStellar, activeChainId } = useChainRouter();
  const [prompt, setPrompt] = useState<StellarRegistrationPrompt | null>(null);
  const { address, isConnected, networkMismatch, networkPassphrase } = wallet;
  useLayoutEffect(() => stellarRegistrationPrompts.attach(setPrompt, (owner) =>
    isStellar && isConnected && !networkMismatch && address === owner,
  ), [address, isConnected, networkMismatch, networkPassphrase, isStellar, activeChainId]);
  const visible = !!prompt && isStellar && wallet.isConnected && !wallet.networkMismatch && prompt.address === wallet.address;
  return <StellarRegistrationDialog visible={visible} pending={!!prompt?.pending} finish={!!prompt?.finish} error={prompt?.error} onClose={stellarRegistrationPrompts.cancel} onApprove={stellarRegistrationPrompts.approve} />;
}

export function StellarRegistrationDialog({ visible, pending, finish, error, onClose, onApprove }: {
  visible: boolean; pending: boolean; finish: boolean; error?: string; onClose: () => void; onApprove: () => void;
}) {
  return (
    <RegistrationModalFrame footer={<>
          <DialogButton onPress={onClose}>{pending ? 'Close' : finish ? 'Remind me later' : 'Not now'}</DialogButton>
        <DialogButton variant="primary" testID="stellar-register-primary" disabled={pending} onPress={onApprove}>
          {pending ? (finish ? 'Finishing…' : 'Registering…') : finish ? FINISH_SETUP_PRIMARY : REGISTRATION_PRIMARY}
        </DialogButton>
        </>}
        visible={visible} title={finish ? FINISH_SETUP_TITLE : REGISTRATION_TITLE} onClose={onClose}>
      <DialogText>
        {finish ? FINISH_SETUP_BODY : REGISTRATION_BODY}
      </DialogText>
      {error && (
        <DialogNotice tone="danger">
          <DialogText>{stellarErrorMessage(error)}</DialogText>
        </DialogNotice>
      )}
      {pending && <DialogText>{describeStellarStage('registering')}</DialogText>}
      {pending && <DialogText tone="default" weight="medium">Check your wallet</DialogText>}

    </RegistrationModalFrame>
  );
}
