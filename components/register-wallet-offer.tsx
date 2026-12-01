import { DialogActions } from '@/components/ui/dialog-actions';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogText } from '@/components/ui/dialog-typography';
import { DialogButton } from '@/components/ui/dialog-button';
import React from 'react';
import { View } from 'react-native';

import { getChainConfig } from '@/config/chains';
import { formatGasTopUp } from '@/services/gas-top-up';
import { REGISTER_OFFER_DONE, REGISTER_OFFER_TITLE, registerOfferBody } from '@/services/register-offer-copy';

/** The offer's gas estimate in the native coin of the chain it registers on. */
export function registerOfferGasText(offer: { gasCostWei: bigint; chainId: number } | null): string | null {
  if (!offer) return null;
  const native = getChainConfig(offer.chainId)?.nativeCurrency;
  if (!native) return null;
  return formatGasTopUp({ wei: offer.gasCostWei, symbol: native.symbol, decimals: native.decimals })?.amountText ?? null;
}

/**
 * Beside a claim refused as too small for the fee, when the wallet holds gas
 * (DEV-493): register now, so future payments arrive directly. Shared by the
 * claim page and the import modal; the state lives in useNoteImport.
 */
export function RegisterWalletOffer({
  offered,
  state,
  gasText,
  onRegister,
  onDismiss,
}: {
  offered: boolean;
  state: { status: 'idle' | 'registering' | 'registered' | 'error'; error?: string };
  gasText: string | null;
  onRegister: () => void;
  onDismiss: () => void;
}) {
  if (state.status === 'registered') {
    return (
      <DialogNotice tone="success" testID="register-offer-done"><DialogText>{REGISTER_OFFER_DONE}</DialogText></DialogNotice>
    );
  }
  if (!offered) return null;
  const registering = state.status === 'registering';
  return (
    <View className="gap-[12px]" testID="register-offer">
      <DialogNotice title={REGISTER_OFFER_TITLE}><DialogText>{registerOfferBody(gasText)}</DialogText></DialogNotice>
      {state.status === 'error' && state.error ? <DialogText tone="danger">{state.error}</DialogText> : null}
      <DialogActions>
        <DialogButton disabled={registering} onPress={onDismiss} testID="register-offer-dismiss">Not now</DialogButton>
        <DialogButton variant="primary" disabled={registering} onPress={onRegister} testID="register-offer-register">
          {registering ? 'Registering…' : 'Register'}
        </DialogButton>
      </DialogActions>
    </View>
  );
}
