// "Start shielding" from a card elsewhere on the page puts the cursor in the
// Shield widget's amount field (Pat, 2026-12-02).
//
// The widget (components/home/action-hub.tsx) listens while it is mounted. A
// request made while no widget is listening stays pending and the next widget
// to mount takes it, so a caller can navigate to the widget and then ask.
// Purely local UI state: nothing here reaches the network.

type Listener = () => void;

const listeners = new Set<Listener>();
let pending = false;

/** Ask the Shield widget to select Shield and focus its amount. True when a widget took it now. */
export function requestShieldFocus(): boolean {
  if (listeners.size === 0) {
    pending = true;
    return false;
  }
  pending = false;
  listeners.forEach((listener) => listener());
  return true;
}

/** The widget's side. Runs a request left pending before it mounted. */
export function onShieldFocusRequest(listener: Listener): () => void {
  listeners.add(listener);
  if (pending) {
    pending = false;
    listener();
  }
  return () => { listeners.delete(listener); };
}

/** Tests only. */
export function resetShieldFocusForTests(): void {
  listeners.clear();
  pending = false;
}
