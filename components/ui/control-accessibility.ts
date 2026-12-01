import type { AccessibilityState } from 'react-native';

/** RN native uses accessibilityState; RN-web needs explicit ARIA state props. */
export function controlAriaState(state?: AccessibilityState) {
  return {
    'aria-expanded': state?.expanded,
    'aria-selected': state?.selected,
    'aria-checked': state?.checked,
    'aria-disabled': state?.disabled,
    'aria-busy': state?.busy,
  };
}
