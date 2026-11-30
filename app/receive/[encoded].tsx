import { ShareLinkDialog } from '@/components/ui/share-link-dialog';
import { DialogNotice } from '@/components/ui/dialog-notice';
import { DialogButton } from '@/components/ui/dialog-button';
import { DialogDetail, DialogText } from '@/components/ui/dialog-typography';
// RULE (Pat 2026-10-21): underlying is DISPLAY ONLY. All maths, MAX,
// amounts, validation, quotes, relayer and on-chain values stay in shares
// (exact strings/bigints). Never convert an amount to underlying and back,
// never feed a displayed underlying figure into an operation.
// Display headlines use underlying through shareBalanceDisplay; shares appear
// only in the (i) hint, in fields labelled with the share symbol, or while the
// rate is unknown. Never print a share count under the underlying symbol.
import { useBalanceDisplay } from '@/hooks/use-balance-display';
import { FigureText } from '@/components/ui/share-figure';

import { useMemo } from 'react';
import {  Text, View } from 'react-native';
import { formatUnits } from 'viem';

import { usePaymentRequestModal } from '@/components/payment-request-modal-provider';
import { getChainConfig } from '@/config/chains';
import { getTokenMetadata } from '@/config/tokens';
import { useShareLinkPayload } from '@/hooks/use-share-link-payload';
import { decodePaymentReceiptPayloadFromUrl } from '@/services/payment-requests';

function formatRequestCode(requestId: string | null | undefined): string {
  if (!requestId) return 'Pending';
  const clean = requestId.replace(/[^a-zA-Z0-9]/g, '');
  if (clean.length <= 8) return clean;
  return `${clean.slice(0, 5)}...${clean.slice(-4)}`;
}

export default function ReceivePaymentScreen() {
  const { openReceivePaymentModal, isOpen: receiveFlowOpen, mode: receiveFlowMode } = usePaymentRequestModal();
  // Strictly worse than the /pay page's version of this bug (QA 2026-08-27):
  // openReceivePaymentModal takes no `opts`, so this flow is ALWAYS the
  // overlay -- there is no inline swap to hide the button behind -- and the
  // Pressable below had no `disabled` prop at all. It stayed live through the
  // whole import + on-chain claim. A re-press re-enters the opener, which
  // calls resetState() and bumps opEpochRef, staleding the run in flight.
  // Scoped to the RECEIVE mode being open. Deliberately not `isBusy`: that
  // flag is shared by every flow in the provider, so a create-request or a
  // payment running elsewhere made this button read "Importing..." and go
  // disabled while nothing was importing (code review 2026-08-27).
  const importLocked = receiveFlowOpen && receiveFlowMode === 'receive';
  const encoded = useShareLinkPayload();

  const receipt = useMemo(() => {
    if (!encoded) return null;
    try {
      return decodePaymentReceiptPayloadFromUrl(encoded);
    } catch {
      return null;
    }
  }, [encoded]);

  const balanceDisplay = useBalanceDisplay();
  const token = receipt ? getTokenMetadata(receipt.tokenId, receipt.chainId) : null;
  const chainName = receipt ? getChainConfig(receipt.chainId)?.displayName ?? `Chain ${receipt.chainId}` : 'Sepolia';
  const amountLabel = receipt && token
    ? balanceDisplay(formatUnits(BigInt(receipt.amount), token.decimals), token.symbol, receipt.chainId, receipt.tokenId).text
    : null;

  return (
    <ShareLinkDialog title="Receive payment" footer={receipt && amountLabel ? (
            <DialogButton variant="primary"
              onPress={() => openReceivePaymentModal(encoded)}
              disabled={importLocked}
            >
                {importLocked ? 'Importing...' : 'Import Payment'}
            </DialogButton>
          ) : undefined} visible={!importLocked}>
        {receipt && amountLabel ? (
          <>
            <View className="flex-row flex-wrap items-center justify-between">
              <Text className="font-pp-sans-semi-bold text-[16px] text-text">Amount received</Text>
              <Text className="font-pp-sans-semi-bold text-[16px] text-text"><FigureText text={amountLabel} /></Text>
            </View>

            <View className="gap-[8px]">
              <DialogDetail label="Chain" value={chainName} />
              <View className="flex-row flex-wrap items-center justify-between gap-[12px]">
                <DialogText tone="muted" weight="medium">Payment code</DialogText>
                <DialogText weight="medium" className="text-right">{formatRequestCode(receipt.requestId)}</DialogText>
              </View>
              <View className="flex-row flex-wrap items-center justify-between gap-[12px]">
                <DialogText tone="muted" weight="medium">Commitment</DialogText>
                <DialogText weight="medium" className="text-right">{`${receipt.commitment.slice(0, 8)}...${receipt.commitment.slice(-6)}`}</DialogText>
              </View>
              <View className="flex-row flex-wrap items-center justify-between gap-[12px]">
                <DialogText tone="muted" weight="medium">Status</DialogText>
                <DialogText tone="success" weight="medium" className="text-right">Ready to import</DialogText>
              </View>
            </View>

            <DialogNotice tone="warning" title="Saved to this browser only. Until claimed">
              <DialogText>
                Importing merges this payment into this browser&apos;s local notes; it won&apos;t survive a different browser or wallet unless you claim it on-chain afterwards (the import flow offers the claim). The original payment request must exist on this device.
              </DialogText>
              </DialogNotice>


          </>
        ) : (
          <>
            <DialogNotice tone="warning" title="Invalid receive link">
              <DialogText>This receipt link could not be decoded. Ask the sender to create a new one.</DialogText>
            </DialogNotice>
          </>
        )}
    </ShareLinkDialog>
  );
}
