import { createContext, useContext, type ReactNode } from 'react';
import { View, useWindowDimensions, type ViewProps } from 'react-native';

import { COMPACT_PHONE_MAX_WIDTH } from '@/services/header-nav';

export const SHEET_MAX_WIDTH = COMPACT_PHONE_MAX_WIDTH;
/** The visitor can edit this inline form. Its host supplies the wallet connection action. */
export const InlineConnectionRequired = createContext(false);
export const DialogActionContext = createContext(false);

/** Fixed action region. Callers put the primary action last. */
export function DialogActions({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const stack = width <= SHEET_MAX_WIDTH && height >= 540;
  return (
    <DialogActionContext.Provider value={true}>
      <View className={`w-full shrink-0 gap-[10px] ${stack ? 'items-stretch' : 'flex-row flex-wrap items-center justify-end'}`}>
        {children}
      </View>
    </DialogActionContext.Provider>
  );
}

/** Shared operations also render inside the hub, where the action card owns its layout. */
export function OperationActions({ inline, children, ...layout }: ViewProps & { inline?: boolean; children: ReactNode }) {
  const needsConnection = useContext(InlineConnectionRequired);
  if (inline && needsConnection) return null;
  if (!inline) return <DialogActions>{children}</DialogActions>;
  // nw-keep(forwarded-style-contract): keep the existing inline action card's spacing and alignment.
  return layout.className || layout.style ? <View {...layout}>{children}</View> : <>{children}</>;
}
