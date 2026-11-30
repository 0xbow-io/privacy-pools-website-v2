import { DialogText } from '@/components/ui/dialog-typography';
import { UtilityDialog } from '@/components/ui/utility-dialog';
import { DialogButton } from '@/components/ui/dialog-button';
import { ReceiptQr, ReceiptCopy } from '@/components/ui/receipt-share';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';

import { encodeOriginProof, buildVerifyUrl, type OriginProofV1 } from '@/services/audit-receipt';

// Surface for a single "proof of origin" (from the transactions row menu):
// shows a QR + verify link the user hands to an auditor to prove a public
// withdrawal/exit traces to their own clean deposit.

type OriginProofContextType = {
  openOriginProof: (proof: OriginProofV1) => void;
  closeOriginProof: () => void;
};
const OriginProofContext = createContext<OriginProofContextType>({
  openOriginProof: () => {},
  closeOriginProof: () => {},
});
export function useOriginProof() { return useContext(OriginProofContext); }

export function OriginProofModalProvider({ children }: { children: React.ReactNode }) {
  const [proof, setProof] = useState<OriginProofV1 | null>(null);
  const [copied, setCopied] = useState(false);

  const openOriginProof = useCallback((p: OriginProofV1) => { setProof(p); setCopied(false); }, []);
  const closeOriginProof = useCallback(() => setProof(null), []);

  const encoded = proof ? encodeOriginProof(proof) : '';
  const verifyUrl = proof ? buildVerifyUrl(encoded) : '';

  const copy = useCallback(async () => {
    try {
      const Clipboard = await import('expo-clipboard');
      await Clipboard.setStringAsync(verifyUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* noop */ }
  }, [verifyUrl]);

  const value = useMemo(() => ({ openOriginProof, closeOriginProof }), [openOriginProof, closeOriginProof]);

  return (
    <OriginProofContext.Provider value={value}>
      {children}
      <UtilityDialog footer={<DialogButton onPress={() => verifyUrl && Linking.openURL(verifyUrl)}>Open verification</DialogButton>}
        visible={!!proof} onClose={closeOriginProof} title="Prove you control these funds">
        <View className="items-center gap-[16px]">
              <DialogText >
                Share this with an auditor. They can confirm on-chain that this public {proof?.target.type === 'exit' ? 'exit' : 'withdrawal'} is
                tied to a note you control in a single Privacy Pools lineage, and see its current ASP status,
                without exposing your other activity. (It shows lineage control, not that you were the original
                depositor.)
              </DialogText>

              <ReceiptQr value={verifyUrl} />
              <ReceiptCopy label="Verification link" value={verifyUrl} copied={copied} onCopy={() => { void copy(); }} />



              <View className="w-full rounded-control bg-background-secondary p-[12px]">
                <DialogText tone="muted" className="text-center">
                  The link between your funds and this transaction isn&apos;t publicly visible. It&apos;s
                  revealed only to whoever you share this with.
                </DialogText>
              </View>
        </View>
      </UtilityDialog>
    </OriginProofContext.Provider>
  );
}
