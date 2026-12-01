import type { ReactNode } from 'react';

/** Keep the body at its natural width so reopening never needs a second layout for narrower rows. */
export function DisclosureBody({ expanded, children }: { expanded: boolean; children: ReactNode }) {
  return <div className="card-disclosure-body" data-expanded={expanded} inert={!expanded}>
    <div className="pt-[4px]">{children}</div>
  </div>;
}
