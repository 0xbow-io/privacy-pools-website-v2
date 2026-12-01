import { useState, type ReactNode } from 'react';

/** Keep the last visible render intact while the platform dismisses its modal. */
export function ModalContent({ visible, children }: { visible: boolean; children: ReactNode }) {
  const [lastVisible, setLastVisible] = useState(children);
  if (visible && lastVisible !== children) setLastVisible(children);
  return <>{visible ? children : lastVisible}</>;
}
