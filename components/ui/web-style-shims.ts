// React-Native-Web style escape hatches, in one place.
//
// RN's style types don't include CSS that only exists on the web, so each of
// these needs a local widening type plus a Platform guard — on native the
// property either does nothing or warns. Eleven components had defined their own
// byte-identical copies of the same three constants; this is that code, once.
//
// Native returns an empty object rather than omitting the style, so callers can
// spread unconditionally: `style={[styles.x, WEB_FIXED_POSITION]}`.
import { Platform, type TextStyle, type ViewStyle } from 'react-native';

/** ViewStyle widened with the web-only properties used below. */
export interface WebOnlyViewStyle {
  position?: string;
  backdropFilter?: string;
  WebkitBackdropFilter?: string;
}

/** TextStyle widened with the web-only properties used below. */
export interface WebOnlyTextStyle {
  outlineStyle?: string;
}

/**
 * `position: fixed`, which RN has no equivalent for — full-screen overlays use
 * absoluteFill on native instead, so this is empty there.
 */
export const WEB_FIXED_POSITION: ViewStyle & WebOnlyViewStyle = Platform.OS === 'web'
  ? { position: 'fixed' } as ViewStyle & WebOnlyViewStyle
  : {};

/**
 * The soft drop shadows under cards, dropdown menus and toasts, kept light:
 * they separate a surface from the page without darkening it. Web states each
 * as an explicit box-shadow, matching the native longhands, so css-interop
 * never has to synthesize one. The Activity row menu restates the dropdown
 * value in its DOM style (transaction-row-menu.web.tsx).
 */
function softShadow(offsetY: number, radius: number, opacity: number, elevation: number, androidColor = '#000'): ViewStyle {
  return Platform.OS === 'web'
    ? ({ boxShadow: `0px ${offsetY}px ${radius}px rgba(0, 0, 0, ${opacity})` } as ViewStyle)
    : {
      elevation,
      shadowColor: Platform.OS === 'android' ? androidColor : '#000',
      shadowOffset: { width: 0, height: offsetY },
      shadowOpacity: opacity,
      shadowRadius: radius,
    };
}

/**
 * Dropdowns and toasts, which float over content. On Android, elevation both
 * orders siblings and draws the shadow; the opacity, offset and radius
 * longhands do not apply there. 16 sits above every other elevated surface in
 * the app (the highest is the Explore tab bar at 12; modals render in their
 * own window).
 */
export const DROPDOWN_SHADOW_WEB = 'var(--pp-dropdown-shadow)';
export const DROPDOWN_SHADOW = {
  light: softShadow(3, 12, 0.06, 16, '#999999'),
  dark: softShadow(6, 18, 0.12, 16),
};

/** In-page cards: a lighter version, at an Android elevation below every menu. */
export const CARD_SHADOW = {
  light: softShadow(1, 4, 0.02, 1, '#999999'),
  dark: softShadow(1, 6, 0.04, 2),
};

/**
 * The drop shadow under a modal card, deeper than a menu's because the card sits
 * higher. The tint follows the scheme (#000 dark, #D9D9D9 light). Web states the
 * box-shadow RN-Web 0.21 derives from the native longhands, so css-interop never
 * has to synthesize one.
 */
export function modalCardShadow(colorScheme: 'light' | 'dark'): ViewStyle {
  const dark = colorScheme === 'dark';
  return Platform.OS === 'web'
    ? ({ boxShadow: dark ? '0px 16px 28px rgba(0,0,0,0.18)' : '0px 6px 16px rgba(180,180,180,0.08)' } as ViewStyle)
    : { shadowColor: dark ? '#000000' : '#D9D9D9', shadowOffset: { width: 0, height: dark ? 16 : 6 }, shadowOpacity: dark ? 0.18 : 0.08, shadowRadius: dark ? 28 : 16, elevation: dark ? 18 : 6 };
}

/** Suppresses the browser's focus ring on text inputs that draw their own. */
export const WEB_NO_OUTLINE: TextStyle & WebOnlyTextStyle = Platform.OS === 'web'
  ? { outlineStyle: 'none' } as TextStyle & WebOnlyTextStyle
  : {};

/** Persistent navigation floats above cards and needs stronger separation. */
export const NAVIGATION_SHADOW = {
  light: softShadow(2, 10, 0.07, 8, '#999999'),
  dark: softShadow(4, 16, 0.16, 12),
};

/** Shared frosted material for persistent navigation, with an opaque native fallback. */
export const NAVIGATION_GLASS: ViewStyle = Platform.OS === 'web'
  ? { backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' } as ViewStyle
  : {};
