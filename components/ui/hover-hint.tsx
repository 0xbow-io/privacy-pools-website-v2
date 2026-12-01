import { TOOLTIP_SURFACE } from '@/components/ui/tooltip-surface';
import React, { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Alert, Platform, Pressable, type View } from 'react-native';
import { Fonts, FontWeights } from '@/constants/theme';
import { TooltipPortal } from '@/components/ui/tooltip-portal';

/**
 * A short hint attached to an inline element, shown on hover (web) or press
 * (touch, and web too), without spending row space on it.
 *
 * Built for the hub's Shield card (Pat, 2026-09-02): wallet Balance + Shielded
 * + "+0.5 USDC pending" overloaded one line and the suffix truncated to "p…".
 * The pending figure now lives here, one hover away, and the row keeps its
 * single-line shrink-to-fit contract.
 *
 * Positioning follows components/pools/transactions.tsx's badge tooltip: the
 * bubble is PORTALED to <body> in viewport coordinates, because every
 * react-native-web View is its own stacking context and a nested bubble can
 * never paint above an ancestor's sibling. Scroll and resize dismiss it (a
 * fixed bubble does not follow its anchor). No per-frame follow here: the hub
 * card is static while hovered, and a press-opened bubble on touch closes on
 * the next tap or scroll.
 *
 * Native presses use the platform alert so sighted users and screen-reader
 * users can both read the hint without shifting the surrounding layout.
 */
export function HoverHint({
  hint,
  children,
  content,
  testID,
  wrap = false,
  maxWidth = 260,
  accessibilityLabel,
}: {
  /** Null or empty renders the children bare, no wrapper behaviour at all. */
  hint: string | null | undefined;
  children: ReactNode;
  /** Optional structured, non-interactive content; hint remains the accessible description. */
  content?: ReactNode;
  testID?: string;
  /** Reserve extra vertical space above the anchor for longer hints. */
  wrap?: boolean;
  /** Upper bound for short labels; viewport clamping remains shared. */
  maxWidth?: number;
  accessibilityLabel?: string;
}) {
  const tooltipId = useId();
  const [anchor, setAnchor] = useState<{ x: number; top: number; bottom: number } | null>(null);
  const [shown, setShown] = useState(false);
  const nodeRef = useRef<View | null>(null);

  const measure = useCallback(() => {
    // react-native-web hands the DOM node back through the ref.
    const el = nodeRef.current as unknown as { getBoundingClientRect?: () => DOMRect } | null;
    if (!el?.getBoundingClientRect) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, top: r.top, bottom: r.bottom };
  }, []);
  const open = useCallback(() => {
    const a = measure();
    if (a) setAnchor(a);
  }, [measure]);
  const close = useCallback(() => {
    setAnchor(null);
    setShown(false);
  }, []);

  const hovering = anchor !== null;
  useEffect(() => {
    if (!hovering || Platform.OS !== 'web' || typeof window === 'undefined') return;
    // The rAF flip drives the fade: mount at opacity 0, then transition in.
    const raf = requestAnimationFrame(() => setShown(true));
    window.addEventListener('scroll', close, true); // capture: inner scrollers too
    window.addEventListener('resize', close);
    // A tap anywhere outside the trigger dismisses a tapped-open bubble (phone web).
    const outside = (e: PointerEvent) => {
      const el = nodeRef.current as unknown as { contains?: (n: Node) => boolean } | null;
      if (el?.contains && e.target instanceof Node && el.contains(e.target)) return;
      close();
    };
    // Handle both halves of Escape before the containing dialog's keyup handler.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (event.type === 'keyup') close();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('keyup', escape, true);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('keyup', escape, true);
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [hovering, close]);

  if (!hint) return <>{children}</>;

  // Flip below the anchor when there is no room above, so the bubble never
  // leaves the viewport on a card that sits near the top.
  // A wrapped hint runs several lines (the explorer note is ~5 at 260px), so it
  // needs more headroom than a one-line hint before it may open above.
  const openAbove = anchor === null || anchor.top > (wrap ? 120 : 44);
  // nw-keep(platform-css): web-only tooltip bubble, viewport-fixed off the measured
  // anchor rect, opacity transition, pointer-events; the node lives in <body> where
  // no className path reaches it.
  const bubbleWidth = typeof window === 'undefined' ? maxWidth : Math.min(maxWidth, window.innerWidth - 24);
  const bubbleLeft = typeof window === 'undefined' ? 12 : Math.max(12, Math.min((anchor?.x ?? 0) - bubbleWidth / 2, window.innerWidth - bubbleWidth - 12));
  const bubble: React.CSSProperties = {
    position: 'fixed',
    boxSizing: 'border-box',
    left: bubbleLeft,
    top: openAbove ? (anchor?.top ?? 0) - 8 : (anchor?.bottom ?? 0) + 8,
    transform: openAbove ? 'translateY(-100%)' : undefined,
    ...TOOLTIP_SURFACE,
    padding: '8px 10px',
    fontFamily: Fonts.medium,
    fontWeight: FontWeights.medium,
    fontSize: 13,
    lineHeight: '18px',
    whiteSpace: 'normal',
    width: bubbleWidth,
    overflowWrap: 'anywhere',
    pointerEvents: 'none',
    opacity: shown ? 1 : 0,
    zIndex: 2000000,
  };

  return (
    <>
      <Pressable
        ref={nodeRef}
        onHoverIn={open}
        onHoverOut={close}
        onFocus={open}
        onBlur={close}
        onPress={Platform.OS === 'web' ? open : () => Alert.alert(accessibilityLabel ?? '', hint)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? hint}
        accessibilityHint={hint}
        aria-describedby={anchor ? tooltipId : undefined}
        testID={testID}
        // Same flex contract as the inline text it wraps: may shrink, never grows the row.
        className="interaction-feedback rounded-control min-w-0 shrink"
      >
        {children}
      </Pressable>
      {Platform.OS === 'web' && anchor ? (
        <TooltipPortal>
          {React.createElement('div', { id: tooltipId, style: bubble, role: 'tooltip', className: 'hover-hint-surface' }, content ?? hint)}
        </TooltipPortal>
      ) : null}
    </>
  );
}
