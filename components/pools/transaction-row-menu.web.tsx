import { MENU_SURFACE_CLASS, menuOptionClass } from '@/components/ui/menu-controls';
import { useState } from 'react';
import {
  useFloating,
  useClick,
  useDismiss,
  useRole,
  useInteractions,
  FloatingPortal,
  FloatingFocusManager,
  offset,
  flip,
  shift,
  autoUpdate,
} from '@floating-ui/react';
import { Colors } from '@/constants/theme';
import { useTheme } from '@/components/theme-provider';
import { DROPDOWN_SHADOW_WEB } from '@/components/ui/web-style-shims';
import { WarningTriangleHint } from '@/components/ui/explorer-privacy-hint';

export type TransactionRowMenuItem = {
  key: string;
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
  color?: string;
  /** DEV-573: a privacy note shown under the label (red), e.g. on explorer links. */
  warning?: string;
};

export type TransactionRowMenuProps = {
  getItems: () => TransactionRowMenuItem[];
};

// Web version uses Floating UI so the menu stays anchored to its trigger on
// scroll / resize, flips when close to the viewport edge, and portals to
// <body> to escape any overflow/stacking context from parent cards.
export function TransactionRowMenu({ getItems }: TransactionRowMenuProps) {
  const { colorScheme } = useTheme();
  const colors = Colors[colorScheme];
  const [open, setOpen] = useState(false);

  const [pointerOpened, setPointerOpened] = useState(false);
  const { refs: { setReference, setFloating, floating }, floatingStyles, context } = useFloating({
    open,
    onOpenChange(next, event) {
      if (next) setPointerOpened(event instanceof MouseEvent && event.detail > 0);
      setOpen(next);
    },
    placement: 'bottom-end',
    whileElementsMounted: autoUpdate,
    middleware: [offset(8), flip({ padding: 12 }), shift({ padding: 12 })],
  });

  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: 'menu' });
  const { getReferenceProps, getFloatingProps, getItemProps } = useInteractions([click, dismiss, role]);

  return (
    <>
      <button
        ref={setReference}
        {...getReferenceProps()}
        type="button"
        aria-label="Transaction actions"
        className="interaction-surface inline-flex items-center justify-center rounded-card bg-background-secondary p-[4px]"
        // nw-keep(platform-css): web-only reset of the UA button chrome — no border, pointer cursor
        style={{ border: 'none', cursor: 'pointer' }}
      >
        {/* nw-keep(svg-or-canvas): dot glyph fills read the muted theme token into the raw <circle> fills */}
        <svg width={16} height={16} viewBox="0 0 16 16" fill="none" aria-hidden>
          <circle cx={8} cy={3} r={1.5} fill={colors.textSecondary} />
          <circle cx={8} cy={8} r={1.5} fill={colors.textSecondary} />
          <circle cx={8} cy={13} r={1.5} fill={colors.textSecondary} />
        </svg>
      </button>
      {open && (
        <FloatingPortal>
          <FloatingFocusManager context={context} modal={false} initialFocus={pointerOpened ? floating : 0}>
            <div
              ref={setFloating}
              tabIndex={-1}
              className={`${MENU_SURFACE_CLASS} z-[1000] min-w-[200px] border-solid p-[6px]`}
              style={{
                // nw-keep(floating-ui): Floating UI computed anchor position (inset/transform) — runtime, no className path
                ...floatingStyles,
                // nw-keep(platform-css): web-only elevation (the shared dropdown shadow) + focus-ring reset on the portalled menu
                boxShadow: DROPDOWN_SHADOW_WEB,
                outline: 'none',
              }}
              {...getFloatingProps()}
            >
              {getItems().map((item, idx) => (
                <div key={item.key} className="relative rounded-control">
                  <button
                    type="button"
                    {...getItemProps({
                      onClick: () => {
                        setOpen(false);
                        item.onPress();
                      },
                    })}
                    role="menuitem"
                    aria-description={item.warning}
                    tabIndex={idx === 0 ? 0 : -1}
                    className={`flex w-full items-center gap-[10px] bg-transparent text-left font-pp-regular text-[14px] ${menuOptionClass()}`}
                    // nw-keep(platform-css): web-only UA button reset (no border, pointer cursor)
                    // nw-keep(data-color): per-item override color (or theme token fallback) — runtime value, not a class token
                    style={{ border: 'none', cursor: 'pointer', color: item.color ?? colors.text }}
                  >
                    {item.warning ? <span aria-hidden className="h-[16px] w-[16px] shrink-0" /> : item.icon}
                    <span>{item.label}</span>
                  </button>
                  {item.warning && (
                    <div className="absolute left-[12px] top-0 bottom-0 flex items-center">
                      <WarningTriangleHint text={item.warning} size={16} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </>
  );
}
