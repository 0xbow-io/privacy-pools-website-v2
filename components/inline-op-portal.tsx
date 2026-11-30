import type { ReactNode } from 'react';

export function InlineOpHost(_props: { active: boolean; needsConnection?: boolean }) { return null; }

/** Native no-op — inline (modal-less) operations are a desktop-web surface;
 *  native keeps the sheet/modal presentation. */
export function InlineOpPortal(_props: { children: ReactNode }) {
  return null;
}
