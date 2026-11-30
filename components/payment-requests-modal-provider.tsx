import { UtilityDialog } from '@/components/ui/utility-dialog';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import { PaymentRequestsCard } from '@/components/payment-requests-card';

type PaymentRequestsModalContextType = {
  openPaymentRequestsModal: () => void;
  closePaymentRequestsModal: () => void;
};

const PaymentRequestsModalContext = createContext<PaymentRequestsModalContextType>({
  openPaymentRequestsModal: () => {},
  closePaymentRequestsModal: () => {},
});

export function usePaymentRequestsModal() {
  return useContext(PaymentRequestsModalContext);
}

// Lightweight standalone modal for the Payment Requests tracker — relocated
// out of the (removed) Manage page. The card fetches its own data and renders
// the open/fulfilled list; here we just frame it as a centered modal surface
// with a floating close button.
export function PaymentRequestsModalProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);

  const openPaymentRequestsModal = useCallback(() => setIsOpen(true), []);
  const closePaymentRequestsModal = useCallback(() => setIsOpen(false), []);

  const value = useMemo(
    () => ({ openPaymentRequestsModal, closePaymentRequestsModal }),
    [openPaymentRequestsModal, closePaymentRequestsModal],
  );

  return (
    <PaymentRequestsModalContext.Provider value={value}>
      {children}
      <UtilityDialog visible={isOpen} onClose={closePaymentRequestsModal} title="Payment requests" size="wide">
        {/* Mount only while open; close before opening the re-issue flow. */}
        {isOpen ? <PaymentRequestsCard embedded onNavigateAway={closePaymentRequestsModal} /> : null}
      </UtilityDialog>
    </PaymentRequestsModalContext.Provider>
  );
}
