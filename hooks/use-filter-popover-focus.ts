import { useEffect, type RefObject } from 'react';
import { Platform, type View } from 'react-native';

/** Web keyboard behavior for a non-modal filter panel; native keeps its own focus system. */
export function useFilterPopoverFocus(open: boolean, triggerRef: RefObject<View | null>, panelRef: RefObject<View | null>, onClose: () => void) {
  useEffect(() => {
    if (Platform.OS !== 'web' || !open) return;
    const trigger = triggerRef.current as unknown as HTMLElement | null;
    const panel = panelRef.current as unknown as HTMLElement | null;
    if (!panel || !trigger) return;
    const first = panel.querySelector<HTMLElement>('input, [role="radio"][aria-checked="true"], [role="checkbox"], button');
    first?.focus({ preventScroll: true });

    const leave = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target) && event.target !== trigger) onClose();
    };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      const target = event.target;
      if (!(target instanceof HTMLElement) || target.getAttribute('role') !== 'radio') return;
      const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1
        : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
      if (!direction && event.key !== 'Home' && event.key !== 'End') return;
      const group = target.closest('[role="radiogroup"]');
      const options = Array.from(group?.querySelectorAll<HTMLElement>('[role="radio"]') ?? []);
      if (!options.length) return;
      event.preventDefault();
      const index = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : (options.indexOf(target) + direction + options.length) % options.length;
      options[index].focus({ preventScroll: true });
      options[index].click();
    };
    document.addEventListener('focusin', leave);
    panel.addEventListener('keydown', keydown);
    return () => {
      document.removeEventListener('focusin', leave);
      panel.removeEventListener('keydown', keydown);
      // Selection/Escape may remove the focused node. Do not steal focus when
      // Tab or an outside interaction deliberately moved to another control.
      if (trigger.isConnected && (document.activeElement === document.body || panel.contains(document.activeElement))) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [open, triggerRef, panelRef, onClose]);
}
