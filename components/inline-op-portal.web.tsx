import { InlineConnectionRequired } from './ui/dialog-actions';
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { View } from 'react-native';

type Host = { node: Element; needsConnection: boolean };
let host: Host | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(node: Host | null) {
  if (host === node) return;
  host = node;
  listeners.forEach(listener => listener());
}

const currentHost = () => host;
const serverHost = () => null;

/** Only the focused route's active pager page owns the inline operation. */
export function InlineOpHost({ active, needsConnection = false }: { active: boolean; needsConnection?: boolean }) {
  const ref = useRef<View>(null);
  useLayoutEffect(() => {
    if (!active) return;
    const node = ref.current as unknown as Element;
    publish({ node, needsConnection });
    return () => { if (host?.node === node) publish(null); };
  }, [active, needsConnection]);
  return <View ref={ref} nativeID={active ? 'pp-inline-op-host' : undefined} className="w-full grow justify-start" />;
}

export function InlineOpPortal({ children }: { children: ReactNode }) {
  const target = useSyncExternalStore(subscribe, currentHost, serverHost);
  return target ? createPortal(<InlineConnectionRequired.Provider value={target.needsConnection}>{children}</InlineConnectionRequired.Provider>, target.node) : null;
}
