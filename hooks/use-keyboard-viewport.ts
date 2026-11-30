import { useLayoutEffect, useState } from 'react';

function readKeyboardViewport() {
  const viewport = typeof window === 'undefined' ? null : window.visualViewport;
  // Pinch zoom retains normal browser panning. Only compensate for a keyboard.
  return viewport && viewport.scale === 1 && window.innerHeight - viewport.height > 100
    ? { top: viewport.offsetTop, height: viewport.height } : null;
}

/** Visible browser bounds when the software keyboard covers the layout viewport. */
export function useKeyboardViewport(visible = true) {
  const [keyboardViewport, setKeyboardViewport] = useState(readKeyboardViewport);
  useLayoutEffect(() => {
    const viewport = typeof window !== 'undefined' ? window.visualViewport : null;
    if (!viewport || visible === false) return;
    let frame = 0;
    const measure = () => {
      const next = readKeyboardViewport();
      setKeyboardViewport(previous => previous?.top === next?.top && previous?.height === next?.height ? previous : next);
    };
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, [visible]);
  return keyboardViewport;
}
