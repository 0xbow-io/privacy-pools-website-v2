import type { ReactNode } from 'react';

/** Let the modal host decide when its body mounts, including during dismissal. */
export function LazyModalBody({ children }: { children: () => ReactNode }) {
  return children();
}
