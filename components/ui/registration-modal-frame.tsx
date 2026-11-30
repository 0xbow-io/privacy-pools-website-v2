import React from 'react';
import { UtilityDialog } from './utility-dialog';

export const REGISTRATION_TITLE = 'Register your wallet';
export const REGISTRATION_BODY =
  'A one-time on-chain setup lets others send you private payments and lets you spend what you receive. You only do this once per wallet.';
export const REGISTRATION_PRIMARY = 'Register now';

/** Shared registration shell; each chain owns its consent and execution. */
export function RegistrationModalFrame({ visible, title, onClose, footer, children }: {
  visible: boolean;
  title: string;
  onClose: () => void;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  return <UtilityDialog footer={footer} visible={visible} onClose={onClose} title={title}>{children}</UtilityDialog>;
}
