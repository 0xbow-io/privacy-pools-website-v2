import { SkeletonBox, SkulletProvider } from 'skullet/react';
import type { ReactNode } from 'react';
import type { SkulletBoxProps } from './skullet-box';

const theme = { animation: 'pulse', speed: 'slow' } as const;

// Skullet emits a root-level theme stylesheet for each provider.
export function SkeletonTheme({ mode, children }: { mode: 'light' | 'dark' | 'system'; children: ReactNode }) {
  return <SkulletProvider mode={mode} theme={theme}>{children}</SkulletProvider>;
}

/** Placeholder boxes only: no measured-content snapshots, persistence or sample balances. */
export function SkulletBox({ width, height, radius, className, inline, testID, accessibilityLabel }: SkulletBoxProps) {
  return <span className={className} data-testid={testID} role="status" aria-label={accessibilityLabel ?? 'Loading'} aria-busy="true"
    // nw-keep(third-party-style-api): the accessible wrapper also reserves responsive and inline dimensions.
    style={{ width, height, display: inline ? 'inline-block' : 'block', verticalAlign: inline ? 'middle' : undefined, maxWidth: '100%', flexShrink: 0 }}>
    <SkeletonBox width="100%" height="100%" radius={radius} />
  </span>;
}
