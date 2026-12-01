import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/react';
import { TooltipPortal } from '@/components/ui/tooltip-portal';
import { TOOLTIP_SURFACE } from '@/components/ui/tooltip-surface';
import type { TransactionStatusBadgeProps } from './transaction-status-badge';

export function TransactionStatusBadge({ label, children }: TransactionStatusBadgeProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const anchor = trigger.current;
    const tip = bubble.current;
    if (!open || !anchor || !tip) return;
    let current = true;
    const stop = autoUpdate(anchor, tip, async () => {
      const { x, y } = await computePosition(anchor, tip, {
        strategy: 'fixed', placement: 'top', middleware: [offset(8), flip(), shift({ padding: 12 })],
      });
      if (current) Object.assign(tip.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' });
    }, { ancestorScroll: false, ancestorResize: false });
    return () => { current = false; stop(); };
  }, [open, label]);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const outside = (event: PointerEvent) => { if (!trigger.current?.contains(event.target as Node)) close(); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [open]);

  return <>
    <button ref={trigger} type="button" data-testid="tx-status-badge" aria-label={label} aria-describedby={open ? id : undefined}
      className="interaction-control menu-option-focus relative flex h-[26px] w-[26px] -mx-[3px] shrink-0 cursor-help items-center justify-center rounded-control border-0 border-solid bg-transparent p-0"
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)}
      onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
      {children}
    </button>
    {open && <TooltipPortal>
      <span ref={bubble} id={id} role="tooltip" className="pointer-events-none fixed z-[100000] max-w-[min(260px,90vw)] px-[10px] py-[6px] font-pp-medium text-[12px] leading-[16px]"
        // nw-keep(floating-ui): autoUpdate positions the shared tooltip surface after its text has been measured.
        style={{ ...TOOLTIP_SURFACE, visibility: 'hidden' }}>{label}</span>
    </TooltipPortal>}
  </>;
}
